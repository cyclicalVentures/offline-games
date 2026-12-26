/**
 * tsx tests/belt-foundry/deal-study.ts mode=way seeds=30041,30042 tries=10 minutes=4 away=300,450
 * tsx tests/belt-foundry/deal-study.ts mode=lot seeds=30041,30042 tries=10 minutes=4 away=450 lot=12 good=motor busy=control
 * tsx tests/belt-foundry/deal-study.ts mode=make seeds=30041,30042 tries=10 minutes=8 differs=without
 * tsx tests/belt-foundry/deal-study.ts mode=trade seeds=30041,30042 tries=10 minutes=5 away=300 courier=1 differs=without
 * tsx tests/belt-foundry/deal-study.ts mode=launch seeds=30041,30042 tries=10 minutes=4
 *
 * way: what a trip costs, far and near, with a small load and with a large one both ways, for the works and for a courier.
 * lot: what one lot costs the company that would sell it, and what it is worth to the one that would buy it.
 * trade: the three ways to come by the lot, each really played: the buyer makes it, buys it from the other company while that
 * one makes it and brings it, or buys it from the station. It says who sold each unit, and what both of them got out of it.
 * make: only what the lot costs each of them to make, for companies that differ. launch: what it costs to have a courier.
 *
 * Each way to do it is played for the same time from the same start, and what the company has less at the end is what it
 * cost. Where a drill happens to stand is worth more than a small lot, so every number is the middle of many tries, each at
 * another rock, and comes with its error. With json=file it also writes one line for each number, and rules=name says in
 * the tables which copy of the game it was.
 */
