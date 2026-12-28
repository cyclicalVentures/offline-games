import { GOODS, GOOD_INFO, comingTo, freeAt, isShut, quote, usedDepot, type Command, type Good, type OrderView, type Stock, type View } from '../../../shared';
import { left as ordersLeft } from '../purse';
import { FULL, LEAST, WORTH, fetches } from './desk';
import type { ColonySurvey } from './survey';
import { limitOf, mealsFor, recipeOf } from './yard';

/**
 * Orders that stay in the book. They are a choice and never a duty: first a rival decides all that it would decide without them, by the same rules, and
 * trades at once whatever it can. Only then it looks at what is left over that nobody takes now, or at parts for its next room that nobody offers now, and asks
 * itself whether an order for that is worth more than doing nothing. Mostly it is not, and then nothing changes at all.
 *
 * All of this goes by what everybody sees: the book, the last trades and its own orders. The exchange holds the goods or the money for as long as the
 * order stands, so it takes the order back as soon as it has a better use for them. It is an experiment, and only on with `rests`.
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
/** What a minute of waiting costs, as a share of the money that waits. */
const WAITS = 0.01;
/** Cents that an order has to bring beyond doing nothing, for it can only give so many of them in a minute, and orders that it keeps for more important things. */
const LEAST_GAIN = 600;
const KEEPS = 2;
/** Of the units that others lately took at such a price, this share comes to an order of its own. That is what matches showed, 39 % where full count said two thirds. */
const TAKEN = 0.6;
/** What it would get a little later without an order, as a share of what goods usually bring, unless somebody has just paid more. */
const SOON = 0.8;
/** Prices that it compares within the gap. */
const TRIES = 5;

type Side = 'buy' | 'sell';
const STEPS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];
/** The steps in which people write down prices of that good. */
export const stepOf = (good: Good) => STEPS.filter((s) => s <= GOOD_INFO[good].reference / 20).at(-1) ?? 5;

/** Its own orders that stand in the book. */
export const standing = ({ me }: Pick<View, 'me'>): [id: number, order: OrderView][] =>
  Object.entries(me.orders).flatMap(([id, o]): [number, OrderView][] => (o.state === 'open' && o.limit !== null && o.qty > o.filled ? [[Number(id), o]] : []));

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

