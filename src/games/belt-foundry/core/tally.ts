import { MODULE_TYPES, isProject, type CompanyReport, type FleetShip, type MatchReport, type Placed } from '../shared';
import { KINDS, REFERENCE, bag, pour, toStock, type Bag } from './bag';
import { colonyReport } from './colony/view';
import { underWay } from './freight';
import { defOf, hullsOf } from './hull';
import { goodsOf } from './firms';
import { insideOf } from './industry';
import type { Corp, Hull, State, Trip } from './state';

/** Units that came in together: how many, and what each cost in cents. Null for what the company mined or made itself. */
export type Lot = [units: number, cost: number | null];
/**
 * What a company did, counted where it happens and shown to everybody once the match is over. Nothing in the match looks
 * at it. A match that began before this was counted has none, and never gets one: half a count would be wrong.
 */
export interface Tally {
  /** Units brought in from space, units made, and materials recovered from its own rooms and plans. */
  gathered: Bag;
  made: Bag;
  returned: Bag;
  /** Units and cents of all trades, and of those with other companies. */
  bought: Bag;
  paid: Bag;
  sold: Bag;
  earned: Bag;
  peers: { units: number; cash: number };
  /** Bought units that were sold again: what they had cost and what they brought. */
  resold: Bag;
  basis: Bag;
  proceeds: Bag;
  /** What bought units had cost that were built in, used up or lost. */
  used: Bag;
  /** What it holds of each good, oldest first: aboard its ships, and at each station, where alone goods are bought and sold. */
  aboard: Lot[][];
  depots: Lot[][][];
  /** The same for what freighters bring to each station. */
  way: Lot[][][];
  /** Units that came in without a trade since the lots were last brought up to date. */
  fresh: Bag;
  /** Strength taken from rooms of others, and lost by its own. */
  dealt: number;
  taken: number;
  destroyed: number;
  lost: number;
  ships: Fallen[];
}
/** A ship that is gone, with everything that was planned or built when it fell. */
export interface Fallen {
  name: string;
  tick: number;
  /** Who shot it to pieces. Null when nobody did. */
  by: number | null;
  parts: [type: number, rot: number, x: number, y: number][];
}

export const noLots = (): Lot[][] => Array.from({ length: KINDS }, () => []);
const newTally = (stations: number): Tally => ({
  gathered: bag(),
  made: bag(),
  returned: bag(),
  bought: bag(),
  paid: bag(),
  sold: bag(),
  earned: bag(),
  peers: { units: 0, cash: 0 },
  resold: bag(),
  basis: bag(),
  proceeds: bag(),
  used: bag(),
  aboard: noLots(),
  depots: Array.from({ length: stations }, noLots),
  way: Array.from({ length: stations }, noLots),
  fresh: bag(),
  dealt: 0,
  taken: 0,
  destroyed: 0,
  lost: 0,
  ships: [],
});
/** Everything loose that a trader or a factory has, wherever it is. */
function ownedBy(state: State, owner: number): Bag {
  const firm = state.firms?.find((f) => f.account === owner);
  const { stock } = state.accounts[owner];
  const sum = firm ? goodsOf(firm, bag()) : bag();
  for (const here of stock) pour(sum, here);
  for (const { good, n } of underWay(state, owner)) sum[good] += n;
  return sum;
}
/** From the first tick on. What it starts with is its own. */
export function startTallies(state: State) {
  state.accounts.forEach((account, owner) => {
    if (account.name) account.deals = { cash: account.cash, goods: ownedBy(state, owner), bought: bag(), sold: bag() };
  });
  for (const corp of state.corps) {
    corp.tally = newTally(state.accounts[corp.seat].stock.length);
    pour(corp.tally.fresh, holdings(state, corp));
  }
}

