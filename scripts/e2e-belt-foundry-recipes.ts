/**
 * What goes into a motor, by real touch: a new match has the recipe of today, on the page of the good, in the list of the
 * fabricator and in what its machine really uses up. A match that an earlier version saved goes on with the one it had.
 *   npx tsx scripts/e2e-belt-foundry-recipes.ts [--webkit]     WIDTH=568, 844 or 956
 *   BEFORE=<the tree of version 0.22.2, with its node_modules> also has that version begin a match, and opens it with this one.
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer } from 'vite';
import type { Good } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, solo } from './belt-foundry-play';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = { 568: [568, 320], 956: [956, 440] }[process.env.WIDTH ?? ''] ?? [844, 390];
/** Both versions at the same address, one after the other, so that they find the same saved matches. */
const serve = async (root: string, port = 0) => (await createServer({ root, configFile: root + '/vite.config.ts', server: { host: '127.0.0.1', port, strictPort: !!port, hmr: false, watch: null }, logLevel: 'error' })).listen();
const browser = await engine.launch();
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const errors: string[] = [];
const look = (p: Page, name: string) => shot(p, `recipes-${engine.name()}-${width}-${name}`);
const text = (p: Page, q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));

async function open(url: string) {
  const p = await context.newPage();
  await launch(p, url, errors);
  p.setDefaultTimeout(40000);
  await observe(p);
  return p;
}
/** A new match whose ship has a fabricator of every size, saved by the version that runs at this address. */
async function begin(url: string) {
  const p = await open(url);
  await solo(p, 7, 0);
  await tap(p, 'menu');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
  await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-fabricators')).saveFabricators(false), '/tests/belt-foundry-ui-fabricators.ts');
  await p.close();
}
async function resume(url: string) {
  const p = await open(url);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
  return p;
}
const NAMES: Partial<Record<Good, string>> = { steel: 'Steel', wire: 'Wire', wafer: 'Wafer', control: 'Control assembly' };
/** Everywhere a player can see it, and then what the machine takes for the next motors. */
async function check(p: Page, name: string, takes: Partial<Record<Good, number>>) {
  await tap(p, 'resources');
  await tap(p, 'resource:motor');
  const all = await text(p, '.exchange');
  const recipe = all.slice(all.search(/Recipe/i), all.search(/Used to make/i));
  await look(p, name + '-page');
  const page = Object.fromEntries((Object.keys(NAMES) as Good[]).map((g) => [g, recipe.includes(NAMES[g]!)]));
  assert.deepEqual(page, Object.fromEntries((Object.keys(NAMES) as Good[]).map((g) => [g, !!takes[g]])), recipe);
  for (const n of Object.values(takes)) assert.match(recipe, new RegExp(`\\b${n}\\b`));
  await tap(p, 'resource:control');
  const used = await text(p, '.exchange');
  assert.equal(/Motor/.test(used.slice(used.search(/Used to make/i), used.search(/Rooms built with it/i))), !!takes.control);
  await tap(p, 'leaveMarket');

  const { id } = await p.evaluate(() => window.watchBelt.rooms.find((r) => r.type === 'fab2')!);
  await p.evaluate((id) => (window.watchBelt.lookAtRoom(id, 24), window.watchBelt.unfocus()), id);
  const at = await p.evaluate(() => window.watchBelt.rooms.find((r) => r.type === 'fab2')!);
  await p.touchscreen.tap(at.x, at.y);
  await p.locator('.sheet h2', { hasText: /^Fabricator II$/ }).waitFor();
  await look(p, name + '-room');
  const want = await p.waitForFunction((id) => {
    const room = Object.values(window.watchBelt.view.ships).flatMap((s) => (s.own ? Object.entries(s.modules) : [])).find(([key]) => +key === id)?.[1];
    return room?.fab?.batch && room.input?.want;
  }, id, { timeout: 120000 });
  // It keeps the ingredients of two batches.
  assert.deepEqual(await want.jsonValue(), Object.fromEntries(Object.entries(takes).map(([g, n]) => [g, n * 2])));
  const motors = () => p.evaluate(() => window.watchBelt.view.me.owned.motor ?? 0);
  const before = await motors();
  await p.waitForFunction((n) => (window.watchBelt.view.me.owned.motor ?? 0) > n, before, { timeout: 120000 });
  await look(p, name + '-made');
  console.log(`  ✓ ${name}: ${Object.entries(takes).map(([g, n]) => n + ' ' + g).join(', ')} on the page, in the room and in the machine, ${before} → ${await motors()} motors`);
}
const former = process.env.BEFORE ? await serve(process.env.BEFORE) : undefined;
let server: Awaited<ReturnType<typeof serve>> | undefined;
try {
  if (former) {
    const url = former.resolvedUrls!.local[0];
    await begin(url);
    await former.close();
    server = await serve(process.cwd(), +new URL(url).port);
    const p = await resume(server.resolvedUrls!.local[0]);
    await check(p, 'old match', { steel: 4, wire: 4, control: 2 });
    await p.close();
  } else {
    server = await serve(process.cwd());
    const url = server.resolvedUrls!.local[0];
    await begin(url);
    const p = await resume(url);
    await check(p, 'new match', { steel: 2, wire: 8, wafer: 2 });
    await p.close();
  }
  assert.deepEqual(errors, []);
  console.log(`PASS recipes ${engine.name()} ${width}`);
} catch (e) {
  for (const p of context.pages()) await look(p, 'failed');
  throw e;
} finally {
  await browser.close();
  await former?.close();
  await server?.close();
}