import { appendFileSync } from 'node:fs';
import { GOODS, GOOD_INFO, addStock, bomOf, type Good, type MadeGood, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { bag, pour, type Bag } from '../../src/games/belt-foundry/core/bag';
import { stationBy } from '../../src/games/belt-foundry/core/claims';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { problems } from '../../src/games/belt-foundry/core/audit';
import type { State } from '../../src/games/belt-foundry/core/state';
import { BUYER, COURIER, FAB2, PLAIN, SELLER, SHIP, STOCK, TWICE, aboard, asks, bids, dealMatch, holdings, ore, play, script, spend, worksOf, worth, type Setup, type Task } from './deal';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { mode = 'lot', seeds = '30041,30042', lot = '12', good = 'motor', busy = 'control', minutes = '4', away = '', differs = 'plain' } = args;
const tries = Number(args.tries ?? 10);
const n = Number(lot),
  sold = good as MadeGood,
  needed = busy as MadeGood,
  ticks = Number(minutes) * 600,
  g = GOODS.indexOf(sold);
const far = away ? away.split(',').map(Number) : [];
/** What makes the two companies different. */
const SETUPS: Record<string, Setup> = {
  plain: {},
  // The buyer never built a Fabricator II.
  without: { ships: [SHIP, PLAIN] },
  // The seller has two.
  twice: { ships: [TWICE, SHIP] },
  both: { ships: [TWICE, PLAIN] },
  // No copper at the buyer's home, so no wire but what it has: and it has none.
  copper: { lacks: [null, 'copper'], stock: { seller: STOCK.seller, buyer: { ...STOCK.buyer, wire: 0 } } },
  // The buyer has copper and no iron to speak of, so steel is dear to it.
  silica: { lacks: ['silica', null] },
};
const setup = SETUPS[differs];
/** Which rules this copy of the game has, for the tables. */
const rules = args.rules ?? 'these';
/** The same numbers for a program to read, one line each. */
const rows: object[] = [];
const cr = (cents: number) => (Number.isFinite(cents) ? (cents / 100).toFixed(0) : 'no price');
const clock = (tick: number | null) => (tick === null ? 'never' : `${Math.floor(tick / 600)}:${String(Math.floor((tick % 600) / 10)).padStart(2, '0')}`);
const list = (goods: Bag | Stock) =>
  (Array.isArray(goods) ? goods.map((k, i) => [GOODS[i], k] as const) : Object.entries(goods))
    .filter(([, k]) => k)
    .map(([k, v]) => `${v! > 0 ? '+' : ''}${v} ${k}`)
    .join(', ') || 'nothing';

interface Arm {
  goods: Bag;
  /** Cents in its account at the end of each try. */
  cash: number[];
  /** Units of the lot that it got from the other company or sold to it, and what it had with the station, in all tries. */
  traded: { company: number; station: number };
  /** What each try left, on its own. */
  each: Bag[];
  /** Ore that lay about because nothing had any use for it, part of the goods. */
  idle: Bag;
  /** When the whole lot was aboard the works, in the slowest try. */
  at: number | null;
  /** Ticks without cutting, and when it reached the depot, and when the whole errand was over, in the slowest try. */
  away: number;
  there: number | null;
  back: number | null;
}
interface How {
  courier?: boolean;
  ready?: Stock;
  load?: Stock;
  places?: Setup;
  homes?: readonly number[];
}
/**
 * The same at several rocks, and the middle of what is left. One try alone says little: where the drill happens to stand
 * on the rock is worth as much as a small lot. A company without a task lies there and does nothing.
 */
function runBoth(seed: number, tasks: readonly [Task | null, Task | null], how: How = {}): [Arm, Arm] {
  const all = Array.from({ length: tries }, (_, i) => once(seed, tasks, how, i));
  return [SELLER, BUYER].map((seat) => {
    const mine = all.map((both) => both[seat]);
    const mean = (of: (arm: Try) => Bag) => GOODS.map((_, i) => mine.reduce((sum, arm) => sum + of(arm)[i], 0) / tries);
    const last = (of: (arm: Try) => number | null) => (mine.some((arm) => of(arm) === null) ? null : Math.max(...mine.map((arm) => of(arm)!)));
    if (args.each && tasks[seat]) console.log('    ', JSON.stringify(tasks[seat]).slice(0, 90), mine.map((x) => `${(x.away / 10).toFixed(0)} s, ${ore(x.goods).toFixed(0)} ore`).join(' | '));
    return {
      each: mine.map((x) => x.goods),
      goods: mean((x) => x.goods),
      idle: mean((x) => x.idle),
      cash: mine.map((x) => x.cash),
      traded: { company: mine.reduce((sum, x) => sum + x.traded.company, 0), station: mine.reduce((sum, x) => sum + x.traded.station, 0) },
      away: mine.reduce((sum, x) => sum + x.away, 0) / tries,
      at: last((x) => x.at),
      there: last((x) => x.there),
      back: last((x) => x.back),
    };
  }) as [Arm, Arm];
}
const run = (seed: number, seat: number, task: Task, how: How = {}) => runBoth(seed, seat === SELLER ? [task, null] : [null, task], how)[seat];
type Try = Omit<Arm, 'each' | 'cash'> & { cash: number };
function once(seed: number, tasks: readonly [Task | null, Task | null], { courier = false, ready = {}, load = {}, places = setup, homes = far }: How, nth: number): Try[] {
  const stock = places.stock ?? STOCK;
  const [near, other = near] = homes.length ? homes : [600];
  const full = (seat: number, goods: Stock) => (tasks[seat] ? addStock({ ...goods }, load) : goods);
  const state = dealMatch(seed, {
    ...places,
    away: [near, other],
    rock: nth,
    stock: { seller: full(SELLER, stock.seller), buyer: full(BUYER, stock.buyer) },
    couriers: [courier && !!tasks[SELLER], courier && !!tasks[BUYER]],
  });
  const carried = [...new Set([sold, ...Object.keys(load), ...Object.keys(ready)])] as Good[];
  const sides = tasks.map((task, seat) => {
    if (task)
      bag(ready).forEach((k, i) => {
        state.accounts[seat].stock[0][i] += k;
        state.ledger.start[i] += k;
        state.ledger.stations[0].start[i] += k;
      });
    const none: Try = { goods: bag(), idle: bag(), cash: 0, traded: { company: 0, station: 0 }, away: 0, at: null, there: null, back: null };
    return { task, seat, decides: task && script(task), had: aboard(state, seat, sold), spent: bag(), seen: state.accounts[seat].nextFill, arm: none };
  });
  play(state, sides.map((s) => s.decides), ticks, () => {
    const fresh = sides.map((s) => state.accounts[s.seat].fills.filter((f) => f.id >= s.seen && f.good === g));
    for (const { task, seat, decides, had, spent, arm } of sides) {
      if (!task) continue;
      if (arm.at === null && aboard(state, seat, sold) >= had + n) arm.at = state.tick;
      if (state.tick % 50 === 0) spend(state, seat, spent, carried);
      if (stationBy(state, state.hulls.filter((h) => h.owner === seat).at(-1)!) !== null) arm.there ??= state.tick;
      if (!worksOf(state, seat).parts.some((p) => p.dig)) arm.away++;
      if (decides!.over()) arm.back ??= state.tick;
      // Both sides of one bargain are written down with the same moment, price and number.
      const theirs = [...fresh[1 - seat]];
      for (const f of fresh[seat]) {
        const i = theirs.findIndex((o) => o.side !== f.side && o.tick === f.tick && o.price === f.price && o.qty === f.qty);
        if (i >= 0) theirs.splice(i, 1);
        arm.traded[i >= 0 ? 'company' : 'station'] += f.qty;
      }
      sides[seat].seen = state.accounts[seat].nextFill;
    }
  });
  const wrong = problems(state);
  if (wrong.length) console.log('AUDIT', wrong.slice(0, 3));
  return sides.map(({ task, seat, spent, arm }) => {
    if (task && (task.sell || task.buy || task.out || task.fetch) && arm.back === null) console.log('NOT OVER', seed, nth, seat, courier ? 'courier' : 'works', JSON.stringify(task));
    const { goods, cash } = holdings(state, seat);
    pour(goods, spent);
    return { ...arm, goods, cash, idle: spent.map((k, i) => (i < 6 ? k : 0)) };
  });
}
const minus = (a: Bag, b: Bag): Bag => a.map((x, i) => Math.round(x - b[i]));
/** What `b` has less than `a` in each try, `more` of the good than it counts itself, at the reference prices, and in money. */
const eachLess = (a: Arm, b: Arm, more = 0) =>
  a.each.map((x, i) => x.reduce((sum, k, j) => sum + (k - b.each[i][j] + (more && j === g ? more : 0)) * GOOD_INFO[GOODS[j]].reference, a.cash[i] - b.cash[i]));
const meanOf = (list: number[]) => list.reduce((sum, x) => sum + x, 0) / list.length;
/** How far the mean of these may be from the truth, two times out of three. */
const errorOf = (list: number[]) => Math.sqrt(list.reduce((sum, x) => sum + (x - meanOf(list)) ** 2, 0) / Math.max(1, list.length - 1) / list.length);
const about = (list: number[]) => `${cr(meanOf(list))} ± ${cr(errorOf(list))} at reference prices`;

/** What goods come to with the makers' offers once they have looked at every book, with nobody else about. */
function prices(seed: number) {
  const quiet: State = dealMatch(seed, setup);
  play(quiet, [null, null], 600);
  const view = viewFor(quiet, BUYER);
  /** Low and high, by the book, and the same with ore that lay about anyway for nothing. */
  const cost = (goods: Bag, idle: Bag = bag()) => {
    const all = worth(view, goods),
      used = worth(view, minus(goods, idle));
    return { low: all.fetch, high: all.replace, usedLow: used.fetch, usedHigh: used.replace, short: all.short };
  };
  return { view, cost };
}
type Cost = Pick<ReturnType<ReturnType<typeof prices>['cost']>, 'low' | 'high' | 'usedLow' | 'usedHigh'>;
const range = (c: Cost) => `${cr(c.low)} to ${cr(c.high)} (without idle ore ${cr(c.usedLow)} to ${cr(c.usedHigh)})`;
const billOf = (modules: readonly Placed[]) => modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {}, prices: 2 } as never)), {} as Stock);