/** Every loose unit aboard the ships of a company and in the hands of its bots. What is built in does not count. */
function carried(state: State, corp: Corp): Bag {
  const sum = bag();
  for (const hull of hullsOf(state, corp.seat)) for (const part of hull.parts) insideOf(part, sum);
  for (const bot of corp.bots) if (bot.n) sum[bot.good!] += bot.n;
  return sum;
}
/** The same with what lies at the stations or is on the way to one. */
export function holdings(state: State, corp: Corp): Bag {
  const sum = carried(state, corp);
  for (const here of state.accounts[corp.seat].stock) pour(sum, here);
  for (const { good, n } of underWay(state, corp.seat)) sum[good] += n;
  return sum;
}

function add(lots: Lot[], units: number, cost: number | null) {
  const last = lots.at(-1);
  if (last && last[1] === cost) last[0] += units;
  else if (units) lots.push([units, cost]);
}
/** The oldest units, with what they had cost. */
function* oldest(lots: Lot[], units: number): Generator<Lot> {
  while (units > 0 && lots.length) {
    const [all, cost] = lots[0];
    const n = Math.min(all, units);
    if (n === all) lots.shift();
    else lots[0][0] -= n;
    units -= n;
    yield [n, cost];
  }
}
export const inLots = (lots: Lot[]) => lots.reduce((sum, [n]) => sum + n, 0);
/**
 * Brings the lots in line with what is really there. What came in is known. What a station has more or less was carried
 * there or away, the oldest first, also from one station to the other. Everything else that is missing was built in, used up, shot or thrown away. Returns
 * the units that turned up without anybody having counted them.
 */
export function takeStock(state: State, corp: Corp, tally: Tally): Bag {
  const odd = bag();
  const { stock } = state.accounts[corp.seat];
  carried(state, corp).forEach((have, g) => {
    const aboard = tally.aboard[g];
    add(aboard, tally.fresh[g], null);
    tally.fresh[g] = 0;
    const move = (from: Lot[], to: Lot[], units: number) => {
      for (const [n, cost] of oldest(from, units)) add(to, n, cost);
    };
    const depots = tally.depots.map((lots, i) => ({ lots: lots[g], here: stock[i][g] }));
    for (const { lots, here } of depots) move(lots, aboard, inLots(lots) - here);
    for (const { lots, here } of depots) move(aboard, lots, here - inLots(lots));
    const gone = inLots(aboard) - have;
    for (const [n, cost] of oldest(aboard, gone)) tally.used[g] += n * (cost ?? 0);
    odd[g] = Math.max(0, -gone);
    add(aboard, odd[g], null);
    for (const { lots, here } of depots) {
      const missing = here - inLots(lots);
      add(lots, missing, null);
      odd[g] += missing;
    }
  });
  return odd;
}
/** Bought units that are still there. */
export const openLots = (tally: Tally, g: number): Lot[] => [tally.aboard, ...tally.depots, ...tally.way].flatMap((lots) => lots[g]).filter(([, cost]) => cost !== null);

interface Deal {
  good: number;
  n: number;
  price: number;
  /** Where they lie, and where the buyer gets them. */
  from: number;
  to: number;
}
/** Before the units and the money change hands. */
export function countTrade(state: State, owner: number, other: number, buys: boolean, { good: g, n, price, from, to }: Deal) {
  const corp = state.corps[owner];
  const tally = corp?.tally;
  if (!tally) return;
  takeStock(state, corp, tally);
  const cash = n * price;
  if (state.corps[other]) {
    tally.peers.units += n;
    tally.peers.cash += cash;
  }
  if (buys) {
    tally.bought[g] += n;
    tally.paid[g] += cash;
    // Remote lots enter the queue when allocated to a specific sailing.
    if (from === to) add(tally.depots[to][g], n, price);
    return;
  }
  tally.sold[g] += n;
  tally.earned[g] += cash;
  for (const [units, cost] of oldest(tally.depots[from][g], n)) {
    if (cost === null) continue;
    tally.resold[g] += units;
    tally.basis[g] += units * cost;
    tally.proceeds[g] += units * price;
  }
}
/**
 * Before the units and the money change hands between a bot and the colony. They come out of the ship and go into it, never
 * into a depot. A load can go at more than one price.
 */
