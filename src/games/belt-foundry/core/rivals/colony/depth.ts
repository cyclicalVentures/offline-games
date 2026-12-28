import { GOODS, GOOD_INFO, walk, type Good, type View } from '../../../shared';
import type { Facts, Ladder } from './facts';
import { proceeds } from './prices';

/**
 * What goods bring and cost for as many units as there are, and not by the best price in the book or the last one that somebody paid. Three things are kept apart:
 * what the book takes right now, what traders write into it once that is gone, and what it will look like when a ship gets there.
 *
 * Measured in matches (`tests/belt-foundry/colony/book-depth.ts`): of 60 units of silica, carbon or wire three quarters find nobody in the book.
 * Whoever sells twice what the book takes gets what `proceeds` reckons for the rest, but only 60 % of that within half a minute and all of it
 * after three. And a book that is better or worse than usual has lost half of that after a good minute, and nearly all of it after five.
 */

/** Lots for which it writes down what the book gives, ticks between two entries, and entries that count for the average. */
export const LOTS = [10, 30, 90, 200] as const;
const EVERY = 100;
const ENTRIES = 30;
/** Units for which it writes down what they cost, and what share of them was on offer. */
const BUYS = 30;
/** Seconds in which most of what is special about a book is gone, and in which traders have named their next prices. */
const FADES = 110;
const REFILLS = 40;
/** The share of what a book gives that stands in it already. The rest is what traders write into it afterwards. */
const SEEN = 0.6;

/** What the books gave over the last minutes, in whole cents. It is all public, and any player could write it down. */
export interface Tape {
  tick: number;
  entries: number;
  /** For each good what each of the lots brought. */
  bids: number[][];
  /** For each good the cents for a unit, 0 before anybody offered one, and the share of `BUYS` that was on offer, in thousandths. */
  asks: [price: number, share: number][];
}
/** The same as lists of prices, for everything that reckons with them. */
export interface Depth {
  bids: Readonly<Record<Good, Ladder>>;
  asks: Readonly<Record<Good, { price: number; share: number }>>;
  /** Units of its own that wait in the book for a buyer. They sell before anything else that it brings. */
  waits: Partial<Record<Good, number>>;
  /** Cents that another second of a machine brings, with what it makes to sell. */
  machine: number;
}

/** Writes down the books of this moment, if it is time for that. */
export function note(tape: Tape | undefined, { market, tick }: Pick<View, 'market' | 'tick'>): Tape {
  if (tape && tick - tape.tick < EVERY) return tape;
  const entries = Math.min(ENTRIES, (tape?.entries ?? 0) + 1);
  const mix = (old: number | undefined, now: number) => Math.round((old ?? now) + (now - (old ?? now)) / entries);
  return {
    tick,
    entries,
    bids: GOODS.map((good, i) => LOTS.map((n, k) => mix(tape?.bids[i][k], proceeds(market[good].bids.map(([price, qty]) => [price, qty] as const), good, 0, n)))),
    asks: GOODS.map((good, i) => {
      const { filled, cash } = walk(market[good].asks, 0, BUYS);
      const old = tape?.asks[i];
      return [filled ? (old?.[0] ? mix(old[0], cash / filled) : Math.round(cash / filled)) : (old?.[0] ?? 0), mix(old?.[1], (1000 * filled) / BUYS)];
    }),
  };
}
export function depthOf(tape: Tape, waits: Depth['waits'] = {}): Depth {
  const bids = GOODS.map((good, i): [Good, Ladder] => [
    good,
    LOTS.map((n, k) => {
      const units = n - (LOTS[k - 1] ?? 0);
      return [Math.max(0, tape.bids[i][k] - (k ? tape.bids[i][k - 1] : 0)) / units, units] as const;
    }),
  ]);
  return {
    bids: Object.fromEntries(bids) as Record<Good, Ladder>,
    asks: Object.fromEntries(GOODS.map((good, i) => [good, { price: tape.asks[i][0], share: tape.asks[i][1] / 1000 }])) as Record<Good, { price: number; share: number }>,
    waits,
    machine: 0,
  };
}

