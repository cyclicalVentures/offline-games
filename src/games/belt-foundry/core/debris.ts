import { CELL, distance } from '../shared';
import { bag, pour, total, type Bag } from './bag';
import { planOf } from './hull';
import type { Hull, State } from './state';
import { deposit } from './world';

/** Removes a hull. Whatever was still in its parts floats free beside it. */
export function scrap(state: State, hull: Hull) {
  const loose = bag();
  for (const part of hull.parts) {
    pour(loose, part.made);
    for (const bin of [part.hold, part.input, part.output]) if (bin) pour(loose, bin);
    state.ledger.energyLost += part.energy;
  }
  scatter(state, hull.x, hull.y, planOf(hull).radius, loose);
  state.hulls = state.hulls.filter((h) => h !== hull);
  state.links = state.links.filter((l) => l.a.hull !== hull.id && l.b.hull !== hull.id);
  state.topology++;
}

/** Leaves cargo floating beside a hull, joined with any pile already there. */
export function scatter(state: State, x: number, y: number, radius: number, stock: Bag) {
  if (!total(stock)) return;
  const pile = state.deposits.find(
    (d) => d.kind === 'debris' && distance(d.x, d.y, x, y) <= radius + 4 * CELL,
  );
  if (pile) {
    stock.forEach((n, g) => (pile.stock[g] += n));
    return;
  }
  state.deposits.push(deposit(state.nextDeposit++, 'debris', x + radius + 1.5 * CELL, y, stock));
}
