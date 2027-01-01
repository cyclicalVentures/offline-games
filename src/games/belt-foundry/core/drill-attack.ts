import { attackOrder } from './engagement';
import { planOf, working } from './hull';
import type { Hull, State } from './state';

// Old journals include rejected Attack receipts as well as mixed ships
// whose drills could only mine while their guns were firing.
let miningOnly = false;
export function withMiningOnly61<T>(play: () => T): T {
  const previous = miningOnly;
  miningOnly = true;
  try { return play(); } finally { miningOnly = previous; }
}

export const canOrderDrills = (state: State, hull: Hull) =>
  !miningOnly && state.corps[hull.owner].human && planOf(hull).drills.some(p => working(p) && !p.leaving);

/** An automatic target, a grudge or a queued order is never permission to cut a ship. */
export function drillOrder(state: State, hull: Hull) {
  const order = attackOrder(hull);
  return order && order.target !== null && order.aim !== undefined &&
    canOrderDrills(state, hull) ? order : undefined;
}