export interface Offer {
  qty: number;
  limit: number;
  /** Cents that this should bring beyond doing nothing, with the chance that nobody comes. */
  better: number;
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
/** Units in the book that go before a new order at that price. */
const ahead = (levels: readonly (readonly [number, number, ...unknown[]])[], price: number, side: Side) => levels.reduce((n, [p, qty]) => n + ((side === 'sell' ? p <= price : p >= price) ? qty : 0), 0);

/** The best price for units that it has left over and that nobody takes now, or null when it does as well without an order. */
export function asking(view: View, good: Good, n: number, least: number, seconds: number): Offer | null {
  const { bids, asks, last } = view.market[good];
  const step = stepOf(good);
  const usual = GOOD_INFO[good].reference;
  const bid = bids[0]?.[0] ?? 0;
  const soon = Math.max(bid, last?.price ?? 0, usual * SOON);
  const top = asks.length ? asks[0][0] - step : Math.max(last?.price ?? 0, usual);
  const low = Math.max(bid + step, least, Math.ceil(soon / step) * step);
  let best: Offer | null = null;
  if (seconds < AT_LEAST || top < low) return best;
  for (const limit of between(top, low, step)) {
    const comes = Math.floor(Math.max(0, flow(view, good, 'buy', limit) * TAKEN * seconds - ahead(asks, limit, 'sell')));
    const qty = Math.min(n, comes);
    // Whatever nobody takes waits for that long, too.
    const better = Math.round(qty * (limit - soon) - n * soon * WAITS * (seconds / 120));
    if (qty > 0 && better >= Math.max(LEAST_GAIN, best?.better ?? 0)) best = { qty, limit, better };
  }
  return best;
}
/**
 * The best bid for parts that nobody offers now, or null when it does as well without. `most` is the highest price that it would pay at once, `each` what a
 * second costs in which its next room waits for them, and `cash` what it can spare.
 */
export function bidding(view: View, good: Good, n: number, most: number, cash: number, each: number, seconds: number): Offer | null {
  const { bids, last } = view.market[good];
  const step = stepOf(good);
  const down = (price: number) => Math.floor(price / step) * step;
  // It would have to pay about this as soon as somebody offers any.
  const usual = Math.min(most, Math.max(GOOD_INFO[good].reference, last?.price ?? 0));
  const low = Math.max(step, bids.length ? bids[0][0] + step : down(GOOD_INFO[good].reference * 0.9));
  let best: Offer | null = null;
  if (seconds < AT_LEAST || down(usual) < low) return best;
  for (const limit of between(low, down(usual), step)) {
    const comes = Math.floor(Math.max(0, flow(view, good, 'sell', limit) * TAKEN * seconds - ahead(bids, limit, 'buy')));
    const qty = Math.min(n, comes, Math.floor(cash / limit));
    // The room only comes sooner by what it gets of all that is missing.
    const better = Math.round(qty * (usual - limit) + (each * seconds * 0.5 * qty) / n - qty * limit * WAITS * (seconds / 120));
    if (qty > 0 && better >= Math.max(LEAST_GAIN, best?.better ?? 0)) best = { qty, limit, better };
  }
  return best;
}

/** What its next room still lacks. While it is away with people or goods it needs its money for them, and without an airlock nothing gets aboard. */
function missing({ view, mind: { colony }, ship, steps: [first] }: ColonySurvey): Partial<Record<Good, number>> {
  const away = ['board', 'load', 'land'].includes(colony.job?.act.do ?? '');
  if (!first || away || isShut(ship) || first.step.name === 'supplies' || first.step.name === 'repairs') return {};
  const lying = freeAt(view, colony.site),
    coming = comingTo(view, colony.site);
  return Object.fromEntries((Object.keys(first.bill) as Good[]).map((g) => [g, Math.ceil(first.bill[g]! - (ship.cargo.stock[g] ?? 0) + (ship.cargo.held[g] ?? 0) - (lying[g] ?? 0) - (coming[g] ?? 0))]));
}
const tiersOf = ({ ship }: ColonySurvey) => Object.values(ship.modules).flatMap((m) => (m.fab ? [m.fab.tier] : []));
const leastFor = (good: Good) => Math.max(1, Math.ceil(GOOD_INFO[good].reference * LEAST));

/** Orders that it takes back, because it can trade at once now, has another use for the goods or the money, or has waited long enough. */
export function release(s: ColonySurvey, left: number): Command[] {
  const { view, mind, lacks } = s;
  const own = standing(view);
  if (!own.length) return [];
  const needs = missing(s),
    fabs = tiersOf(s);
  const crowded = usedDepot(view.me.depot) / view.me.depot.capacity > FULL[0];
  return own.flatMap(([order, { good, side, limit, qty, filled, station, placed }]): Command[] => {
    const age = (view.tick - placed) / 10;
    const { bids, asks } = view.market[good];
    const n = side === 'buy' ? Math.min(qty - filled, needs[good] ?? 0) : qty - filled;
    const back =
      left < CLOSES ||
      age >= STANDS ||
      (side === 'buy'
        ? n <= 0 || quote(view.market[good], 'buy', station, n, { limit: limitOf(good, n, fabs) }).filled > 0 || (age >= AT_LEAST && (bids[0]?.[0] ?? 0) > limit!)
        : crowded || !!lacks[good] || fetches(mind.colony, station, good) || quote(view.market[good], 'sell', station, n, { limit: leastFor(good) }).cash >= WORTH || (age >= AT_LEAST && (asks[0]?.[0] ?? Infinity) < limit!));
    return back ? [{ type: 'cancelOrder', order }] : [];
  });
}

/** An order that is worth more than doing nothing, after everything else that it does at this look, or none. */
export function offers(s: ColonySurvey, left: number, given: readonly Command[]): Command[] {
  const { view, mind, ship, stock, keeps, lacks } = s;
  if (left <= CLOSES + STANDS || isShut(ship) || ordersLeft(mind) <= KEEPS) return [];
  const { site, saved, adds = 0 } = mind.colony;
  const now = given.flatMap((c) => (c.type === 'placeOrder' ? [c] : []));
  const busy = new Set([...now, ...standing(view).map(([, o]) => o)].map((o) => o.good));
  const list: { offer: Offer; good: Good; side: Side; station: number }[] = [];
  const add = (offer: Offer | null, good: Good, side: Side, station: number) => offer && list.push({ offer, good, side, station });
  const used = usedDepot(view.me.depot);
  if (used / view.me.depot.capacity <= FULL[0])
    view.map.stations.forEach((_, station) => {
      const here = freeAt(view, station);
      for (const good of GOODS) {
        const n = (here[good] ?? 0) - (saved[good] ?? 0) - (station === site ? Math.max(0, (keeps[good] ?? 0) - stock[good]) : 0);
        if (n <= 0 || busy.has(good) || lacks[good] || fetches(mind.colony, station, good)) continue;
        // Whatever somebody takes now is sold like that, at this look or at the next.
        if (quote(view.market[good], 'sell', station, n, { limit: leastFor(good) }).cash < WORTH) add(asking(view, good, n, leastFor(good), STANDS), good, 'sell', station);
      }
    });
  const needs = missing(s),
    fabs = tiersOf(s);
  // All that it still lacks for the rooms that it has decided on comes first, and what it is about to pay.
  const due = (skip: Good) => (Object.entries(lacks as Stock) as [Good, number][]).reduce((sum, [g, n]) => sum + (g === skip ? 0 : n * GOOD_INFO[g].reference), 0);
  const free = view.me.cash - view.me.cashHeld - mealsFor(Object.values(ship.modules)) - now.reduce((sum, o) => sum + (o.maxSpend ?? 0), 0);
  for (const [good, lack] of Object.entries(needs) as [Good, number][]) {
    const n = Math.min(lack, view.me.depot.capacity - used);
    if (n <= 0 || busy.has(good) || (recipeOf(good)?.tier ?? 9) <= Math.max(0, ...fabs)) continue;
    const most = limitOf(good, n, fabs);
    // Rooms wait for these, so it buys at once whatever is on offer.
    if (!quote(view.market[good], 'buy', site, n, { limit: most }).filled) add(bidding(view, good, n, most, free - due(good), adds, STANDS), good, 'buy', site);
  }
  if (!list.length) return [];
  const { offer, good, side, station } = list.reduce((a, b) => (b.offer.better > a.offer.better ? b : a));
  return [{ type: 'placeOrder', kind: 'limit', side, good, station, qty: offer.qty, limit: offer.limit, stop: null, maxSpend: null }];
}