/** How much a book that far ahead still has to do with the one of now. */
const still = (seconds: number) => Math.exp(-Math.max(0, seconds) / FADES);

/**
 * Cents for `n` units that it sells so many seconds from now, after `before` others. Units that the book does not take count only as far as there is time left for somebody to
 * come. Without `depth` it goes by the book of now, however far off that is, as it always did.
 */
export function sells(facts: Pick<Facts, 'bids' | 'depth' | 'left'>, good: Good, before: number, n: number, seconds: number): number {
  const { depth } = facts;
  if (!depth) return proceeds(facts.bids[good], good, before, n);
  if (n <= 0) return 0;
  const now = still(seconds);
  const usual = walk(depth.bids[good], before, n).cash;
  const sure = walk(facts.bids[good], before, n);
  const more = sure.left ? proceeds(facts.bids[good], good, before, n) - sure.cash : 0;
  const comes = 1 - Math.exp(-Math.max(0, facts.left - seconds) / REFILLS);
  return now * (sure.cash + more * comes) + (1 - now) * usual * (SEEN + (1 - SEEN) * comes);
}
/** The list of prices that it reckons with by then, for whoever goes along it unit by unit. */
export function bidsBy(facts: Pick<Facts, 'bids' | 'depth'>, good: Good, seconds: number): Ladder {
  const { depth, bids } = facts;
  if (!depth) return bids[good];
  const now = still(seconds);
  const lists: [Ladder, number][] = [[bids[good], now], [depth.bids[good], 1 - now]];
  const ends = new Set<number>();
  for (const [list] of lists) list.reduce((sum, [, qty]) => (ends.add(sum + qty), sum + qty), 0);
  const result: [number, number][] = [];
  let at = 0;
  for (const end of [...ends].sort((a, b) => a - b)) {
    let price = 0;
    for (const [list, share] of lists) {
      let to = 0;
      const level = list.find(([, qty]) => (to += qty) > at);
      if (level) price += level[0] * share;
    }
    if (price <= 0) break;
    result.push([price, end - at]);
    at = end;
  }
  return result;
}

/** Without any offer for a long time it takes more than the usual value to get some. */
const SCARCE = 1.5;
/** Cents for a unit of something that nobody offers right now, as far as it can tell. */
export const usualCost = ({ depth }: Pick<Facts, 'depth'>, good: Good): number => Math.max(depth?.asks[good].price ?? 0, depth?.asks[good].price ? 0 : GOOD_INFO[good].reference) * SCARCE;
/** What so many units cost: cents that the book asks for those that are on offer, the units that are not, and what those will cost some day. */
export function costs(facts: Pick<Facts, 'asks' | 'depth'>, good: Good, n: number): { cash: number; missing: number; later: number } {
  const { cash, left } = walk(facts.asks[good], 0, n);
  return { cash, missing: left, later: left * usualCost(facts, good) };
}
/** Cents for one of so many units if it waits that long before it buys. */
export function costsBy(facts: Pick<Facts, 'asks' | 'depth'>, good: Good, n: number, seconds: number): number {
  const { cash, filled } = walk(facts.asks[good], 0, n);
  const usual = facts.depth?.asks[good].price || GOOD_INFO[good].reference;
  return filled ? still(seconds) * (cash / filled) + (1 - still(seconds)) * usual : usual;
}
/** All of these together. */
export const billCost = (facts: Pick<Facts, 'asks' | 'depth'>, bill: Partial<Record<Good, number>>): number =>
  (Object.entries(bill) as [Good, number][]).reduce((sum, [good, n]) => {
    const { cash, later } = costs(facts, good, n);
    return sum + cash + later;
  }, 0);
