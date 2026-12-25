import type { DepositView, View } from '../../shared';
import { bag, total, type Bag } from '../bag';
import type { Mind } from './mind';

/**
 * What each other company takes from a rock out of sight, as a rival expects it
 * before it has seen any of that happen: units over seconds, first for resting
 * rocks, then for drifting ones. Everyone hears about those, so they go fast.
 */
const HUNCH: readonly [units: number, seconds: number][] = [
  [3, 300],
  [30, 300],
];

/** Compares rocks that come back into sight with what it remembers, to learn how fast others dig. */
export function watchRocks(view: View, mind: Mind) {
  for (const [key, { units, seen, drifts }] of Object.entries(mind.left)) {
    const deposit = view.deposits[Number(key)] as DepositView | undefined;
    if (deposit && !deposit.live) continue;
    delete mind.left[Number(key)];
    // A drifting rock that is gone may just have left the belt.
    if (!deposit && drifts) continue;
    const taken = mind.taken[Number(drifts)];
    taken[0] += Math.max(0, units - (deposit ? total(bag(deposit.stock)) : 0));
    taken[1] += (view.tick - seen) / 10;
  }
  for (const [key, { live, stock, seen, leaves }] of Object.entries(view.deposits))
    if (!live) mind.left[Number(key)] ??= { units: total(bag(stock)), seen, drifts: leaves !== null };
}

/** The part of a deposit that should still be there after so many seconds. */
function remaining(view: View, mind: Mind, deposit: DepositView, seconds: number): number {
  const others = Object.values(view.corps).filter((c) => !c.conceded).length - 1;
  const units = total(bag(deposit.stock));
  if (others <= 0 || !units) return 1;
  const drifts = Number(deposit.leaves !== null);
  const [guess, over] = HUNCH[drifts];
  const [taken, watched] = mind.taken[drifts];
  const rate = (guess * others + taken) / (over + watched);
  const away = seconds + (deposit.live ? 0 : (view.tick - deposit.seen) / 10);
  return Math.max(0, 1 - (rate * away) / units);
}
/** Units of each good that should still be there after so many seconds. Less than half a unit is as good as none. */
export function expected(view: View, mind: Mind, deposit: DepositView, seconds: number): Bag {
  const left = remaining(view, mind, deposit, seconds);
  return bag(deposit.stock).map((n) => (n * left < 0.5 ? 0 : n * left));
}