/** What `b` has less than `a`. */
const lost = (cost: ReturnType<typeof prices>['cost'], a: Arm, b: Arm, more = 0) => {
  const goods = minus(a.goods, b.goods).map((x, i) => x + (more && i === g ? more : 0));
  return { ...cost(goods, minus(a.idle, b.idle)), goods, each: eachLess(a, b, more) };
};
type Lost = ReturnType<typeof lost>;
const say = (what: string, c: Lost, arm: Arm) =>
  console.log(`  ${what}: ${about(c.each)}; by the book ${range(c)}; ${ore(c.goods).toFixed(0)} units of ore; lot aboard ${clock(arm.at)}, not cutting ${(arm.away / 10).toFixed(0)} s, at the depot ${clock(arm.there)}, over ${clock(arm.back)}; ${list(c.goods)}`);
const numbers = ({ low, high, usedLow, usedHigh, each }: Lost) => ({ low, high, usedLow, usedHigh, each: each.map(Math.round) });
const plain = setup.ships?.[BUYER] === PLAIN;
const own: Task['make'] = plain ? [] : [[needed, null]];

if (mode === 'lot' || mode === 'make')
  for (const seed of seeds.split(',').map(Number)) {
    const { view, cost } = prices(seed);
    console.log(`\n${rules} rules, seed ${seed}, ${tries} tries, ${n} ${sold}, ${minutes} minutes, ${mode === 'lot' ? (away || 600) + ' cells' : 'at home'}, ${differs}`);
    const maker = asks(view, sold, n),
      their = bids(view, sold, n);
    console.log(`  makers sell ${maker.filled} of ${n} for ${cr(maker.cash)} (last one ${cr(maker.worst ?? 0)}), and would pay ${cr(their.cash)} for ${their.filled}`);
    const row = (who: string, what: string, c: Lost, arm: Arm) => {
      say(`${who} ${what}`, c, arm);
      rows.push({ rules, seed, tries, away, differs, lot: n, good: sold, who, what, at: arm.at, over: arm.back, notCutting: arm.away / 10, ...numbers(c) });
      return c;
    };
    const s0 = run(seed, SELLER, { make: [] });
    const s1 = run(seed, SELLER, { make: [[sold, n]] });
    row('seller', 'makes it', lost(cost, s0, s1, n), s1);
    const b0 = run(seed, BUYER, { make: own });
    const b1 = run(seed, BUYER, { make: [[sold, n], ...own], ...(plain ? { build: FAB2 } : {}) });
    row('buyer', plain ? 'builds a Fabricator II and makes it' : 'makes it itself', lost(cost, b0, b1, n), b1);
    if (plain) console.log(`    of that the Fabricator II, which it keeps: ${range(cost(bag(billOf(FAB2))))}`);
    if (mode === 'make') continue;
    for (const courier of [false, true]) {
      const by = courier ? 'courier' : 'works';
      const sells = run(seed, SELLER, { make: [[sold, n]], sell: { good: sold, n, price: 1e6 } }, { courier });
      row('seller', 'brings it, ' + by, lost(cost, s1, sells), sells);
      const gets = run(seed, BUYER, { make: own, fetch: { [sold]: n } }, { courier, ready: { [sold]: n } });
      row('buyer', 'fetches it, ' + by, lost(cost, b0, gets, n), gets);
    }
  }

