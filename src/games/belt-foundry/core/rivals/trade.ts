import { FREIGHT, GOODS, GOOD_INFO, RECIPES, TICK_RATE, addStock, comingTo, distance, expand, flightTime, freeAt, quote, units, usedDepot, type Command, type Good, type MadeGood, type Stock } from '../../shared';
import { left } from './purse';
import type { Survey } from './survey';

/** Pays up to this many times the usual value for ore it knows no other way to get, and for everything else. */
const PAY = { rare: 3.5, other: 1.4 };
/** Sells for no less than this share of the usual value what it will never need, and what it has no use for yet. */
const TAKE = { spare: 0.6, early: 1.1 };
/** At this share of it, it sells whatever it can do without for now: the money buys more than that again. */
const DEAR = 1.35;
/** Ticks before it thinks about another visit, and the longest it stays. */
const AGAIN = 3000;
const STAY = 1500;
/** Units its bots carry over in a second, for guessing how long a visit takes. */
const CARRY = 2.5;
/** What money is worth next to ore it can have right away. */
const LATER = 0.5;
/** Different goods that it buys on one visit, and the fewest units that are worth an order. */
const KINDS = 6;
const FEWEST = 4;

/** Everything a list of parts takes, and what of it is not there: the parts, what goes into them, and so on down to the ore. */
function lacks(bill: Stock, stock: Stock): { all: Stock; goods: Stock; raw: Stock } {
  const { raw, batches } = expand(bill, stock);
  /** With what is there. */
  const all = { ...bill };
  for (const [good, n] of Object.entries(batches) as [MadeGood, number][]) addStock(all, RECIPES[good].inputs, n);
  const goods: Stock = {};
  for (const g of GOODS) goods[g] = Math.max(0, (all[g] ?? 0) - (stock[g] ?? 0));
  return { all, goods, raw };
}
const ores = new Map<Good, Stock>();
/** Ore that goes into one unit. */
function oresOf(good: Good): Stock {
  let sum = ores.get(good);
  if (!sum) {
    sum = addStock({}, expand({ [good]: 12 }).raw, 1 / 12);
    ores.set(good, sum);
  }
  return sum;
}

interface Buy {
  good: Good;
  n: number;
  cash: number;
  apart: number;
  /** Ore it does not have to dig for, in the same measure as a rock. */
  worth: number;
}
/** What it would buy at a station with this much money, the most ore saved for a credit first. Finished goods save the ore that is in them. */
function shopping({ view, mind, stock, now, first, scarce, slots }: Survey, station: number, cash: number): Buy[] {
  const { me, market } = view;
  const have = addStock(addStock({ ...stock }, me.depot.stations[station].stock), comingTo(view, station));
  // What lies there to be sold is as good as gone.
  addStock(have, mind.offers ?? {}, -1);
  let room = Math.min(me.depot.capacity / 2, Math.max(0, slots - 2) * 20);
  const list: Buy[] = [];
  while (list.length < KINDS && room >= 1) {
    const { goods, raw } = lacks(now, have);
    const soon = expand(first, have).raw;
    let best: Buy | null = null;
    for (const good of GOODS) {
      const n = Math.min(room, goods[good]!);
      if (n < 1 || !market[good].asks.length || list.some((l) => l.good === good)) continue;
      const rare = scarce.includes(good);
      const limit = GOOD_INFO[good].reference * (rare ? PAY.rare : PAY.other);
      const { filled, cash: price, apart } = quote(market[good], 'buy', station, n, { limit, maxSpend: cash });
      if (!filled) continue;
      let worth = 0;
      for (const [ore, k] of Object.entries(oresOf(good)) as [Good, number][])
        worth += Math.min(k * filled, raw[ore] ?? 0) * (scarce.includes(ore) ? 8 : 1) + 3 * Math.min(k * filled, soon[ore] ?? 0);
      // A few units of something that it can as well make itself are not worth an order.
      if (!worth || (filled < FEWEST && filled < n)) continue;
      if (!best || worth * best.cash > best.worth * price) best = { good, n: filled, cash: price, apart, worth };
    }
    if (!best) break;
    list.push(best);
    cash -= best.cash;
    room -= best.n;
    addStock(have, { [best.good]: best.n });
  }
  return list;
}

const least = (good: Good, share: number) => Math.ceil(GOOD_INFO[good].reference * share);
const costOf = (list: readonly Buy[]) => list.reduce((sum, { cash }) => sum + cash, 0);
interface Sale {
  /** What it will never need. */
  spare: Stock;
  /** What it only needs later, as much of it as pays for what it lacks now. */
  early: Stock;
  cash: number;
}
/** What it has aboard, has no use for now, and somebody at a station pays a fair price for. */
function surplus(s: Survey, station: number, room = Infinity): Sale {
  const { view, ship, spare, stock, now } = s;
  const sale: Sale = { spare: {}, early: {}, cash: 0 };
  const sell = (good: Good, most: number, share: number, into: Stock) => {
    const aboard = (ship.cargo.stock[good] ?? 0) - (ship.cargo.held[good] ?? 0) - (sale.spare[good] ?? 0);
    const q = quote(view.market[good], 'sell', station, Math.min(aboard, most, room), { limit: least(good, share) });
    if (q.filled < 5) return;
    into[good] = q.filled;
    sale.cash += q.cash;
    room -= q.filled;
  };
  for (const good of GOODS) if (spare[good]) sell(good, spare[good]!, TAKE.spare, sale.spare);
  const need = lacks(now, stock).all;
  // The best price first, next to what it usually is.
  const price = (g: Good) => (view.market[g].bids[0]?.[0] ?? 0) / GOOD_INFO[g].reference;
  const idle = (g: Good) => stock[g] - (need[g] ?? 0) - (sale.spare[g] ?? 0);
  const early = GOODS.filter((g) => price(g) >= TAKE.early && idle(g) >= 5).sort((a, b) => price(b) - price(a));
  if (!early.length) return sale;
  /** What it would like to buy and cannot pay for. */
  let short = costOf(shopping(s, station, Infinity)) - view.me.cash + view.me.cashHeld - sale.cash;
  for (const good of early) {
    const before = sale.cash;
    const most = idle(good);
    if (price(good) >= DEAR) sell(good, most, DEAR, sale.early);
    else if (short > 0) sell(good, Math.min(most, Math.ceil(short / view.market[good].bids[0][0])), TAKE.early, sale.early);
    short -= sale.cash - before;
  }
  return sale;
}