export function countDeal(state: State, owner: number, buys: boolean, g: number, parts: readonly (readonly [price: number, n: number])[]) {
  const corp = state.corps[owner];
  const tally = corp?.tally;
  if (!tally) return;
  takeStock(state, corp, tally);
  for (const [price, n] of parts) {
    tally[buys ? 'bought' : 'sold'][g] += n;
    tally[buys ? 'paid' : 'earned'][g] += n * price;
    if (buys) add(tally.aboard[g], n, price);
    else
      for (const [units, cost] of oldest(tally.aboard[g], n)) {
        if (cost === null) continue;
        tally.resold[g] += units;
        tally.basis[g] += units * cost;
        tally.proceeds[g] += units * price;
      }
  }
}
/** Keep the existing per-destination lots in physical landing order. A later buy
 * on an idle route can overtake one in a queue at a different origin. For equal
 * arrival times runFreight visits trips in creation order. Lots on one trip
 * keep the order of purchases, including a second fill joining that trip. */
export function countLoading(state: State, trip: Trip, owner: number, g: number, n: number, price: number) {
  const lots = state.corps[owner]?.tally?.way[trip.to][g];
  if (!lots) return;
  let behind = 0;
  for (const other of state.freight.trips) {
    if (other.landed || other.to !== trip.to || other.due < trip.due || (other.due === trip.due && other.id <= trip.id)) continue;
    for (const load of other.loads) if (load.owner === owner && load.good === g) behind += load.n;
  }
  if (!behind) return add(lots, n, price);
  const head = [...oldest(lots, inLots(lots) - behind)];
  add(head, n, price);
  for (const [units, cost] of lots) add(head, units, cost);
  lots.splice(0, lots.length, ...head);
}
/** Before a freighter unloads, consume just the arriving lots. */
export function countLanding(state: State, owner: number, station: number, g: number, n: number) {
  const corp = state.corps[owner];
  if (!corp?.tally) return;
  takeStock(state, corp, corp.tally);
  for (const [units, cost] of oldest(corp.tally.way[station][g], n)) add(corp.tally.depots[station][g], units, cost);
}
/** Units that came in some other way than by a trade. */
export function countIn(corp: Corp, how: 'gathered' | 'made' | 'returned', g: number, n: number) {
  const { tally } = corp;
  if (!tally) return;
  tally[how][g] += n;
  tally.fresh[g] += n;
}
/** What comes with a ship that is sent after the last one was lost. */
export function countGift(corp: Corp, stock: Bag) {
  if (corp.tally) pour(corp.tally.fresh, stock);
}
export function countHit(state: State, owner: number, by: number | undefined, damage: number) {
  const { tally } = state.corps[owner];
  if (tally) tally.taken += damage;
  const other = by === undefined || by === owner ? undefined : state.corps[by].tally;
  if (other) other.dealt += damage;
}
export function countRoom(state: State, owner: number, by: number | undefined) {
  const { tally } = state.corps[owner];
  if (tally) tally.lost++;
  const other = by === undefined || by === owner ? undefined : state.corps[by].tally;
  if (other) other.destroyed++;
}
const compact = (parts: readonly Placed[]): Fallen['parts'] => parts.map(({ type, rot, x, y }) => [MODULE_TYPES.indexOf(type), rot, x, y]);
export function countShip(state: State, hull: Hull, by: number | undefined) {
  const { tally } = state.corps[hull.owner];
  // What was only planned never flew.
  const parts = [...hull.parts, ...hull.ghosts.filter((g) => g.lost)];
  if (tally && parts.length) tally.ships.push({ name: hull.name, tick: state.tick, by: by === hull.owner ? null : (by ?? null), parts: compact(parts) });
}

