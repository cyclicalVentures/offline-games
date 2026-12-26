/**
 * tsx tests/belt-foundry/deal-study.ts mode=lot seeds=30041,30042 lot=12 good=motor busy=control minutes=8 away=150,150 differs=plain
 * tsx tests/belt-foundry/deal-study.ts mode=way seeds=30041 minutes=8 away=150,300,450,600
 * tsx tests/belt-foundry/deal-study.ts mode=launch seeds=30041 minutes=8
 * With json=file it also writes one line of numbers for each try, and rules=name says in the tables which copy of the game it was.
 *
 * lot: what one lot costs the company that would sell it, and what it is worth to the one that would buy it, with the works
 * making the trip and with a courier. way: what a trip costs, far and near, for a small load, a large one and one each way.
 * launch: what it costs to have a courier. Each way to do it is played for the same time from the same start, and what the
 * company has less at the end is what it cost.
 */
import { appendFileSync } from 'node:fs';
import { GOODS, addStock, bomOf, type Good, type MadeGood, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { bag, pour, type Bag } from '../../src/games/belt-foundry/core/bag';
import { atDepot } from '../../src/games/belt-foundry/core/claims';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { problems } from '../../src/games/belt-foundry/core/audit';
import type { State } from '../../src/games/belt-foundry/core/state';
import { BUYER, COURIER, FAB2, PLAIN, SELLER, SHIP, STOCK, TWICE, aboard, asks, bids, dealMatch, holdings, ore, play, script, spend, worksOf, worth, type Setup, type Task } from './deal';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { mode = 'lot', seeds = '30041,30042', lot = '12', good = 'motor', busy = 'control', minutes = '8', away = '', differs = 'plain' } = args;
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
  /** Ore that lay about because nothing had any use for it, part of the goods. */
  idle: Bag;
  at: number | null;
  /** Ticks without cutting, and when it reached the depot, and when the whole errand was over. */
  away: number;
  there: number | null;
  back: number | null;
}
function run(seed: number, seat: number, task: Task, { courier = false, ready = {}, load = {}, places = setup, homes = far as readonly number[] }: { courier?: boolean; ready?: Stock; load?: Stock; places?: Setup; homes?: readonly number[] } = {}): Arm {
  const stock = places.stock ?? STOCK;
  const mine = seat === SELLER ? 'seller' : 'buyer';
  const state = dealMatch(seed, {
    ...places,
    ...(homes.length ? { away: [homes[0], homes[1] ?? homes[0]] as const } : {}),
    stock: { ...stock, [mine]: addStock({ ...stock[mine] }, load) },
    couriers: [seat === SELLER && courier, seat === BUYER && courier],
  });
  bag(ready).forEach((k, i) => {
    state.accounts[seat].stock[i] += k;
    state.ledger.start[i] += k;
  });
  const had = aboard(state, seat, sold);
  const spent = bag();
  let at: number | null = null,
    gone = 0,
    there: number | null = null,
    back: number | null = null;
  const carried = [...new Set([sold, ...Object.keys(load), ...Object.keys(ready)])] as Good[];
  play(state, seat === SELLER ? [script(task), null] : [null, script(task)], ticks, () => {
    if (at === null && aboard(state, seat, sold) >= had + n) at = state.tick;
    if (state.tick % 50 === 0) spend(state, seat, spent, carried);
    const works = worksOf(state, seat),
      hulls = state.hulls.filter((h) => h.owner === seat);
    if (atDepot(state, hulls.at(-1)!)) there ??= state.tick;
    if (!works.parts.some((p) => p.dig)) gone++;
    if (there !== null && !atDepot(state, hulls.at(-1)!) && hulls.at(-1)!.route.every((w) => w.kind === 'mine') && !state.corps[seat].transfers.length) back ??= state.tick;
  });
  const wrong = problems(state);
  if (wrong.length) console.log('AUDIT', wrong.slice(0, 3));
  const { goods } = holdings(state, seat);
  return { goods: pour(goods, spent), idle: spent.map((k, i) => (i < 6 ? k : 0)), at, away: gone, there, back };
}
const minus = (a: Bag, b: Bag): Bag => a.map((x, i) => x - b[i]);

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
const plus = (a: Cost, b: Cost, sign = 1): Cost => ({
  low: a.low + (sign > 0 ? b.low : -b.high),
  high: a.high + (sign > 0 ? b.high : -b.low),
  usedLow: a.usedLow + (sign > 0 ? b.usedLow : -b.usedHigh),
  usedHigh: a.usedHigh + (sign > 0 ? b.usedHigh : -b.usedLow),
});
const range = (c: Cost) => `${cr(c.low)} to ${cr(c.high)} (without idle ore ${cr(c.usedLow)} to ${cr(c.usedHigh)})`;
const lots = GOODS.map((_, i) => (i === g ? n : 0));
const billOf = (modules: readonly Placed[]) => modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {}, prices: 2 } as never)), {} as Stock);