/** The station that is best to visit, and what that is worth a second, in the same measure as a rock. */
export function bestStation(s: Survey): { station: number; worth: number } {
  let best = { station: 0, worth: 0 };
  if (s.mind.shut > s.view.tick) return best;
  s.view.map.stations.forEach((_, station) => {
    const worth = stationWorth(s, station);
    if (worth > best.worth) best = { station, worth };
  });
  return best;
}
function stationWorth(s: Survey, station: number): number {
  const { view, ship, whole } = s;
  const { x, y } = view.map.stations[station];
  const { spare, early, cash } = surplus(s, station);
  const money = view.me.cash - view.me.cashHeld;
  const list = shopping(s, station, money + cash);
  let value = list.reduce((sum, { worth }) => sum + worth, 0);
  // Money that is left over is only good for the ore it buys later.
  value += Math.min(Math.min(cash, money + cash - costOf(list)) / GOOD_INFO.iron.reference / PAY.other, units(whole)) * LATER;
  const amount = list.reduce((sum, { n }) => sum + n, 0) + units(spare) + units(early);
  const trip = flightTime(ship.handling, Math.max(0, distance(ship.x, ship.y, x, y) - 40_000)) ?? 1e4;
  // It orders when it is there, and then waits for the freighter.
  const wait = list.some((l) => l.apart) ? (FREIGHT.load + FREIGHT.trip) / TICK_RATE : 0;
  return value / (trip + 25 + wait + amount / CARRY);
}

/** Alongside a station: sells what it will never need, buys ore and has its bots carry everything over. */
export function trade(s: Survey, station: number): Command[] {
  const { view, mind, id, use } = s;
  const { me } = view;
  const leave = () => {
    mind.errand = { kind: 'idle', target: 0, since: view.tick };
    mind.shut = view.tick + AGAIN;
    delete mind.offers;
    return [];
  };
  if (view.tick - mind.errand.since > STAY) return leave();
  const list: Command[] = [];
  // Every order costs one of those it has left. What does not fit in is ordered at the next look, and until then it stays.
  let waiting = false;
  const most = left(mind);
  const order = (command: Command) => {
    if (list.length < most) return !!list.push(command);
    waiting = true;
    return false;
  };
  const moves = Object.entries(me.transfers).filter(([, t]) => t.station === station);
  const moving = moves.filter(([, t]) => t.state === 'moving');
  for (const [transfer, t] of moves) if (t.state !== 'moving') order({ type: 'cancelTransfer', transfer: Number(transfer) });
  const here = freeAt(view, station);
  const free = (g: Good, sold = 0) => (here[g] = (here[g] ?? 0) - sold);

  // Once a visit its bots bring over what somebody else may want. It sells that as it arrives.
  if (!mind.offered) {
    const { spare, early } = surplus(s, station, me.depot.capacity - usedDepot(me.depot));
    const goods = addStock({ ...spare }, early);
    if (!units(goods) || order({ type: 'transfer', from: id, to: 'depot', goods })) Object.assign(mind, { offered: true, offers: early });
  }
  for (const good of GOODS) {
    // What it has no use for, and what it brought to sell.
    const early = Math.min(free(good), mind.offers?.[good] ?? 0);
    const n = use[good] ? early : free(good);
    if (n <= 0) continue;
    const { filled } = quote(view.market[good], 'sell', station, n, { limit: least(good, early ? TAKE.early : TAKE.spare) });
    // Nobody pays enough for it any more. It goes back aboard.
    if (!filled && early && !moving.some(([, t]) => t.from !== 'depot')) delete mind.offers![good];
    if (!filled || !order({ type: 'placeOrder', kind: 'market', side: 'sell', good, station, qty: filled, limit: null, stop: null, maxSpend: null })) continue;
    if (early) mind.offers![good]! -= filled;
    free(good, filled);
  }
  for (const { good, n, cash } of shopping(s, station, me.cash - me.cashHeld))
    order({ type: 'placeOrder', kind: 'market', side: 'buy', good, station, qty: n, limit: null, stop: null, maxSpend: cash });
  // One load after the other comes back.
  if (!moving.some(([, t]) => t.from === 'depot')) {
    const goods: Stock = {};
    for (const good of GOODS) {
      const n = Math.min(free(good) - (mind.offers?.[good] ?? 0), use[good] ?? 0);
      if (n > 0) goods[good] = n;
    }
    if (units(goods)) order({ type: 'transfer', from: 'depot', to: id, goods });
  }
  return list.length || moving.length || waiting || units(comingTo(view, station)) ? list : leave();
}
