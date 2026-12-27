import { fareOf } from '../../../shared';
import type { Arrival } from '../state';

/**
 * The base fare for everybody who arrives in one tick. They share the average of what the colony would give for one after
 * the other, so it makes no difference who was first in the tick. When the money is short, the same smaller base counts for
 * all of them. Those who want more than that stay aboard, and the rest is worked out again without them.
 */
export function settle(arrivals: readonly Arrival[], next: (ahead: number) => number, cash: number): (number | null)[] {
  // Nobody gets off for nothing.
  const least = (a: Arrival) => Math.max(1, a.least ?? 1);
  let left = arrivals.map((a, i) => ({ a, i }));
  while (left.length) {
    let sum = 0;
    for (let i = 0; i < left.length; i++) sum += Math.max(0, next(i));
    let base = Math.floor(sum / left.length);
    const due = (at: number) => left.reduce((all, { a }) => all + fareOf(at, a.health, a.happiness), 0);
    if (due(base) > cash) {
      let low = 0;
      while (base - low > 1) {
        const middle = Math.floor((low + base) / 2);
        if (due(middle) > cash) base = middle;
        else low = middle;
      }
      base = low;
    }
    const highest = Math.max(...left.map(({ a }) => least(a)));
    if (highest <= base) {
      const paid: (number | null)[] = arrivals.map(() => null);
      for (const { i } of left) paid[i] = base;
      return paid;
    }
    left = left.filter(({ a }) => least(a) !== highest);
  }
  return arrivals.map(() => null);
}
