import { CELL, distance, type Cell } from '../shared';
import { bag, pour, total, type Bag } from './bag';
import { planOf } from './hull';
import type { Deposit, Hull, State } from './state';
import { deposit } from './world';

/** Loose things this close to each other join into one pile. */
const PILE = 5 * CELL;

/** Leaves goods floating in space. Debris is loose cargo, a wreck has to be cut up. */
export function spill(state: State, kind: Deposit['kind'], { x, y }: Cell, stock: Bag, near = PILE) {
  if (!total(stock)) return;
  const pile = state.deposits.find((d) => d.kind === kind && distance(d.x, d.y, x, y) <= near);
  if (pile) pour(pile.stock, stock);
  else state.deposits.push(deposit(state.nextDeposit++, kind, x, y, [...stock]));
}
/** Leaves cargo floating beside a hull. */
export function jettison(state: State, hull: Hull, stock: Bag) {
  const { radius } = planOf(hull);
  spill(state, 'debris', { x: hull.x + radius + 1.5 * CELL, y: hull.y }, stock, 2 * radius + PILE);
}

/** Removes a foundation that never got a finished part. Its materials float free. */
export function scrap(state: State, hull: Hull) {
  const loose = bag();
  for (const part of hull.parts) pour(loose, part.made);
  jettison(state, hull, loose);
  remove(state, hull);
}
export function remove(state: State, hull: Hull) {
  const { waits } = state.corps[hull.owner];
  for (const key of Object.keys(waits))
    if (key.slice(0, key.search(/[a-z]/)) === String(hull.id)) delete waits[key];
  state.hulls = state.hulls.filter((h) => h !== hull);
  state.links = state.links.filter((l) => l.a.hull !== hull.id && l.b.hull !== hull.id);
  state.topology++;
}
