import { PROJECT } from '../shared';
import { runBots } from './bots';
import { runCombat } from './combat';
import { runContact } from './contact';
import { runCrew } from './crew';
import { forsake } from './damage';
import { runFlight } from './flight';
import { defOf, hasCommand, numberOf, planOf, sound, working } from './hull';
import { runIndustry } from './industry';
import { notify } from './notices';
import { runSight } from './sight';
import type { State } from './state';
import { runTraders } from './traders';
import { runWorld } from './world';

/** Moves the whole match on by one tick. */
export function step(state: State) {
  if (state.result) return;
  state.tick++;
  runWorld(state);
  runFlight(state);
  runContact(state);
  runSight(state);
  runCombat(state);
  runIndustry(state);
  runCrew(state);
  runTraders(state);
  runBots(state);
  launch(state);
  forsake(state);
  finishLine(state);
}

/** Tells the owner when a new hull first works on its own. */
function launch(state: State) {
  if (state.tick % 5) return;
  for (const hull of state.hulls) {
    if (!hull.building || !hasCommand(hull)) continue;
    const { thrusters } = planOf(hull);
    const ready =
      state.corps[hull.owner].workers.some((w) => w.home === hull.id) &&
      hull.parts.some((p) => defOf(p).reactor && sound(p)) &&
      (thrusters.length || !hull.parts.some((p) => defOf(p).thrust));
    // With nothing left to build it is as finished as it will get.
    if (!ready && hull.parts.some((p) => p.phase !== 'built')) continue;
    hull.building = false;
    notify(state, hull.owner, { code: 'shipReady', urgent: false, ship: numberOf(hull) });
  }
}

/** The first hull with all three project modules running at once wins. A shared tick is a shared win. */
function finishLine(state: State) {
  const winners = new Set<number>();
  for (const hull of state.hulls) {
    if (state.corps[hull.owner].conceded) continue;
    if (PROJECT.every((type) => hull.parts.some((p) => p.type === type && working(p) && p.energy > 0)))
      winners.add(hull.owner);
  }
  if (!winners.size) return;
  state.result = { tick: state.tick, winners: [...winners].sort((a, b) => a - b), reason: 'project' };
  for (const corp of state.corps) notify(state, corp.seat, { code: 'over', urgent: true });
}
