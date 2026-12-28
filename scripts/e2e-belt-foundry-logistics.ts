/** Launcher to working second hull or empty cannon, using only real player controls. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { site, launch, mode, shot, solo } from './belt-foundry-play';
import { enterAmount, action, choose, observe, reveal, tap } from './belt-foundry-input';
import { CELL, MODULES, inspect, type Good, type Stock } from '../src/games/belt-foundry/shared';
import { initial } from '../src/games/belt-foundry/ui/editor';

assert.equal(mode, 'dev', 'Observes the live session via Vite.');
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const cannon = process.argv.includes('--cannon');
const p = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 956, height: 440 },
  serviceWorkers: 'block',
});
const errors: string[] = [];
const key = (name: string) => tap(p, name);
const snap = (scene: string) => shot(p, engine.name() + '-logistics-' + scene);
const state = () => p.evaluate(() => window.watchBelt.ship!);

async function acquire(needed: Stock) {
  await key('transfer');
  await key('approach');
  const original = await state();
  for (const good of Object.keys(needed) as Good[]) {
    const n = needed[good]! - (original.cargo.stock[good] ?? 0);
    if (n <= 0) continue;
    await p.waitForFunction(
      ({ good, n }) => window.watchBelt.view.market[good].depth.asks[0] >= n,
      { good, n },
      { timeout: 30000 },
    );
    await key('resources');
    await key('resource:' + good);
    await key('exchange:' + good);
    await key('side:buy');
    await enterAmount(p, 'qty', String(n));
    await key('submit');
    await p
      .waitForFunction(({ good, n }) => window.watchBelt.view.me.depot.stations[0].stock[good] === n, { good, n }, { timeout: 90000 })
      .catch(async (e) => {
        const left = await p.evaluate((g) => ({ got: window.watchBelt.view.me.depot.stations[0].stock[g], cash: window.watchBelt.view.me.cash, orders: window.watchBelt.view.me.orders }), good);
        throw Error(`Wanted ${n} ${good}: ${JSON.stringify(left)}`, { cause: e });
      });
    await key('leaveMarket');
  }
  await p.waitForFunction(() => window.watchBelt.ship!.near.station !== null, undefined, { timeout: 150000 });
  if (await action(p, 'stop').count()) await key('stop');
  await p.waitForFunction(() => window.watchBelt.ship!.still, undefined, { timeout: 30000 });
  const atDepot = await p.evaluate(() => window.watchBelt.view.me.depot.stations[0].stock);
  console.log(
    'Purchased',
    atDepot,
    'at depot, paid',
    (60000 - (await p.evaluate(() => window.watchBelt.view.me.cash))) / 100,
  );
  await key('transfer');
  await key('direction:receive');
  for (const good of Object.keys(atDepot) as Good[]) {
    await key('cargoItem:' + good);
    await key('maximum');
    assert.equal(await p.locator('[name=amount]').inputValue(), String(atDepot[good]));
    await key('sendTransfer');
    await p.waitForFunction(
      (g) =>
        !window.watchBelt.view.me.depot.stations[0].stock[g] ||
        Object.values(window.watchBelt.view.me.transfers).some((t) => t.from === 'depot' && t.left[g]),
      good,
    );
  }
  await snap('transfers');
  await p.waitForFunction(
    (need) =>
      Object.entries(need).every(([g, n]) => (window.watchBelt.ship!.cargo.stock[g as Good] ?? 0) >= n),
    needed,
    { timeout: 120000 },
  );
  await key('close');
}
async function testHull() {
  const start = await state();
  const suggested = initial('ship', start);
  const { bom } = inspect(suggested);
  await acquire(bom);
  const parent = await state();
  await key('newShip');
  await key('materials');
  await snap('funded');
  await key('close');
  await key('apply');
  await snap('location');
  await key('confirm');
  await p.waitForFunction(() => window.watchBelt.ship?.name === 'Courier');
  await key('construction');
  await snap('building');
  await p.waitForFunction(() =>
    Object.values(window.watchBelt.view.bots).some((b) => b.task === 'build' && b.carrying),
  );
  await key('close');
  await key('out');
  await key('out');
  await key('out');
  await snap('hauling');
  await p.waitForFunction(() => !Object.keys(window.watchBelt.ship!.ghosts).length, undefined, {
    timeout: 150000,
  });
  const child = await state();
  assert.equal(child.crew.bots, 10);
  assert.equal(Object.keys(child.modules).length, suggested.length);
  await key('center');
  await snap('built');
  await key('transfer');
  const shipIndex = await p.evaluate(() => window.watchBelt.view.map.stations.filter(s => !s.colony).length);
  await choose(p, 'peer', shipIndex);
  await key('direction:receive');
  await key('cargoItem:wafer');
  await enterAmount(p, 'amount', '2');
  await key('sendTransfer');
  await p.waitForFunction(() => window.watchBelt.ship!.cargo.stock.wafer === 2, undefined, {
    timeout: 30000,
  });
  await snap('received');
  await key('close');
  await key('center');
  await key('out');
  await key('out');
  await key('move');
  await p.touchscreen.tap(745, 160);
  await p.waitForFunction(
    ({ x, y, cell }) => Math.hypot(window.watchBelt.ship!.x - x, window.watchBelt.ship!.y - y) > 2 * cell,
    { x: child.x, y: child.y, cell: CELL },
    { timeout: 30000 },
  );
  await snap('independent');
  const other = await p.evaluate(() =>
    Object.values(window.watchBelt.view.ships).find((s) => s.own && s.name === 'Prospector'),
  );
  assert(other?.own && !other.route.length && other.still);
  assert.equal(other.cargo.stock.wafer, parent.cargo.stock.wafer! - bom.wafer! - 2);
  console.log(
    'PASS',
    engine.name(),
    'operating Courier, 2 wafer transfer and independent movement at tick',
    await p.evaluate(() => window.watchBelt.view.tick),
  );
}
async function testCannon() {
  await acquire(MODULES.cannon.bom);
  const spare = (await state()).cargo.stock.steel! - MODULES.cannon.bom.steel!;
  await key('cargo');
  await key('jettison');
  await choose(p, 'discardKind', 'steel');
  await enterAmount(p, 'discard', String(spare));
  await snap('release');
  await key('releaseCargo');
  await key('yes');
  await p.waitForFunction(() => !window.watchBelt.ship!.collect);
  await key('build');
  await reveal(p, 'category:Combat', 'family:Cannons');
  for (const k of ['part:cannon', 'place', 'apply']) await key(k);
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  const inspectCannon = async () => {
    await key('systems');
    await p
      .getByRole('button', { name: /Light cannon/ })
      .first()
      .tap();
  };
  await inspectCannon();
  await p.waitForFunction(
    () => {
      const m = Object.values(window.watchBelt.ship!.modules).find((m) => m.type === 'cannon')!;
      return (
        m.staff?.have === 0 &&
        m.status.blockers.some((b) => b.code === 'noTarget') &&
        m.energy?.stored &&
        m.status.blockers.some((b) => b.code === 'noMaterial' && b.supply === 'none' && !b.have)
      );
    },
    undefined,
    { timeout: 45000 },
  );
  await p
    .getByText(/0 steel loaded/)
    .first()
    .waitFor();
  await snap('no-steel');
  await key('close');
  await key('collect');
  await inspectCannon();
  await p.waitForFunction(
    () =>
      Object.values(window.watchBelt.ship!.modules).some(
        (m) =>
          m.type === 'cannon' &&
          m.status.blockers.some((b) => b.code === 'noMaterial' && b.supply === 'coming'),
      ),
    undefined,
    { timeout: 45000 },
  );
  await snap('incoming');
  await p.waitForFunction(() =>
    Object.values(window.watchBelt.ship!.modules).some((m) => m.type === 'cannon' && m.input?.stock.steel),
  );
  await p
    .getByText(/0 steel loaded/)
    .first()
    .waitFor({ state: 'hidden' });
  await snap('armed');
  console.log(
    'PASS',
    engine.name(),
    'idle powered cannon at the depot went from no steel via physical collection to loaded',
  );
}
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await solo(p);
  if (cannon) await testCannon();
  else await testHull();
  assert.deepEqual(errors, []);
} catch (e) {
  await snap(cannon ? 'cannon-failure' : 'hull-failure');
  console.error((await p.locator('body').innerText()).slice(-420), errors);
  const s = await state();
  console.error(
    s.activity,
    s.near,
    s.cargo,
    Object.values(s.ghosts).map((g) => [g.type, g.waits, g.wanting]),
  );
  throw e;
} finally {
  await browser.close();
  await server.close();
}
