import { GOOD_INFO, type Good } from '../../../shared';
import type { Ladder } from './facts';

/**
 * What a number of units would bring. The view shows the ten best prices. Beyond them there is more demand, at prices that
 * go on falling: a trader writes the next lines as soon as somebody takes the first ones.
 */

/** Below this share of the usual value nobody buys any more, as far as it reckons. */
const FLOOR = 0.4;
/** Units that a book it knows nothing of may still take. */
const FEW = 12;

const sum = (ladder: Ladder) => ladder.reduce((n, [, qty]) => n + qty, 0);

/** Cents for `n` units, after `before` others were sold by the same plan. */
export function proceeds(ladder: Ladder, good: Good, before: number, n: number): number {
  let cash = 0,
    skip = before,
    rest = n;
  for (const [price, qty] of ladder) {
    if (rest <= 0) return cash;
    const there = qty - skip;
    skip = Math.max(0, skip - qty);
    if (there <= 0) continue;
    const take = Math.min(there, rest);
    cash += take * price;
    rest -= take;
  }
  if (rest <= 0 || !ladder.length) return cash;
  // The tail: the last price, falling as fast again as over the units in sight.
  const wide = Math.max(FEW, sum(ladder));
  const last = ladder[ladder.length - 1][0];
  const floor = GOOD_INFO[good].reference * FLOOR;
  if (last <= floor) return cash;
  const slope = (last - floor) / wide;
  const from = Math.min(wide, skip),
    to = Math.min(wide, skip + rest);
  return cash + (to - from) * last - (slope * (to * to - from * from)) / 2;
}
/** Cents for the next unit after `before` others. */
export const next = (ladder: Ladder, good: Good, before: number) => proceeds(ladder, good, before, 1);

/** Cents that `n` units cost, or null when there are not that many. */
export function cost(ladder: Ladder, before: number, n: number): number | null {
  let cash = 0,
    skip = before,
    rest = n;
  for (const [price, qty] of ladder) {
    if (rest <= 0) break;
    const there = qty - skip;
    skip = Math.max(0, skip - qty);
    if (there <= 0) continue;
    const take = Math.min(there, rest);
    cash += take * price;
    rest -= take;
  }
  return rest > 0 ? null : cash;
}
