import { GOODS, GOOD_INFO, RAW, distance, flightTime, quote, type Command, type Good, type Stock } from '../../shared';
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

/** What a visit to the depot is worth a second, in the same measure as a rock. */
export function depotWorth(s: Survey): number {
  const { view, mind, ship, soon, scarce } = s;
  if (mind.shut > view.tick) return 0;
  const { depot } = view.map;
  const list = shopping(s);
  const value = list.reduce((sum, { good, n }) => sum + n * (scarce.includes(good) ? 8 : 1) + 3 * Math.min(n, soon[good] ?? 0), 0);
  const amount = list.reduce((sum, { n }) => sum + n, 0);
  const trip = flightTime(ship.handling, Math.max(0, distance(ship.x, ship.y, depot.x, depot.y) - 40_000)) ?? 1e4;
  return value / (trip + 25 + amount / CARRY);
}

/** Alongside the depot: sells what it will never need, buys ore and has its bots carry everything over. */
export function trade(s: Survey): Command[] {
  const { view, mind, id, ship, whole, spare } = s;
  const { me } = view;
  const leave = () => {
    mind.errand = { kind: 'idle', target: 0, since: view.tick };
    mind.shut = view.tick + AGAIN;
    return [];
  };
  if (view.tick - mind.errand.since > STAY) return leave();
  // One thing after the other: first everything that is on its way arrives.
  const moves = Object.entries(me.transfers);
  if (moves.some(([, t]) => t.state === 'moving')) return [];
  if (moves.length) return moves.map(([transfer]) => ({ type: 'cancelTransfer', transfer: Number(transfer) }));
  const free = (g: Good) => (me.depot.stock[g] ?? 0) - (me.depot.held[g] ?? 0);

  for (const good of GOODS) {
    // Only what came from the ship to be sold is there without being wanted.
    const n = whole[good] ? 0 : free(good);
    if (n <= 0) continue;
    const limit = Math.ceil(GOOD_INFO[good].reference * TAKE);
    const { filled } = quote(view.market[good], 'sell', n, { limit });
    if (filled) return [{ type: 'placeOrder', kind: 'market', side: 'sell', good, qty: filled, limit: null, stop: null, maxSpend: null }];
  }
  const goods: Stock = {};
  for (const good of GOODS) if (whole[good] && free(good) > 0) goods[good] = Math.min(free(good), whole[good]!);
  const buys = shopping(s);
  if (buys.length)
    return buys.map(({ good, n, cash }) => ({
      type: 'placeOrder',
      kind: 'market',
      side: 'buy',
      good,
      qty: n,
      limit: null,
      stop: null,
      maxSpend: cash,
    }));
  if (Object.keys(goods).length) return [{ type: 'transfer', from: 'depot', to: id, goods }];
  // Once a visit it brings over what somebody else may want.
  if (!mind.offered) {
    mind.offered = true;
    const extra: Stock = {};
    let room = me.depot.capacity - me.depot.incoming - GOODS.reduce((n, g) => n + (me.depot.stock[g] ?? 0), 0);
    for (const good of GOODS) {
      const aboard = (ship.cargo.stock[good] ?? 0) - (ship.cargo.held[good] ?? 0);
      const { filled } = quote(view.market[good], 'sell', Math.min(aboard, spare[good] ?? 0, room), {
        limit: Math.ceil(GOOD_INFO[good].reference * TAKE),
      });
      if (filled < 5) continue;
      extra[good] = filled;
      room -= filled;
    }
    if (Object.keys(extra).length) return [{ type: 'transfer', from: id, to: 'depot', goods: extra }];
  }
  return leave();
}