if (mode === 'trade')
  for (const seed of seeds.split(',').map(Number)) {
    const { view, cost } = prices(seed);
    const courier = !!args.courier,
      build = plain ? { build: FAB2 } : {};
    const maker = asks(view, sold, n),
      their = bids(view, sold, n),
      middle = Math.round((view.market[sold].asks[0][0] + view.market[sold].bids[0][0]) / 2);
    // What a unit costs between them, unless told: halfway between what the makers ask and what they pay.
    const price = args.price ? Number(args.price) * 100 : middle;
    console.log(`\n${rules} rules, seed ${seed}, ${tries} tries, ${n} ${sold}, ${minutes} minutes, ${away || 600} cells, ${differs}, ${courier ? 'couriers' : 'the works fly'}`);
    console.log(`  makers sell ${maker.filled} of ${n} for ${cr(maker.cash)} (last one ${cr(maker.worst ?? 0)}), and would pay ${cr(their.cash)} for ${their.filled}; between the companies ${(price / 100).toFixed(2)} each`);
    // Enough for the lot at any price, or an order would be turned down.
    const how: How = { courier, places: { ...setup, cash: 100000 } };
    const [s0, b0] = runBoth(seed, [{ make: [] }, { make: own }], how);
    const tell = (who: string, what: string, from: Arm, arm: Arm, more: number) => {
      const c = lost(cost, from, arm, more);
      say(`${who} ${what}`, c, arm);
      console.log(`    ${arm.traded.company / tries} units with the other company, ${arm.traded.station / tries} with the station`);
      rows.push({ rules, seed, tries, away, differs, lot: n, good: sold, courier, price, who, what, at: arm.at, over: arm.back, notCutting: arm.away / 10, company: arm.traded.company / tries, station: arm.traded.station / tries, ...numbers(c), maker: { cash: maker.cash, filled: maker.filled, bid: their.cash, taken: their.filled } });
    };
    // Without own=0, for a company that has to build a Fabricator II first needs far longer than the others.
    if (args.own !== '0') tell('buyer', 'makes it itself', b0, run(seed, BUYER, { make: [[sold, n], ...own], ...build }, how), n);
    tell('buyer', 'buys it from the station', b0, run(seed, BUYER, { make: own, buy: { good: sold, n, price: 2 * GOOD_INFO[sold].reference } }, how), n);
    const [sells, buys] = runBoth(seed, [{ make: [[sold, n]], sell: { good: sold, n, price } }, { make: own, buy: { good: sold, n, price } }], how);
    tell('buyer', 'buys it from the other company', b0, buys, n);
    tell('seller', 'makes it, brings it and sells it', s0, sells, 0);
    // The same without a buyer: what the makers pay for it.
    tell('seller', 'makes it, brings it and sells it to the station', s0, run(seed, SELLER, { make: [[sold, n]], sell: { good: sold, n, price: Math.round(GOOD_INFO[sold].reference / 2) } }, how), 0);
  }

