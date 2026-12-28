import { perform } from '../../src/games/belt-foundry/core/orders';
import type { State } from '../../src/games/belt-foundry/core/state';
import { CELL } from '../../src/games/belt-foundry/shared';
import { along, shipAt } from './colony/people-ships';
import { endow, quiet } from './settled';

/** The guest buys ten. Four fit on A. B needs six more for one power assembly.
 * A keeps its onboard stacks until the sharing test deliberately opens them. */
export function loadingShips(state: State) {
  quiet(state);
  const a = shipAt(state, 0, along(['command', 'reactor', 'quarters', 'smallStorage']), { iron: 140, wire: 16 }, 1);
  const b = shipAt(state, 0, along(['command', 'quarters', 'reactor', 'fab3', 'smallStorage']), { wire: 4 }, 1);
  a.name = 'Carrier A';
  b.name = 'Factory B';
  b.y += 18 * CELL;
  if (!perform(state, 1, { type: 'setSharing', ship: a.id, on: false }).ok) throw Error('Cannot isolate onboard stock');
  endow(state, 1, 'wire', 2);
  endow(state, 0, 'wire', 10);
  if (!perform(state, 0, { type: 'placeOrder', kind: 'limit', side: 'sell', good: 'wire',
    qty: 10, limit: 100, station: 0, maxSpend: null, stop: null }).ok) throw Error('Cannot offer wire');
  return { a, b };
}
