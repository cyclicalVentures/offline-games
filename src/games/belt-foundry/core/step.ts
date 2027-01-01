import { PROJECT, withFlight39 } from '../shared';
import { limitJobs } from './automation';
import { goBy } from './bag';
import { runClaims } from './claiming';
import { runColony, runClock } from './colony';
import { runRaiders } from './colony/raiders';
import { runCombat } from './combat';
import { runCrew } from './crew';
import { forsake } from './damage';
import { runEngagements } from './engagement';
import { forget } from './events';
import { runFirms } from './firms';
import { runFlight } from './flight';
import { runFreight } from './freight';
import { runIndustry } from './industry';
import { notify } from './notices';
import { runPhysics } from './physics';
import { runProduction } from './production';
import { runShipOrders } from './ship-production';
import { runQuasar } from './quasar';
import { runRefits } from './refit';
import { runRivals } from './rivals';
import { runSight } from './sight';
import { runRelief } from './match';
import { countPosts, operating } from './staff';
import { replaying34 } from './state';
import type { State } from './state';
import { runTraders } from './traders';
import { advanceMeter } from './throughput';
import { ageVolumes } from './volume';
import { replaying68 } from './worksite';
import { runWorld } from './world';

/** Moves the whole match on by one tick. */
export function step(state: State) {
  advance(state, false, false);
}

/** Only for finishing a saved journal under the previous Colony planner. */
export function replayStep35(state: State) {
  withFlight39(() => advance(state, true, true));
}
/** Replay saved orders with the original mining and airlock decisions. */
export function replayStep38(state: State) {
  withFlight39(() => advance(state, false, true));
}
/** The last signed pilot used the original drag, fixed nozzles and command torque. */
export function replayStep39(state: State) {
  withFlight39(() => advance(state, false, false));
}

function advance(state: State, replay35: boolean, replay38: boolean) {
  if (state.result) return;
  goBy(state);
  state.tick++;
  ageVolumes(state);
  for (const hull of state.hulls) advanceMeter(hull, state.tick);
  countPosts(state);
  forget(state);
  runWorld(state);
  runFreight(state);
  for (const hull of state.hulls) if (hull.automation) limitJobs(state, hull);
  runEngagements(state);
  runFlight(state);
  runPhysics(state);
  runSight(state);
  runCombat(state);
  runQuasar(state);
  if (replaying68() && !replaying34(state)) runProduction(state);
  runShipOrders(state);
  runIndustry(state);
  runCrew(state);
  runFirms(state);
  runRefits(state);
  runClaims(state);
  // Whoever is alive and there at the end of this has arrived, and is paid for in this tick.
  if (state.colony) runColony(state, state.colony);
  else if (state.pirates) runRaiders(state);
  if (!state.practice) {
    runTraders(state);
    runRivals(state, replay35, replay38);
  }
  forsake(state);
  runRelief(state);
  if (!state.colony) finishLine(state);
  else if (!state.practice) runClock(state, state.colony);
}

/** The first hull with all three project modules running at once wins. A shared tick is a shared win. */
function finishLine(state: State) {
  const winners = new Set<number>();
  for (const hull of state.hulls) {
    if (state.corps[hull.owner].conceded) continue;
    // A wreck that was taken over is no ship before it has a helm again.
    if (hull.claimed !== undefined) continue;
    if (PROJECT.every((type) => hull.parts.some((p) => p.type === type && operating(state, p))))
      winners.add(hull.owner);
  }
  if (!winners.size) return;
  state.result = { tick: state.tick, winners: [...winners].sort((a, b) => a - b), reason: 'project' };
  for (const corp of state.corps) notify(state, corp.seat, { code: 'over', urgent: true });
}
