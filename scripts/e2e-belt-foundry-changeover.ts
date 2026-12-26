/**
 * Another recipe takes a fabricator time: the list says how long before the choice, then the panel and the sign on the map
 * count down together. By real touch, on a ship with a fabricator of every size.
 *   npx tsx scripts/e2e-belt-foundry-changeover.ts [--webkit]     WIDTH=568, 844 or 956
 */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { CHANGE, TICK_RATE } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site, solo } from './belt-foundry-play';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = { 568: [568, 320], 956: [956, 440] }[process.env.WIDTH ?? ''] ?? [844, 390];
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
let p = await context.newPage();
const key = (k: string) => tap(p, k);
const text = (q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));
let n = 0;
const look = (name: string) => shot(p, `changeover-${engine.name()}-${width}-${String(++n).padStart(2, '0')}-${name}`);
type Fab = 'fab1' | 'fab2' | 'fab3';
/** The fabricator with what the map shows on it. */
const fab = (type: Fab) => p.evaluate((type) => window.watchBelt.rooms.find((r) => r.type === type)!, type);
const option = (good: string) => p.locator(`.picker [role=option][data-value=${good}]`);
async function open(type: Fab) {
  const { id } = await fab(type);
  await p.evaluate((id) => (window.watchBelt.lookAtRoom(id, 24), window.watchBelt.unfocus()), id);
  const { x, y } = await fab(type);
  await p.touchscreen.tap(x, y);
  await p.locator('.sheet h2', { hasText: { fab1: /^Fabricator I$/, fab2: /^Fabricator II$/, fab3: /^Fabricator III$/ }[type] }).waitFor();
}
async function start() {
  await launch(p, server.resolvedUrls!.local[0], errors);
  // WebKit without a graphics card draws a few pictures a second.
  p.setDefaultTimeout(40000);
  await observe(p);
}
try {
  await start();
  await solo(p, 7, 0);
  await key('menu');
  await key('exit');
  await action(p, 'slots').waitFor();
  await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-fabricators')).saveFabricators(false), '/tests/belt-foundry-ui-fabricators.ts');
  await p.close();
  p = await context.newPage();
  await start();
  await key('slots');
  await key('slot:0');
  await key('resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await p.locator('.holding .hold').isVisible()) await key('resume');

  // The list says it before the choice: nothing for the small one, more for the large one than for the middle one.
  for (const [type, seconds, now] of [['fab1', CHANGE[1], 'steel'], ['fab3', CHANGE[3], 'radar'], ['fab2', CHANGE[2], 'motor']] as const) {
    await open(type);
    if (seconds) assert.match(await text('.sheet'), new RegExp(`Getting ready for another recipe takes ${seconds} seconds\\. It makes nothing meanwhile\\.`));
    else assert.doesNotMatch(await text('.sheet'), /another recipe takes/);
    // What is coming takes a line more or less, and the button moves under the finger.
    do await key('pick:recipe');
    while (!(await option('wire').waitFor({ timeout: 2000 }).then(() => true, () => false)));
    await option('wire').scrollIntoViewIfNeeded();
    assert.equal(await option('wire').locator('.setup').count(), seconds ? 1 : 0);
    if (seconds) assert.equal(await option('wire').locator('.setup').innerText(), `${seconds} s to change`);
    assert.equal(await option(now).locator('.setup').count(), 0, 'what it makes now costs nothing');
    // No row runs over its edge.
    assert.deepEqual(await p.locator('.picker [role=option]').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), []);
    await look(type + '-list');
    if (type === 'fab2') break;
    await key('unpick');
    await key('close');
  }
  console.log('  ✓ the list says before the choice what a change takes');
  const from = await p.evaluate(() => window.watchBelt.view.tick);
  await option('wire').tap();
  await p.locator('.sheet .changing').waitFor();
  assert.match(await text('.sheet'), /Getting ready for wire 0:\d\d It makes nothing until then\./);
  const [panel, { signs }] = [await text('.sheet .changing'), await fab('fab2')];
  const sign = signs.find((s) => s.mark === 'change')?.note;
  assert(sign && Math.abs(+panel.slice(-2) - +sign.slice(-2)) <= 1, `${panel} and ${sign}`);
  await look('panel');
  await key('close');
  await look('map');
  await p.waitForFunction(() => !window.watchBelt.rooms.find((r) => r.type === 'fab2')!.signs.some((s) => s.mark === 'change'), null, { timeout: 120000 });
  const took = ((await p.evaluate(() => window.watchBelt.view.tick)) - from) / TICK_RATE;
  assert(took >= CHANGE[2] - 0.5 && took < CHANGE[2] + 5, `it took ${took} s`);
  await look('after');
  await open('fab2');
  assert.equal(await p.locator('.sheet .changing').count(), 0);
  console.log(`  ✓ the panel and the map count down together, and after ${took.toFixed(1)} s it is over`);
  assert.deepEqual(errors, []);
  console.log(`PASS changeover ${engine.name()} ${width}`);
} catch (e) {
  await look('failed');
  console.log(await text('.sheet').catch(() => ''));
  throw e;
} finally {
  await browser.close();
  await server.close();
}
