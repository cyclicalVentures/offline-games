import { GOODS, type Good } from '../../../shared';
import { mostFor, paysAt, usesOf, ahead, urgencyOf, WANTED, HOLD, type Receipt, type Use } from '../../colony/economy/supply';
import type { Ladder } from './facts';

/**
 * What the colony will have and pay when a ship gets there. People eat and drink all the time, so a store that is full now may be empty
 * by then, and a high price now may be gone when somebody else is faster. It uses what everybody can see at the colony and the rules by
 * which it pays, and nothing that the colony keeps to itself. None of it is promised.
 */
export interface Need {
  /** The number of the good, what is there now, and what goes in a minute. */
  good: number;
  stock: number;
  use: Use;
  /** Cents that the colony takes for the usual price, how urgent its bids are, and the most that it can go on paying. */
  base: number;
  urgent: number;
  most: number;
  /** All it can spend, in cents. */
  purse: number;
  /** What this company has on its way there already, in minutes from now. Nobody knows what others carry. */
  coming: readonly Receipt[];
  /** Other companies that may bring some too. */
  others: number;
}
/** Part of what is missing that each of the others may have brought by the time a trip takes. */
const RIVALS = 0.1;
/** Of the money that the colony has, it does not count on more than this for one good. */
const SPENDS = 0.5;

export interface Seen {
  people: number;
  workers: number;
  farms: number;
  food: number;
  water: number;
  makes: boolean;
  /** Cents. */
  cash: number;
}
/** From what stands at the colony for everybody to read. */
export function needOf(good: number, seen: Seen, base: number, bids: Ladder, coming: readonly Receipt[], others: number): Need {
  const use = usesOf(good, seen);
  const stock = good === FOOD ? seen.food : seen.water;
  const most = mostFor(good, seen.cash, seen.people, seen.farms);
  return { good, stock, use, base, urgent: urgencyOf(bids[0]?.[0] ?? 0, stock, use.must, base, most), most, purse: seen.cash * SPENDS, coming, others };
}
const FOOD = GOODS.indexOf('food');

/** What is there so many seconds later. What this company has on its way comes in between, and a shortage before that is not made up for. */
export const later = (need: Need, stock: number, from: number, seconds: number): number =>
  ahead(
    stock,
    need.use,
    seconds / 60,
    need.coming.flatMap(({ at, n }) => (at * 60 > from && at * 60 <= from + seconds ? [{ at: at - from / 60, n }] : [])),
  ).stock;

/**
 * What it pays at that moment for one unit after the other, with that much in its store. Where its bids of today say more about a place in
 * the store than the rule does, they count. The emptier the store, the more it pays, so nothing below today's store is worth less than today's best bid.
 */
export function ladderAt(need: Need, bids: Ladder, stock: number, seconds: number): Ladder {
  const { use, base, urgent, most, others } = need;
  const wanted = WANTED * use.must;
  // Somebody else may be faster.
  const from = stock + Math.max(0, wanted - stock) * Math.min(1, others * RIVALS * Math.min(1, seconds / 60 / HOLD.lead));
  const edges: number[] = [];
  let end = need.stock;
  if (bids.length) edges.push(end);
  for (const [, qty] of bids) edges.push((end += qty));
  for (let minute = 1; minute < WANTED; minute++) edges.push(minute * use.must);
  edges.push(wanted);
  edges.sort((a, b) => a - b);
  const bidFor = (at: number) => {
    if (!bids.length || at >= end) return 0;
    let top = need.stock;
    for (const [price, qty] of bids) if (at < (top += qty)) return price;
    return 0;
  };
  const ladder: [number, number][] = [];
  let at = from,
    purse = need.purse;
  for (const edge of edges) {
    if (edge <= at) continue;
    const middle = (at + edge) / 2;
    const price = Math.floor(Math.max(paysAt(middle, use.must, base, urgent, most), bidFor(middle)));
    if (price <= 0) break;
    const n = Math.min(edge - at, purse / price);
    // Never more for a later unit than for one before it.
    ladder.push([Math.min(price, ladder.at(-1)?.[0] ?? Infinity), n]);
    purse -= n * price;
    if (n < edge - at) break;
    at = edge;
  }
  return ladder;
}
/** How many units it takes at that price or better. */
export const wantsAt = (ladder: Ladder, least: number): number => ladder.reduce((n, [price, qty]) => (price > least ? n + qty : n), 0);
export const goodOf = ({ good }: Need): Good => GOODS[good];
