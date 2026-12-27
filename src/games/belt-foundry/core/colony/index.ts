import type { State } from '../state';
import { runFarms } from './farms';
import { runPeople, tellPassengers } from './people';
import { runRaiders } from './raiders';
import { settleArrivals, runTown } from './town';
import type { ColonyState } from './state';

export { runClock } from './clock';
export { colonyReport, colonyView, lifeOf, livingOf } from './view';
export { personProblems } from './people';

/** A tick of everything that only a colony match has. People first, then who arrived is paid for, then the town. */
export function runColony(state: State, colony: ColonyState) {
  const arrivals = runPeople(state, colony);
  if (arrivals.length) {
    const fares = settleArrivals(state, colony, arrivals.map(({ arrival }) => arrival));
    arrivals.forEach(({ done }, i) => done(fares[i]));
  }
  tellPassengers(state, colony);
  runFarms(state);
  runTown(state, colony);
  runRaiders(state, colony);
}