if (mode === 'way')
  for (const seed of seeds.split(',').map(Number)) {
    const { cost } = prices(seed);
    const back = (args.back ?? 'silica') as Good;
    console.log(`\n${rules} rules, seed ${seed}, ${tries} tries, ${minutes} minutes, what a trip costs, ${sold} out and ${back} home`);
    for (const d of far.length ? far : [150, 300, 450, 600])
      for (const [out, home] of [[12, 0], [120, 120]]) {
        const load: Stock = { [sold]: out },
          ready: Stock = home ? { [back]: home } : {};
        // A courier that only lies there changes nothing, so staying is the same for both.
        const stay = run(seed, SELLER, { make: [] }, { homes: [d], load, ready });
        for (const courier of [false, true]) {
          const trip = run(seed, SELLER, { make: [], out: load, ...(home ? { fetch: ready } : {}) }, { courier, homes: [d], load, ready });
          const c = lost(cost, stay, trip);
          say(`${d} cells, ${out} out${home ? ' and ' + home + ' home' : ''}, ${courier ? 'courier' : 'works'}`, c, trip);
          rows.push({ rules, seed, tries, cells: d, courier, out, home, notCutting: (trip.away - stay.away) / 10, over: trip.back, ...numbers(c) });
        }
      }
  }

if (mode === 'launch')
  for (const seed of seeds.split(',').map(Number)) {
    const { cost } = prices(seed);
    const bill = billOf(COURIER);
    const places: Setup = { ...setup, stock: { seller: addStock({ ...STOCK.seller }, bill), buyer: STOCK.buyer } };
    const stay = run(seed, SELLER, { make: [] }, { places });
    const built = run(seed, SELLER, { make: [], launch: true }, { places });
    const c = lost(cost, stay, built);
    console.log(`${rules} rules, seed ${seed}: a courier takes ${list(bill)}, ${range(cost(bag(bill)))}, ${ore(bag(bill)).toFixed(0)} units of ore in it`);
    say('with the work of the bots that build it', c, built);
    rows.push({ rules, seed, tries, bill: cost(bag(bill)), ...numbers(c) });
  }
if (args.json) appendFileSync(args.json, rows.map((r) => JSON.stringify({ mode, minutes, ...r }) + '\n').join(''));
