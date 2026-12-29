/** Vite on purpose: observe the player's public projection. No session or authority replacement. */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { site, launch, mode, shot, solo } from './belt-foundry-play';
import { enterAmount, action, drag, observe, pinch, size, tap } from './belt-foundry-input';
import { viewport } from './belt-foundry-viewport';
import { CELL, quote } from '../src/games/belt-foundry/shared';
import { oneBook } from '../src/games/belt-foundry/ui/presentation';
assert.equal(mode, 'dev');
const server = await site();
const browser = await chromium.launch();
const p = await browser.newPage({
  viewport: { width: 956, height: 440 },
  hasTouch: true,
  isMobile: true,
  serviceWorkers: 'block',
});
const cdp = await p.context().newCDPSession(p);
const errors: string[] = [];
const key = (k: string) => tap(p, k),
  snap = (name: string) => shot(p, 'play-' + name);
const state = () => p.evaluate(() => window.watchBelt.ship!);
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await viewport(p, cdp, 956, 440, 62, 0);
  await observe(p);
  await solo(p, 7);
  await p.waitForFunction(() => window.watchBelt.ship?.crew.staffed === 2);
  const s = await state();
  const start = await size(p);
  assert(start >= 30);
  await snap('ship');
  await pinch(cdp, { x: 480, y: 220 });
  assert((await size(p)) > start * 1.65);
  await snap('close');
  await drag(cdp, { x: 470, y: 220 }, { x: 345, y: 150 });
  assert.notDeepEqual(await p.evaluate(() => window.watchBelt.camera), { x: s.x, y: s.y });
  await key('fit');
  await snap('map');
  await key('center');
  assert(Math.abs((await size(p)) - start) < 1);
  const bin = await p.evaluate(() => window.watchBelt.room('smallStorage'));
  await p.touchscreen.tap(bin.x, bin.y);
  await p.locator('.sheet .advanced summary').tap();
  await action(p, 'filter').waitFor();
  await key('filter');
  await key('allow:ice');
  await key('setFilter');
  await p.getByText(/All except Ice/).waitFor();
  await p.locator('.sheet .advanced summary').tap();
  await key('priority:high');
  await p.locator('[data-do="priority:high"].active').waitFor();
  await snap('bins');
  await key('close');
  await key('move');
  await pinch(cdp, { x: 500, y: 208 });
  // Two fingers look around. They never send the ship anywhere.
  assert.equal(await action(p, 'confirm').count(), 0);
  await key('cancel');
  assert.equal((await state()).route.length, 0);
  await key('center');
  await key('out');
  await key('out');
  await key('move');
  await drag(cdp, { x: 300, y: 166 }, { x: 395, y: 208 });
  await snap('ghost');
  await p.waitForFunction(() => window.watchBelt.ship!.route.length === 1);
  const order = (await state()).route[0];
  assert(order.kind === 'move' && order.heading !== null);
  await key('move');
  await key('queue');
  await p.touchscreen.tap(302, 255);
  await p.waitForFunction(() => window.watchBelt.ship!.route.length === 2);
  await key('cancel');
  await key('route');
  await snap('queue');
  await key('pop');
  await p.waitForFunction(() => window.watchBelt.ship!.route.length === 1);
  await key('close');
  await p.waitForFunction(() => Object.values(window.watchBelt.ship!.modules).some((m) => m.burn?.[0]));
  await key('center');
  await snap('thrust');
  await key('stop');
  await p.waitForFunction(
    () => window.watchBelt.ship?.still && !window.watchBelt.ship.route.length,
    undefined,
    { timeout: 30000 },
  );
  await key('collect');
  await p.waitForFunction(() => window.watchBelt.ship?.collect === false);
  await key('resources');
  await key('resource:iron');
  await p.locator('[data-do^="site:"]').first().tap();
  await snap('ore');
  await key('mine');
  await p.waitForFunction(() => Object.keys(window.watchBelt.view.piles).length > 0, undefined, {
    timeout: 80000,
  });
  await key('center');
  await snap('loose');
  const stock = (await state()).cargo.stock;
  await key('collect');
  await p.waitForFunction(
    () => Object.values(window.watchBelt.view.bots).some((b) => b.task === 'collect' && b.carrying),
    undefined,
    { timeout: 25000 },
  );
  const carried = await p.evaluate(
    () => Object.values(window.watchBelt.view.bots).find((b) => b.task === 'collect' && b.carrying)?.carrying,
  );
  await snap('return');
  assert(carried && carried !== 'energy');
  await p.waitForFunction(
    ({ g, n }) => (window.watchBelt.ship!.cargo.stock[g] ?? 0) > n,
    { g: carried.good, n: stock[carried.good] ?? 0 },
    { timeout: 30000 },
  );
  await key('center');
  await snap('unloaded');
  await key('systems');
  await key('bots');
  await snap('assignments');
  await key('close');
  const v = await p.evaluate(() => window.watchBelt.view);
  const here = await state();
  const book = v.market.iron;
  // The ticket opens for the station that is nearest.
  const ways = v.map.stations.map(({ x, y }: { x: number; y: number }) => Math.hypot(x - here.x, y - here.y));
  const where = ways.indexOf(Math.min(...ways));
  const { asks } = oneBook(book);
  assert(asks.length > 1);
  const budget = asks[0][0] * asks[0][1] + asks[1][0];
  const qty = asks[0][1] + 3;
  const q = quote(book, 'buy', where, qty, { maxSpend: budget });
  assert.equal(q.left, 2);
  await key('resources');
  await key('floor:market');
  await key('good:iron');
  await snap('depth');
  await key('side:buy');
  assert.equal(await p.locator('[name=price]').count(), 0);
  await enterAmount(p, 'qty', String(qty));
  await enterAmount(p, 'budget', String(budget / 100));
  await snap('budget');
  await key('submit');
  await p
    .locator('.trade-result [role=status]')
    .filter({ hasText: /Partial.*budget/i })
    .waitFor();
  await snap('fill');
  const after = await p.evaluate(() => window.watchBelt.view);
  assert.equal(after.me.cash, v.me.cash - q.cash);
  // What lay at the other station comes with a freighter.
  assert.equal(after.me.depot.stations[where].stock.iron ?? 0, q.filled - q.apart);
  assert.equal(Object.values(after.me.freight ?? {}).reduce((n, load) => n + load.qty, 0), q.apart);
  assert.equal((await state()).near.station, null);
  await key('leaveMarket');
  const distance = Math.floor(Math.hypot(s.x - (await state()).x, s.y - (await state()).y) / CELL);
  console.log('PASS real world', { start, distance, carried, orders: q, stock: (await state()).cargo.stock });
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(errors, (await p.locator('body').innerText()).slice(-600));
  await snap('failure');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
