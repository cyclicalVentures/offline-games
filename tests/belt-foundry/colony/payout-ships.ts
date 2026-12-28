import { STARTER } from '../../../src/games/belt-foundry/shared';
import { bag, indexOf } from '../../../src/games/belt-foundry/core/bag';
import { put } from '../../../src/games/belt-foundry/core/store';
import { countGift } from '../../../src/games/belt-foundry/core/tally';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch } from './fixture';
import { park, shipAt } from './people-ships';

/** Supply the ships and their positions. The actual Colony plans and funds its own bids. */
export function payoutMatch() {
  const state = colonyMatch({ minutes: 30 });
  step(state);
  const { station } = state.colony!;
  const host = state.hulls.find(h => h.owner === 0)!;
  const guest = state.hulls.find(h => h.owner === 1)!;
  park(state, host, station);
  let left = 12;
  for (const p of host.parts) if (p.store) left -= put(p, indexOf.wafer, left);
  if (left) throw Error('No space in starter hold');
  state.ledger.start[indexOf.wafer] += 12;
  countGift(state.corps[0], bag({ wafer: 12 }));
  const empty = shipAt(state, 1, STARTER.modules);
  empty.name = 'Empty';
  const courier = shipAt(state, station, STARTER.modules, { wafer: 4 }, 1);
  courier.name = 'Courier';
  courier.x = 2 * state.world.stations[station].x - courier.x;
  courier.heading = 0;
  return { state, host: host.id, guest: guest.id, empty: empty.id, courier: courier.id, station };
}