if (mode === 'lot')
  for (const seed of seeds.split(',').map(Number)) {
    const { view, cost } = prices(seed);
    console.log(`\n${rules} rules, seed ${seed}, ${n} ${sold}, ${minutes} minutes, ${away || 'homes as the map has them'}, ${differs}`);
    const maker = asks(view, sold, n),
      their = bids(view, sold, n);
    console.log(`  makers sell ${maker.filled} of ${n} for ${cr(maker.cash)} (last one ${cr(maker.worst ?? 0)}), and would pay ${cr(their.cash)} for ${their.filled}`);
    /** What `b` has less than `a`, `lot` more of the good than it counts itself. */
    const lost = (a: Arm, b: Arm, lot = 0) => {
      const goods = minus(a.goods, b.goods).map((x, i) => x + (lot ? lots[i] : 0));
      return { ...cost(goods, minus(a.idle, b.idle)), goods };
    };
    const say = (what: string, c: Cost & { goods: Bag }, arm: Arm) =>
      console.log(`  ${what}: ${range(c)}; ${ore(c.goods).toFixed(0)} units of ore in it; lot aboard ${clock(arm.at)}, not cutting ${(arm.away / 10).toFixed(0)} s, at the depot ${clock(arm.there)}, over ${clock(arm.back)}; ${list(c.goods)}`);
    const s0 = run(seed, SELLER, { make: [] });
    const s1 = run(seed, SELLER, { make: [[sold, n]] });
    const making = lost(s0, s1, n);
    say('seller makes it', making, s1);
    const bring = [false, true].map((courier) => {
      const arm = run(seed, SELLER, { make: [[sold, n]], sell: { good: sold, n, price: 1e6 } }, { courier });
      // The courier itself is not part of what is left, only what is aboard. It has nothing in it at the beginning either.
      const c = lost(s1, arm);
      say(`seller brings it, ${courier ? 'courier' : 'works'}`, c, arm);
      return c;
    });
    const plain = setup.ships?.[BUYER] === PLAIN;
    const own: Task['make'] = plain ? [] : [[needed, null]];
    const b0 = run(seed, BUYER, { make: own });
    const b1 = run(seed, BUYER, { make: [[sold, n], ...own], ...(plain ? { build: FAB2 } : {}) });
    const self = lost(b0, b1, n);
    say(plain ? 'buyer builds a Fabricator II and makes it' : 'buyer makes it itself', self, b1);
    if (plain) console.log(`    of that the Fabricator II, which it keeps: ${range(cost(bag(billOf(FAB2))))}`);
    const get = [false, true].map((courier) => {
      const arm = run(seed, BUYER, { make: own, fetch: { [sold]: n } }, { courier, ready: { [sold]: n } });
      const c = lost(b0, arm, n);
      say(`buyer fetches it, ${courier ? 'courier' : 'works'}`, c, arm);
      return c;
    });
    const market = maker.filled >= n ? maker.cash : Infinity;
    const inTime = b1.at !== null;
    ['nobody has a courier', 'courier for the seller', 'courier for the buyer', 'a courier for both'].forEach((who, i) => {
      const least = plus(making, bring[i & 1]);
      const most = plus(self, get[i >> 1], -1);
      const top = Math.min(inTime ? most.high : Infinity, market);
      rows.push({ rules, seed, away, differs, lot: n, good: sold, who, least, most, inTime, market: Number.isFinite(market) ? market : null, sellerAt: s1.at, buyerAt: b1.at });
      console.log(`  ${who}: SELLER'S LEAST ${range(least)}   BUYER'S MOST ${inTime ? range(most) : 'it cannot have it otherwise'}${market === Infinity ? '' : ', the makers ' + cr(market)}   widest ${top - least.low > 0 ? 'overlap' : 'gap'} ${cr(Math.abs(top - least.low))}`);
    });
  }