/** What one unit is worth at the end, in cents: the last price that was paid in this match, or the usual one. */
export const marks = (state: State): Bag => state.books.map((book, g) => book.last?.price ?? REFERENCE[g]);

const placed = (parts: Fallen['parts']): Placed[] => parts.map(([type, rot, x, y]) => ({ type: MODULE_TYPES[type], rot: rot as Placed['rot'], x, y }));
function companyReport(state: State, corp: Corp, prices: Bag): CompanyReport {
  const goods = holdings(state, corp);
  // On a copy: looking at the numbers must not change the match.
  const tally = corp.tally && structuredClone(corp.tally);
  if (tally) takeStock(state, corp, tally);
  const built = bag();
  const fleet: FleetShip[] = [];
  for (const hull of hullsOf(state, corp.seat)) {
    for (const ghost of hull.ghosts) pour(built, ghost.made);
    if (!hull.parts.length) continue;
    for (const part of hull.parts) pour(built, part.made);
    const whole = hull.parts.reduce((sum, p) => sum + defOf(p).integrity, 0);
    fleet.push({
      name: hull.name,
      parts: placed(compact(hull.parts)),
      health: Math.round((hull.parts.reduce((sum, p) => sum + p.hp, 0) / whole) * 100),
      project: hull.parts.filter((p) => isProject(p.type)).length,
    });
  }
  const worth = (b: Bag) => b.reduce((sum, n, g) => sum + n * prices[g], 0);
  const { cash } = state.accounts[corp.seat];
  return {
    worth: { cash, goods: worth(goods), ships: worth(built) },
    goods: toStock(goods),
    fleet,
    relief: corp.reliefs,
    tally: tally
      ? {
          gathered: toStock(tally.gathered),
          made: toStock(tally.made),
          returned: toStock(tally.returned),
          bought: toStock(tally.bought),
          paid: toStock(tally.paid),
          sold: toStock(tally.sold),
          earned: toStock(tally.earned),
          peers: { ...tally.peers },
          resold: toStock(tally.resold),
          basis: toStock(tally.basis),
          proceeds: toStock(tally.proceeds),
          used: toStock(tally.used),
          open: toStock(goods.map((_, g) => inLots(openLots(tally, g)))),
          openCost: toStock(goods.map((_, g) => openLots(tally, g).reduce((sum, [n, cost]) => sum + n * cost!, 0))),
          dealt: tally.dealt,
          taken: tally.taken,
          destroyed: tally.destroyed,
          lost: tally.lost,
          ships: tally.ships.map(({ parts, ...ship }) => ({ ...ship, parts: placed(parts) })),
        }
      : null,
  };
}
function neutralReport(state: State, prices: Bag): MatchReport['neutral'] {
  const list = state.accounts.flatMap(({ kind, name, cash, deals }, owner) => {
    if (!name || !deals || kind === 'corp' || kind === 'institution') return [];
    const goods = ownedBy(state, owner).reduce((sum, n, g) => sum + (n - deals.goods[g]) * prices[g], 0);
    return [{ name, kind, cash: cash - deals.cash, goods, bought: toStock(deals.bought), sold: toStock(deals.sold) }];
  });
  return list.length ? list : undefined;
}
const reports = new WeakMap<object, MatchReport>();
/** Everybody's numbers. Only when the match is over: until then what others own and do is their secret. */
export function reportOf(state: State): MatchReport | undefined {
  if (!state.result) return;
  let report = reports.get(state.result);
  if (!report) {
    const prices = marks(state);
    const neutral = neutralReport(state, prices);
    report = {
      prices: toStock(prices),
      ...(state.startingMap && { startingMap: state.startingMap }),
      ...(neutral && { neutral }),
      ...(state.colony && { colony: colonyReport(state, state.colony) }),
      companies: Object.fromEntries(state.corps.filter((c) => (!state.practice || c.human) && !c.raider).map((c) => [c.seat, companyReport(state, c, prices)])),
    };
    reports.set(state.result, report);
  }
  return report;
}
