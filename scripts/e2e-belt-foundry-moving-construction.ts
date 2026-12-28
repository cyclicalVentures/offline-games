/** Phone controls against the running local host. No state injection or automatic pause. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { inspect } from '../src/games/belt-foundry/shared';
import { action, grid, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const mode = process.argv.includes('--colony') ? 'colony' : 'warp';
const server = await site('dev');
const browser = await engine.launch();
const p = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const errors: string[] = [];
const label = engine.name() + '-' + mode;
const status = () => p.evaluate(() => {
  const h = window.watchBelt.ship!;
  return { tick: window.watchBelt.view.tick, fast: h.launchBlocked, x: h.x, y: h.y, stops: h.route.length, count: Object.keys(h.modules).length };
});
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await tap(p, 'solo');
  if (mode === 'colony') await tap(p, 'mode:colony');
  await tap(p, 'rivals:0');
  await p.locator('[name=seed]').fill('7');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await tap(p, 'center');
  for (let i = 0; i < 4; i++) await tap(p, 'out');
  await tap(p, 'move');
  await tap(p, 'queue');
  for (const [x, y] of [[595, 125], [665, 250], [400, 282]]) {
    await p.touchscreen.tap(x, y);
    await p.waitForTimeout(330);
  }
  await tap(p, 'cancel');
  await p.waitForFunction(() => window.watchBelt.ship?.launchBlocked && window.watchBelt.ship.route.length > 1, null, { timeout: 30000 });
  await tap(p, 'build');
  await p.locator('.drawing canvas').waitFor();
  const original = await pieces(p);
  // Use an exposed corridor on either starter layout.
  const cells = [[-1, 1], [-2, 1], [-5, -3], [-5, 3], [0, -1], [0, 1], [1, -1], [1, 1]];
  const site = cells.find(([x, y]) => !inspect([...original, { type: 'corridor', x, y, rot: 0 }]).issues.length);
  assert(site);
  await reveal(p, 'category:Structure');
  await tap(p, 'part:corridor');
  const target = await grid(p, site[0], site[1]);
  await p.touchscreen.tap(target.x, target.y);
  await tap(p, 'clearTool');
  assert.equal((await pieces(p)).length, original.length + 1);
  const before = await status();
  assert(before.fast && before.stops);
  assert(await action(p, 'apply').isEnabled());
  await shot(p, label + '-flying');
  await tap(p, 'apply');
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  await p.waitForFunction(n => Object.keys(window.watchBelt.ship!.modules).length === n, before.count + 1);
  const after = await status();
  assert(after.fast && after.stops);
  console.log(label, 'Applied in flight', before, after);
  await tap(p, 'newShip');
  await p.locator('.drawing canvas').waitFor();
  await tap(p, 'designs');
  await tap(p, 'example:freighter');
  await p.locator('.sheet').waitFor({ state: 'hidden' });
  const draft = await pieces(p);
  assert(draft.length > 0);
  await p.locator('.workshop output').filter({ hasText: 'Slow down to start a new ship' }).waitFor();
  assert(await action(p, 'apply').isDisabled());
  await p.locator('.bf .toast:not(:empty)').waitFor({ state: 'hidden' });
  await shot(p, label + '-speed');
  await tap(p, 'stop');
  await p.waitForFunction(() => !window.watchBelt.ship?.launchBlocked, null, { timeout: 90000 });
  await p.waitForFunction(() => document.querySelector<HTMLButtonElement>('.workshop [data-do="apply"]')?.disabled === false);
  assert.deepEqual(await pieces(p), draft);
  assert.deepEqual(errors, []);
  console.log(label, 'Slowdown warning cleared and Position enabled for the same', draft.length, 'rooms', await status());
} catch (error) {
  await shot(p, label + '-failure');
  console.log(errors, (await p.locator('body').innerText()).slice(-650));
  throw error;
} finally {
  await browser.close();
  await server.close();
}
