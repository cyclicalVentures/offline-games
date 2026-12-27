/** Every unit and every cent, while bots carry goods. One company has two ships at the colony, and only one of them reaches its
 * door. From the Resources screen goods go from ship to ship and back, a load is called off half way, goods are sold to the colony
 * and bought there, the page is closed while bots are out, and the ship flies off in the middle of a sale. All the time the units
 * aboard, in bots' hands and at the colony are counted in the host's own state, and the cash of the deals is what was paid.
 *   --webkit     Safari's engine. BELT_SHOTS keeps the pictures.
 *   --match=...  as in e2e-belt-foundry-trip.ts */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { problems } from '../src/games/belt-foundry/core/audit';
import { indexOf } from '../src/games/belt-foundry/core/bag';
import { insideOf } from '../src/games/belt-foundry/core/industry';
import type { State } from '../src/games/belt-foundry/core/state';
import { RULES } from '../src/games/belt-foundry/net/authority';
import type { Good } from '../src/games/belt-foundry/shared';
import { enterAmount, action, choose, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { cargoMatch, openTransfer } from './belt-foundry-trip';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
const { state: begin, express, barge } = cargoMatch(process.argv.find((a) => a.startsWith('--match='))?.slice(8));
const { station } = begin.colony!;
good('two ships at the colony');

const errors: string[] = [];
const server = await site('dev');
const browser = await engine.launch();
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
async function open(first = false) {
  const p = await context.newPage();
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
  if (first)
    await p.evaluate(
      async ([path, state, rules]) => {
        const { BrowserStore } = (await import(path)) as typeof import('../src/games/belt-foundry/net/store');
        const { match, tick } = JSON.parse(state) as { match: string; tick: number };
        await new BrowserStore().commit(match, {
          slot: { match, title: 'Cargo', mode: 'solo', names: ['Kestrel'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
          checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules },
          journal: [],
        });
      },
      ['/src/games/belt-foundry/net/store.ts', JSON.stringify(begin), RULES],
    );
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.beltTable.state);
  if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
  await p.waitForFunction(() => !window.beltTable.state!.pause);
  return p;
}
/** What there is of a good, counted here in the state of the host, and never taken from the screen. */
async function count(p: Page, what: Good) {
  const all = JSON.parse((await p.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual(problems(all), [], 'the books of the whole match');
  const g = indexOf[what];
  const aboard = (id: number) => all.hulls.find((h) => h.id === id)!.parts.reduce((n, part) => n + insideOf(part)[g], 0);
  const { town } = all.colony!;
  const [corp] = all.corps;
  return {
    tick: all.tick,
    express: aboard(express),
    barge: aboard(barge),
    hands: corp.bots.reduce((n, b) => n + (b.n && b.good === g ? b.n : 0), 0),
    town: all.accounts[town.account].stock[station][g],
    cash: all.accounts[0].cash,
    theirs: all.accounts[town.account].cash,
    open: corp.transfers.map((t) => ({ moved: t.moved, left: t.left[g], cash: t.deal?.cash ?? 0 })),
    deals: corp.notices.filter((n) => n.code === 'dealDone').map((n) => ({ n: n.n!, price: n.price! })),
  };
}
type Count = Awaited<ReturnType<typeof count>>;
const mine = (c: Count) => c.express + c.barge + c.hands;
let looks = 0;
/** Looks again and again, and `always` has to hold every time. */
async function watch(p: Page, what: Good, why: string, always: (c: Count) => void, done: (c: Count) => boolean, limit = 45_000) {
  for (const end = Date.now() + limit; ; await p.waitForTimeout(120)) {
    const c = await count(p, what);
    looks++;
    always(c);
    if (done(c)) return c;
    if (Date.now() > end) throw Error(`${why}, but: ${JSON.stringify(c)}`);
  }
}
async function transfer(p: Page, ship: number, other: string, what: Good, way: 'send' | 'receive') {
  await openTransfer(p, ship, other);
  await tap(p, 'direction:' + way);
  await choose(p, 'transferGood', what);
}

let p = await open(true);
try {
  // From ship to ship.
  const start = await count(p, 'wafer');
  assert.deepEqual([start.express, start.barge, start.hands], [40, 0, 0]);
  const same = (of: Count) => (c: Count) => {
    assert.equal(mine(c), mine(of), 'units of the company: ' + JSON.stringify(c));
    assert.equal(c.cash, of.cash);
  };
  await transfer(p, express, 'ship:' + barge, 'wafer', 'send');
  await tap(p, 'transferMax');
  await shot(p, `cargo-${engine.name()}-send`);
  await tap(p, 'sendTransfer');
  let carried = false;
  const over = await watch(p, 'wafer', 'All wafers should be on the other ship', (c) => (same(start)(c), (carried ||= c.hands > 0)), (c) => !c.open.length && !c.hands);
  assert(carried, 'bots carry it by hand');
  assert.deepEqual([over.express, over.barge], [0, start.express]);
  good(`${over.barge} wafers went from ship to ship in bots' hands, ${((over.tick - start.tick) / 10).toFixed(0)} s`);

  // Fetched back, and called off half way.
  await tap(p, 'direction:receive');
  await choose(p, 'transferGood', 'wafer');
  await tap(p, 'transferMax');
  await tap(p, 'sendTransfer');
  await watch(p, 'wafer', 'A bot should have some in its hands', same(start), (c) => c.hands > 0);
  await tap(p, 'cancelTransfer:' + (await p.evaluate(() => Object.keys(window.beltTable.view.me.transfers)[0])));
  const called = await watch(p, 'wafer', 'It should be called off', same(start), (c) => !c.open.length);
  assert(called.hands > 0, 'it was called off with goods in the hands of bots: ' + JSON.stringify(called));
  const half = await watch(p, 'wafer', 'No bot should have any left', same(start), (c) => !c.hands);
  good(`called off with ${called.hands} in bots' hands: ${half.express} on one ship, ${half.barge} on the other, none lost`);

  // The bots can have different loads in flight when the tap reaches the host.
  // Move the difference by hand so the same 12 wafers fund the lattice every time.
  let stock = half;
  if (half.express !== 12) {
    await transfer(p, express, 'ship:' + barge, 'wafer', half.express < 12 ? 'receive' : 'send');
    await enterAmount(p, 'transferQty', String(Math.abs(12 - half.express)));
    await tap(p, 'sendTransfer');
    stock = await watch(p, 'wafer', 'The Express should have the first sale aboard', same(start),
      (c) => !c.open.length && !c.hands && c.express === 12);
  }
  assert.deepEqual([stock.express, stock.barge], [12, 28]);

  // Sold to the colony. What it pays is what the company gets.
  const paid = (of: Count) => (c: Count) => {
    const all = [...c.deals.slice(of.deals.length).map((d) => d.price), ...c.open.map((t) => t.cash)].reduce((a, b) => a + b, 0);
    return { all, gone: mine(of) - mine(c) };
  };
  await transfer(p, express, 'station:' + station, 'wafer', 'send');
  await tap(p, 'transferMax');
  await tap(p, 'sendTransfer');
  const sale = paid(stock);
  const sold = await watch(
    p, 'wafer', 'The sale should end',
    (c) => {
      const { all, gone } = sale(c);
      assert.equal(c.cash - stock.cash, all, 'cash of the sale: ' + JSON.stringify(c));
      assert(gone >= 0 && (gone === 0) === (all === 0), `${gone} are gone for ${all}`);
    },
    (c) => !c.open.length && !c.hands,
  );
  assert.equal(sale(sold).gone, sold.deals.at(-1)!.n, 'the notice names the number');
  assert.equal(sale(sold).gone, 12);
  good(`${sale(sold).gone} wafers sold for ${((sold.cash - stock.cash) / 100).toFixed(2)} cr`);

  // Bought there, and the page is closed while a bot is out.
  const none = await count(p, 'lattice');
  await tap(p, 'direction:receive');
  await choose(p, 'transferGood', 'lattice');
  await tap(p, 'transferMax');
  await tap(p, 'sendTransfer');
  const spent = paid(none);
  const buys = (c: Count) => {
    const { all, gone } = spent(c);
    assert.equal(none.cash - c.cash, all, 'cash of the purchase: ' + JSON.stringify(c));
    assert((gone === 0) === (all === 0), `${-gone} came for ${all}`);
    assert.equal(mine(c) + c.town, mine(none) + none.town, 'nobody else has any lattice');
  };
  await watch(p, 'lattice', 'A bot should carry some', buys, (c) => c.hands > 0);
  await p.close();
  p = await open();
  await watch(p, 'lattice', 'It should come aboard after the page was opened again', buys, (c) => c.express > 0 && !c.hands);
  const got = await count(p, 'lattice');
  for (const id of await p.evaluate(() => Object.keys(window.beltTable.view.me.transfers))) await p.evaluate((id) => window.beltTable.order({ type: 'cancelTransfer', transfer: +id }), id);
  good(`${mine(got)} lattice bought for ${((none.cash - got.cash) / 100).toFixed(2)} cr, with the page closed while a bot was out`);

  // The lattice now occupies one stack. Only 20 of the remaining 28 wafers fit.
  const waiting = await count(p, 'wafer');
  assert.deepEqual([waiting.express, waiting.barge, waiting.hands], [0, 28, 0]);
  await transfer(p, barge, 'ship:' + express, 'wafer', 'send');
  await tap(p, 'transferMax');
  assert.equal(await p.locator('input[name=transferQty]').inputValue(), '20');
  await tap(p, 'sendTransfer');
  const last = await watch(p, 'wafer', 'The selected stack should cross', same(waiting),
    (c) => !c.open.length && !c.hands && c.express === 20);
  assert.deepEqual([last.express, last.barge], [20, 8]);
  assert.equal(mine(last) + sale(sold).gone, mine(start));
  good(`${last.express} wafers received, ${last.barge} retained on the barge, ${sale(sold).gone} sold, all ${mine(start)} accounted for`);
  await shot(p, `cargo-${engine.name()}-full`);

  // The ship flies off in the middle of a sale.
  const offered = await p.evaluate(() => window.beltTable.view.colony!.town.quotes.bids.wafer?.length ?? 0);
  if (offered) {
    await transfer(p, express, 'station:' + station, 'wafer', 'send');
    await tap(p, 'transferMax');
    await tap(p, 'sendTransfer');
    const rest = paid(last);
    const pays = (c: Count) => assert.equal(c.cash - last.cash, rest(c).all, 'cash of the last sale: ' + JSON.stringify(c));
    await watch(p, 'wafer', 'A bot should carry some', pays, (c) => c.hands > 0);
    await choose(p, 'transferWith', 'station:0');
    await tap(p, 'approach');
    const away = await watch(p, 'wafer', 'Every bot should be home', pays, (c) => !c.open.length && !c.hands);
    assert.equal(away.barge, last.barge);
    assert.equal(rest(away).gone, away.deals.slice(last.deals.length).reduce((n, d) => n + d.n, 0), 'sold, or still aboard');
    good(`it flew off in the middle of a sale: ${rest(away).gone} sold, ${mine(away)} still aboard, none lost`);
  } else throw Error('The colony wants no more wafers, so that the last part did not run');
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name(), `cargo, counted ${looks} times`);
} catch (e) {
  await shot(p, `cargo-${engine.name()}-failed`).catch(() => undefined);
  console.log('page errors:', errors);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
