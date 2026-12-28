import { GOOD_INFO, quote, type Good, type OrderView, type View } from '../../../shared';

/**
 * Orders that stay in the book. Between what traders pay for something and what they ask for it there is a gap. Whoever can wait names a price in
 * that gap, and the next one who buys or sells at once gets that instead. So companies come to trade with each other, without anybody arranging it.
 *
 * All of this goes by what everybody sees: the book, the last trades and its own orders. Every order is for goods that it has and does not need, or for
 * parts that it lacks and can pay for, and the exchange holds those for as long as the order stands. It is an experiment, and only on with `rests`.
 */

/** Seconds that it lets an order stand before it thinks again, and the least, so that it does not keep taking orders back. */
export const STANDS = 90;
const AT_LEAST = 25;
/** So many seconds before the end of the match nothing waits any more. */
export const CLOSES = 200;
/** Seconds of the past that say how fast others trade, at least and at most. */
const PAST = [90, 300] as const;
/** Units a second that it reckons with before it has seen anybody trade, as if it had watched that for so many seconds. */
const GUESS = 1 / 60;
const GUESSED = 60;
/** What goes unsold brings a little less later. */
const LATER = 0.95;
/** What a minute of waiting costs, as a share of the money that waits. */
const WAITS = 0.01;
/** Cents that waiting has to bring beyond trading at once. It can only give so many orders in a minute. */
const WORTH = 600;
/**
 * Of the units that others lately took at such a price, this share comes to an order of its own. Of 6942 units that three matches of rivals left in the book, 39 % found
 * somebody, and at full count it had reckoned with two thirds.
 */
const TAKEN = 0.6;
/** Prices that it compares within the gap. */
const TRIES = 5;

type Side = 'buy' | 'sell';
const STEPS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];
/** The steps in which people write down prices of that good. */
export const stepOf = (good: Good) => STEPS.filter((s) => s <= GOOD_INFO[good].reference / 20).at(-1) ?? 5;

/** Its own orders that stand in the book. */
export const standing = ({ me }: Pick<View, 'me'>): [id: number, order: OrderView][] =>
  Object.entries(me.orders).flatMap(([id, o]): [number, OrderView][] => (o.state === 'open' && o.limit !== null && o.qty > o.filled ? [[Number(id), o]] : []));

/** Units that it has on offer there. Whatever else it brings sells after those. */
export function offered(view: Pick<View, 'me'>): Partial<Record<Good, number>> {
  const all: Partial<Record<Good, number>> = {};
  for (const [, { good, side, qty, filled }] of standing(view)) if (side === 'sell') all[good] = (all[good] ?? 0) + qty - filled;
  return all;
}

/** The book without its own orders. Nobody is told whose orders are whose, but everybody knows their own. */
export function withoutOwn(view: View): View {
  const own = standing(view);
  if (!own.length) return view;
  const market = { ...view.market };
  for (const [, { good, side, limit, qty, filled, station }] of own) {
    const book = market[good];
    const key = side === 'buy' ? 'bids' : 'asks';
    let left = qty - filled;
    const levels = book[key].flatMap((level) => {
      if (level[0] !== limit || !left || (side === 'sell' && level[2] !== station)) return [level];
      const n = Math.min(left, level[1]);
      left -= n;
      return level[1] > n ? [Object.assign([...level], { 1: level[1] - n }) as typeof level] : [];
    });
    market[good] = { ...book, [key]: levels };
  }
  return { ...view, market };
}

/** Units a second that others buy (or sell) at once at that price or a worse one for them, going by the last public trades. */
export function flow({ market, me, tick }: Pick<View, 'market' | 'me' | 'tick'>, good: Good, side: Side, price: number): number {
  const { trades } = market[good];
  const own = Object.values(me.fills).filter((f) => f.good === good);
  const since = Math.max(tick - PAST[1] * 10, trades.length >= 20 ? trades[0][0] : 0);
  let units = 0;
  for (const [at, paid, n, taker] of trades) {
    if (at < since || taker !== side || (side === 'buy' ? paid < price : paid > price)) continue;
    const i = own.findIndex((f) => f.tick === at && f.price === paid && f.qty === n);
    if (i >= 0) own.splice(i, 1);
    else units += n;
  }
  const seconds = Math.max(PAST[0], (tick - since) / 10);
  return (units + GUESS * GUESSED) / (seconds + GUESSED);
}

