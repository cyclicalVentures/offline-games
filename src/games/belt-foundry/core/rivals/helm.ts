import type { Command } from '../../shared';
import type { Survey } from './survey';

/**
 * How a ship is led: a list of things it can do, the most important first. At every look it is read from the top, and
 * the first one that has a say gives the orders. So a better reason always interrupts a lesser one, and nothing has to
 * be taken back when a match goes on from a save. What a ship is in the middle of stays in `mind`.
 */

/** One thing a ship can do. `null` means that it is not the time for that, and an empty list that it goes on as it is. */
export type Branch<S extends Survey = Survey> = (s: S) => Command[] | null;
export type Branches<S extends Survey = Survey> = Record<string, Branch<S>>;

/** Asks one after the other, and remembers which one had a say. */
export function helm<S extends Survey>(s: S, which: 'main' | 'second', branches: Branches<S>): Command[] {
  for (const [name, branch] of Object.entries(branches)) {
    const orders = branch(s);
    if (!orders) continue;
    s.mind.duty[which] = name;
    return orders;
  }
  s.mind.duty[which] = '';
  return [];
}
