import { GOODS, GOOD_INFO, RAW, flightTime, quote, units, type Command, type Good, type Stock } from '../../shared';
import { left } from './purse';
import { far, station, type Survey } from './survey';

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

/** What it would buy at the depot right now, most urgent first. */
function shopping({ view, wants, soon, scarce, slots }: Survey): { good: Good; n: number; cash: number }[] {
  const { me, market } = view;
  let cash = me.cash - me.cashHeld;
  let room = Math.min(me.depot.capacity / 2, Math.max(0, slots - 2) * 20);
  const urgent = (g: Good) => (scarce.includes(g) ? 2 : 0) + (soon[g] ? 1 : 0);
  return [...RAW]
    .sort((a, b) => urgent(b) - urgent(a))
    .flatMap((good) => {
      const n = Math.min(room, (wants[good] ?? 0) - (me.depot.stock[good] ?? 0));
      if (n <= 0) return [];
      const limit = GOOD_INFO[good].reference * (scarce.includes(good) ? PAY.rare : PAY.other);
      const q = quote(market[good], 'buy', n, { limit, maxSpend: cash });
      if (!q.filled) return [];
      cash -= q.cash;
      room -= q.filled;
      return [{ good, n: q.filled, cash: q.cash }];
    });
}

/** What it has aboard, will never need, and somebody at the depot pays a fair price for. */
function surplus({ view, ship, spare }: Survey, room = Infinity): { goods: Stock; cash: number } {
  const goods: Stock = {};
  let cash = 0;
  for (const good of GOODS) {
    const aboard = (ship.cargo.stock[good] ?? 0) - (ship.cargo.held[good] ?? 0);
    const q = quote(view.market[good], 'sell', Math.min(aboard, spare[good] ?? 0, room), { limit: least(good) });
    if (q.filled < 5) continue;
    goods[good] = q.filled;
    cash += q.cash;
    room -= q.filled;
  }
  return { goods, cash };
}
const least = (good: Good) => Math.ceil(GOOD_INFO[good].reference * TAKE);

/** What a visit to the depot is worth a second, in the same measure as a rock. */
export function depotWorth(s: Survey): number {
  const { view, mind, ship, soon, whole, scarce } = s;
  if (mind.shut > view.tick) return 0;
  const depot = station(view, ship);
  const list = shopping(s);
  let value = list.reduce((sum, { good, n }) => sum + n * (scarce.includes(good) ? 8 : 1) + 3 * Math.min(n, soon[good] ?? 0), 0);
  let amount = list.reduce((sum, { n }) => sum + n, 0);
  // Money is only good for the ore it buys, now or later.
  const { goods, cash } = surplus(s);
  value += Math.min(cash / GOOD_INFO.iron.reference / PAY.other, units(whole)) * LATER;
  amount += units(goods);
  const trip = flightTime(ship.handling, Math.max(0, far(ship, depot) - 40_000)) ?? 1e4;
  return value / (trip + 25 + amount / CARRY);
}

/** Alongside the depot: sells what it will never need, buys ore and has its bots carry everything over. */
export function trade(s: Survey): Command[] {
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
  const moves = Object.entries(me.transfers).filter(([, t]) => t.from === 'depot' || t.to === 'depot');
  const moving = moves.filter(([, t]) => t.state === 'moving');
  for (const [transfer, t] of moves) if (t.state !== 'moving') order({ type: 'cancelTransfer', transfer: Number(transfer) });
  const free = (g: Good) => (me.depot.stock[g] ?? 0) - (me.depot.held[g] ?? 0);

  // Once a visit its bots bring over what somebody else may want. It sells that as it arrives.
  if (!mind.offered) {
    const room = me.depot.capacity - me.depot.incoming - units(me.depot.stock);
    const { goods } = surplus(s, room);
    if (!units(goods) || order({ type: 'transfer', from: id, to: 'depot', goods })) mind.offered = true;
  }
  for (const good of GOODS) {
    // Only what came from the ship to be sold is there without being wanted.
    const n = whole[good] ? 0 : free(good);
    if (n <= 0) continue;
    const { filled } = quote(view.market[good], 'sell', n, { limit: least(good) });
    if (filled) order({ type: 'placeOrder', kind: 'market', side: 'sell', good, qty: filled, limit: null, stop: null, maxSpend: null });
  }
  for (const { good, n, cash } of shopping(s))
    order({ type: 'placeOrder', kind: 'market', side: 'buy', good, qty: n, limit: null, stop: null, maxSpend: cash });
  // One load after the other comes back.
  if (!moving.some(([, t]) => t.from === 'depot')) {
    const goods: Stock = {};
    for (const good of GOODS) if (whole[good] && free(good) > 0) goods[good] = Math.min(free(good), whole[good]!);
    if (units(goods)) order({ type: 'transfer', from: 'depot', to: id, goods });
  }
  return list.length || moving.length || waiting ? list : leave();
}