export interface Split {
  /** Units to trade at once, and units to leave in the book at that price. */
  now: number;
  rest: number;
  limit: number;
  /** Cents that this should bring beyond trading all of it at once. */
  better: number;
}
interface Wait {
  station: number;
  /** Seconds that it can wait. */
  seconds: number;
  /** Cents that a second costs in which rooms that it has decided on have to wait for the money, or for the parts. */
  each: number;
  /** What a unit usually costs, for somebody who goes by that when there is no price in the book. */
  usual?: number;
  /** What it reckons to get for units that nobody has bought in that time, after so many others. Without it, the bids of now count as if they stayed. */
  later?: (before: number, n: number) => number;
  /** Units that it would sell at once if it could leave no order. */
  atOnce?: number;
}
/** Prices within the gap, from the one that is best for it down to the one that is taken first. */
function between(from: number, to: number, step: number): number[] {
  const list: number[] = [];
  const n = Math.floor(Math.abs(to - from) / step);
  for (let i = 0; i < TRIES; i++) {
    const at = from + Math.sign(to - from) * Math.round((n * i) / Math.max(1, TRIES - 1)) * step;
    if (!list.includes(at)) list.push(at);
  }
  return list;
}
/** The highest price at which somebody has bought one lately, or nothing. */
const dearestTrade = ({ market, tick }: Pick<View, 'market' | 'tick'>, good: Good) => market[good].trades.reduce((most, [at, price, , taker]) => (taker === 'buy' && at >= tick - PAST[1] * 10 ? Math.max(most, price) : most), 0);
/** Units in the book that go before a new order at that price. */
const ahead = (levels: readonly (readonly [number, number, ...unknown[]])[], price: number, side: Side) => levels.reduce((n, [p, qty]) => n + ((side === 'sell' ? p <= price : p >= price) ? qty : 0), 0);

/**
 * How much of what it wants to sell goes to those who buy at once, and how much waits for somebody who pays more. The dearest offers are taken in
 * any case. What waits replaces the worst of them, as far as it is likely that somebody comes in time.
 */
export function selling(view: View, good: Good, n: number, least: number, { station, seconds, each, later, atOnce = n }: Wait): Split {
  const { bids, asks } = view.market[good];
  const all = quote(view.market[good], 'sell', station, atOnce, { limit: least });
  const holds = all.cash + (later?.(all.filled, n - all.filled) ?? 0);
  const none: Split = { now: all.filled, rest: 0, limit: 0, better: 0 };
  if (seconds < AT_LEAST) return none;
  const step = stepOf(good);
  const bid = bids[0]?.[0] ?? least;
  // With nobody else who offers any it asks what was paid last, and not less than usual.
  const top = asks.length ? asks[0][0] - step : later ? dearestTrade(view, good) : Math.max(view.market[good].last?.price ?? 0, GOOD_INFO[good].reference, bid + step);
  const low = Math.max(bid + step, least);
  if (top < low) return none;
  const cost = WAITS * (seconds / 120);
  let best = none;
  for (const limit of between(top, low, step)) {
    const comes = Math.max(0, flow(view, good, 'buy', limit) * (later ? TAKEN : 1) * seconds - ahead(asks, limit, 'sell'));
    if (comes < 1) continue;
    for (const share of [1, 0.5, 0.25]) {
      const rest = Math.min(Math.ceil(n * share), Math.ceil(comes * 1.5));
      const now = quote(view.market[good], 'sell', station, Math.min(atOnce, n - rest), { limit: least });
      const sold = Math.min(rest, comes);
      // Whatever nobody takes goes to those who are left in the book, later and for a little less.
      const late = later ? later(now.filled, n - now.filled - sold) : Math.max(0, quote(view.market[good], 'sell', station, now.filled + rest - sold, { limit: least }).cash - now.cash) * LATER * (1 - cost);
      const cash = now.cash + sold * limit * (1 - cost) + late;
      const better = Math.round(cash - holds - each * seconds * 0.5);
      if (better > best.better) best = { now: now.filled, rest, limit, better };
    }
  }
  return best.better >= WORTH ? best : none;
}

