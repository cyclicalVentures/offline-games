import { FREIGHT, GOODS, GOOD_INFO, RAW, comingTo, distance, flightTime, freeAt, quote, units, usedDepot, TICK_RATE, type Command, type Good, type Stock } from '../../shared';
import { left } from './purse';
import type { Survey } from './survey';

/** Pays up to this many times the usual value for ore it knows no other way to get, and for all other ore. */
const PAY = { rare: 3.5, other: 1.4 };
/** Sells for no less than this share of the usual value. */
const TAKE = 0.6;
/** Ticks before it thinks about another visit, and the longest it stays. */
const AGAIN = 3000;
const STAY = 1500;
/** Units its bots carry over in a second, for guessing how long a visit takes. */
const CARRY = 2.5;
/** What money is worth next to ore it can have right away. */
const LATER = 0.5;

/** What it would buy at a station right now, most urgent first. */
function shopping({ view, wants, soon, scarce, slots }: Survey, station: number): { good: Good; n: number; cash: number; apart: number }[] {
  const { me, market } = view;
  const coming = comingTo(view, station);
  let cash = me.cash - me.cashHeld;
  let room = Math.min(me.depot.capacity / 2, Math.max(0, slots - 2) * 20);
  const urgent = (g: Good) => (scarce.includes(g) ? 2 : 0) + (soon[g] ? 1 : 0);
  return [...RAW]
    .sort((a, b) => urgent(b) - urgent(a))
    .flatMap((good) => {
      const n = Math.min(room, (wants[good] ?? 0) - (me.depot.stations[station].stock[good] ?? 0) - (coming[good] ?? 0));
      if (n <= 0) return [];
      const limit = GOOD_INFO[good].reference * (scarce.includes(good) ? PAY.rare : PAY.other);
      const q = quote(market[good], 'buy', station, n, { limit, maxSpend: cash });
      if (!q.filled) return [];
      cash -= q.cash;
      room -= q.filled;
      return [{ good, n: q.filled, cash: q.cash, apart: q.apart }];
    });
}

/** What it has aboard, will never need, and somebody at a station pays a fair price for. */
function surplus({ view, ship, spare }: Survey, station: number, room = Infinity): { goods: Stock; cash: number } {
  const goods: Stock = {};
  let cash = 0;
  for (const good of GOODS) {
    const aboard = (ship.cargo.stock[good] ?? 0) - (ship.cargo.held[good] ?? 0);
    const q = quote(view.market[good], 'sell', station, Math.min(aboard, spare[good] ?? 0, room), { limit: least(good) });
    if (q.filled < 5) continue;
    goods[good] = q.filled;
    cash += q.cash;
    room -= q.filled;
  }
  return { goods, cash };
}
const least = (good: Good) => Math.ceil(GOOD_INFO[good].reference * TAKE);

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
  const { view, ship, soon, whole, scarce } = s;
  const { x, y } = view.map.stations[station];
  const list = shopping(s, station);
  let value = list.reduce((sum, { good, n }) => sum + n * (scarce.includes(good) ? 8 : 1) + 3 * Math.min(n, soon[good] ?? 0), 0);
  let amount = list.reduce((sum, { n }) => sum + n, 0);
  // Money is only good for the ore it buys, now or later.
  const { goods, cash } = surplus(s, station);
  value += Math.min(cash / GOOD_INFO.iron.reference / PAY.other, units(whole)) * LATER;
  amount += units(goods);
  const trip = flightTime(ship.handling, Math.max(0, distance(ship.x, ship.y, x, y) - 40_000)) ?? 1e4;
  // It orders when it is there, and then waits for the freighter.
  const wait = list.some((l) => l.apart) ? (FREIGHT.load + FREIGHT.trip) / TICK_RATE : 0;
  return value / (trip + 25 + wait + amount / CARRY);
}

/** Alongside a station: sells what it will never need, buys ore and has its bots carry everything over. */
export function trade(s: Survey, station: number): Command[] {
  const { view, mind, id, whole } = s;
  const { me } = view;
  const leave = () => {
    mind.errand = { kind: 'idle', target: 0, since: view.tick };
    mind.shut = view.tick + AGAIN;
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
  const free = (g: Good) => here[g] ?? 0;

  // Once a visit its bots bring over what somebody else may want. It sells that as it arrives.
  if (!mind.offered) {
    const { goods } = surplus(s, station, me.depot.capacity - usedDepot(me.depot));
    if (!units(goods) || order({ type: 'transfer', from: id, to: 'depot', goods })) mind.offered = true;
  }
  for (const good of GOODS) {
    // Only what came from the ship to be sold is there without being wanted.
    const n = whole[good] ? 0 : free(good);
    if (n <= 0) continue;
    const { filled } = quote(view.market[good], 'sell', station, n, { limit: least(good) });
    if (filled) order({ type: 'placeOrder', kind: 'market', side: 'sell', good, station, qty: filled, limit: null, stop: null, maxSpend: null });
  }
  for (const { good, n, cash } of shopping(s, station))
    order({ type: 'placeOrder', kind: 'market', side: 'buy', good, station, qty: n, limit: null, stop: null, maxSpend: cash });
  // One load after the other comes back.
  if (!moving.some(([, t]) => t.from === 'depot')) {
    const goods: Stock = {};
    for (const good of GOODS) if (whole[good] && free(good) > 0) goods[good] = Math.min(free(good), whole[good]!);
    if (units(goods)) order({ type: 'transfer', from: 'depot', to: id, goods });
  }
  return list.length || moving.length || waiting || units(comingTo(view, station)) ? list : leave();
}
