/**
 * Another recipe takes a fabricator time: the list says how long before the choice, then the panel and the sign on the map
 * count down together, and after that it works. By real touch, with a Fabricator I that the player adds.
 *   npx tsx scripts/e2e-belt-foundry-changeover.ts [--webkit]     WIDTH=568 or 844
 */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { TICK_RATE, type ModuleType } from '../src/games/belt-foundry/shared';
import { above, action, middle, observe, reveal, tap } from './belt-foundry-input';
import { launch, shot, site, solo } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = process.env.WIDTH === '568' ? [568, 320] : [844, 390];
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await context.newPage();
const key = (k: string) => tap(p, k);
const text = (q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));
let n = 0;
const look = (name: string) => shot(p, `changeover-${engine.name()}-${width}-${String(++n).padStart(2, '0')}-${name}`);
/** The fabricator with what the map shows on it. */
const fab = () => p.evaluate(() => window.watchBelt.rooms.find((r) => r.type === 'fab1')!);
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  p.setDefaultTimeout(40000);
  await observe(p);
  await solo(p, 7, 0);
  const f = await fingers(p);
  const put = async (folder: string, type: ModuleType, x: number, y: number) => {
    await reveal(p, 'category:' + folder);
    await action(p, 'part:' + type).waitFor();
    await f.down(await middle(action(p, 'part:' + type)));
    await f.slide(await above(p, type, x, y));
    await f.up();
  };
  await key('build');
  await put('Industry', 'fab1', -2, 3);
  await put('Structure', 'corridor', 0, 4);
  await put('Structure', 'airlock', 1, 4);
  await key('apply');
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  await p.waitForFunction(() => Object.values(window.watchBelt.ship!.modules).some((m) => m.type === 'fab1'), null, { timeout: 90000 });
  const { id } = await fab();
  const open = async () => {
    await p.evaluate((id) => window.watchBelt.lookAtRoom(id, 26), id);
    const { x, y } = await fab();
    await p.touchscreen.tap(x, y);
    await p.locator('.sheet h2', { hasText: 'Fabricator I' }).waitFor();
  };
  // The first recipe costs no time.
  await open();
  await key('pick:recipe');
  assert.equal(await p.locator('.picker .setup').count(), 0, 'nothing to change yet');
  await p.locator('.picker [role=option][data-value=steel]').tap();
  await p.waitForFunction(() => Object.values(window.watchBelt.ship!.modules).some((m) => m.fab?.good === 'steel'));
  assert.deepEqual((await fab()).signs.filter((s) => s.mark === 'change'), []);
  console.log('  ✓ the first recipe starts at once');
  // Another one says what it costs, and then takes that long.
  await key('pick:recipe');
  const wire = p.locator('.picker [role=option][data-value=wire]');
  const said = await wire.locator('.setup').innerText();
  assert.match(said, /^\d+ s to change$/);
  await look('list');
  await wire.tap();
  const begun = await p.waitForFunction(() => {
    const { rooms, view } = window.watchBelt;
    return rooms.find((r) => r.type === 'fab1')?.signs.some((s) => s.mark === 'change') && view.tick;
  });
  const start = Number(await begun.jsonValue());
  await p.locator('.sheet .changing').waitFor();
  assert.match(await text('.sheet'), /Getting ready for wire 0:\d\d It makes nothing until then\./);
  const [panel, sign] = [await text('.sheet .changing'), (await fab()).signs.find((s) => s.mark === 'change')?.note];
  assert(sign && Math.abs(+panel.slice(-2) - +sign.slice(-2)) <= 1, `${panel} and ${sign}`);
  await look('panel');
  await key('close');
  await look('map');
  await p.waitForFunction(() => !window.watchBelt.rooms.find((r) => r.type === 'fab1')!.signs.some((s) => s.mark === 'change'), null, { timeout: 120000 });
  const took = ((await p.evaluate(() => window.watchBelt.view.tick)) - start) / TICK_RATE;
  assert(Math.abs(took - parseInt(said)) <= 2, `said ${said}, took ${took} s`);
  await look('after');
  console.log(`  ✓ ${said}: the panel and the map count down, and it took ${took.toFixed(1)} s`);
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