/**
 * The same for what it lacks. `most` is the highest price at which it is still of use to it.
 * What nobody offers at all it can only get by waiting, and then it bids as much as it takes for somebody to come, but no more than `most`.
 */
export function buying(view: View, good: Good, n: number, most: number, cash: number, { station, seconds, each, usual }: Wait): Split {
  const { bids, asks } = view.market[good];
  const all = quote(view.market[good], 'buy', station, n, { limit: most, maxSpend: Math.max(0, cash) });
  const none: Split = { now: all.filled, rest: 0, limit: 0, better: 0 };
  if (seconds < AT_LEAST) return none;
  const step = stepOf(good);
  const down = (price: number) => Math.floor(price / step) * step;
  const low = Math.max(step, bids.length ? bids[0][0] + step : down((usual ?? GOOD_INFO[good].reference) * 0.9));
  const top = down(Math.min(most, asks.length ? asks[0][0] - step : Infinity));
  if (top < low) return none;
  const missing = n - all.filled;
  let best = none;
  for (const limit of between(low, top, step)) {
    const comes = Math.max(0, flow(view, good, 'sell', limit) * (usual ? TAKEN : 1) * seconds - ahead(bids, limit, 'buy'));
    if (comes < 1) continue;
    for (const share of [1, 0.5, 0.25]) {
      const rest = Math.min(Math.ceil(n * share), Math.ceil(comes * 1.5), Math.floor(cash / limit));
      if (rest < 1) continue;
      const now = quote(view.market[good], 'buy', station, Math.min(all.filled, n - rest), { limit: most, maxSpend: Math.max(0, cash - rest * limit) });
      const got = Math.min(rest, comes);
      // Of what waits, some replaces what it could have had at once. The rest is more than it could have had, and worth what it would pay for it.
      const instead = Math.max(0, Math.min(rest, all.filled - now.filled));
      const more = Math.min(got, Math.max(0, rest - instead), missing);
      const saves = all.cash - now.cash - Math.min(got, instead) * limit - Math.max(0, instead - got) * Math.max(all.worst ?? limit, usual ?? 0) * (2 - LATER);
      const better = Math.round(saves + more * Math.max(0, most - limit) - (instead ? each * seconds * 0.5 : 0));
      if (better > best.better) best = { now: now.filled, rest, limit, better };
    }
  }
  return best.better >= WORTH ? best : none;
}

/**
 * Orders of its own that no longer make sense: they have waited long enough, somebody else offers more, it could trade at once for nearly the same,
 * or it does not have or need the goods any more. They stay for a while in any case, unless the goods are needed.
 */
export function stale(view: View, left: number, unwanted: (order: OrderView) => boolean): number[] {
  return standing(view).flatMap(([id, order]) => {
    const { good, side, limit, placed } = order;
    const age = (view.tick - placed) / 10;
    if (left < CLOSES || unwanted(order)) return [id];
    if (age < AT_LEAST) return [];
    const { bids, asks } = view.market[good];
    const [bid, ask] = [bids[0]?.[0] ?? 0, asks[0]?.[0] ?? Infinity];
    const beaten = side === 'sell' ? ask < limit! : bid > limit!;
    const near = side === 'sell' ? bid >= limit! * 0.97 : ask <= limit! * 1.03;
    return age >= STANDS || beaten || near ? [id] : [];
  });
}