if (mode === 'way')
  for (const seed of seeds.split(',').map(Number)) {
    const { cost } = prices(seed);
    const back = (args.back ?? 'silica') as Good;
    const courierCost = cost(bag(billOf(COURIER)));
    console.log(`\n${rules} rules, seed ${seed}, ${minutes} minutes, what a trip costs, ${sold} out and ${back} home`);
    for (const d of far.length ? far : [150, 300, 450, 600]) {
      const stays = new Map<number, Arm>();
      const saved: number[][] = [];
      for (const courier of [false, true]) {
        const said: string[] = [];
        [[12, 0], [120, 0], [120, 120]].forEach(([out, home], i) => {
          const load: Stock = { [sold]: out },
            ready: Stock = home ? { [back]: home } : {};
          // Staying at home is the same with a courier that does nothing.
          const stay = stays.get(i) ?? run(seed, SELLER, { make: [] }, { homes: [d], load, ready });
          stays.set(i, stay);
          const trip = run(seed, SELLER, { make: [], out: load, ...(home ? { fetch: ready } : {}) }, { courier, homes: [d], load, ready });
          const c = cost(minus(stay.goods, trip.goods), minus(stay.idle, trip.idle));
          (saved[i] ??= []).push(c.low, c.high, c.usedLow, c.usedHigh);
          said.push(`${out}${home ? ' and ' + home + ' home' : ''}: ${range(c)}, ${((trip.away - stay.away) / 10).toFixed(0)} s not cutting, over ${clock(trip.back)}`);
          rows.push({ rules, seed, cells: d, courier, out, home, ...c, notCutting: (trip.away - stay.away) / 10, over: trip.back });
        });
        console.log(`  ${d} cells, ${courier ? 'courier' : 'works  '}: ${said.join(' | ')}`);
      }
      // What the courier costs against what each trip of the works costs more than one of the courier: worst and best case.
      const trips = saved.map(([low, high, usedLow, usedHigh, cLow, cHigh, cUsedLow, cUsedHigh]) => {
        const count = (price: number, less: number) => (less > 0 ? (price / less).toFixed(1) : 'never');
        return `${count(courierCost.low, low - cLow)} by what goods fetch, ${count(courierCost.high, high - cHigh)} by what they cost, ${count(courierCost.high, usedLow - cUsedLow)} at the worst, ${count(courierCost.low, usedHigh - cUsedHigh)} at the best`;
      });
      console.log(`  ${d} cells, trips until a courier (${range(courierCost)}) has paid for itself: small load ${trips[0]} | large ${trips[1]} | both ways ${trips[2]}`);
    }
  }

if (mode === 'launch')
  for (const seed of seeds.split(',').map(Number)) {
    const { cost } = prices(seed);
    const bill = billOf(COURIER);
    const places: Setup = { ...setup, ships: [[...SHIP], SHIP], stock: { seller: addStock({ ...STOCK.seller }, bill), buyer: STOCK.buyer } };
    const stay = run(seed, SELLER, { make: [] }, { places });
    const built = run(seed, SELLER, { make: [], launch: true }, { places });
    const goods = minus(stay.goods, built.goods);
    console.log(`${rules} rules, seed ${seed}: a courier takes ${list(bill)}, ${range(cost(bag(bill)))}, ${ore(bag(bill)).toFixed(0)} units of ore in it`);
    console.log(`  with the work of the bots that build it: ${range(cost(goods, minus(stay.idle, built.idle)))}; ${list(goods)}`);
  }
if (args.json) appendFileSync(args.json, rows.map((r) => JSON.stringify({ mode, minutes, ...r }) + '\n').join(''));
