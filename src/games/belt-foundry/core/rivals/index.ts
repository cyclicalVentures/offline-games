import { isShut, type Command, type RivalDifficulty, type View } from '../../shared';
import { ferry, fitDrill, needsDrill } from './courier';
import { perform } from '../orders';
import { viewFor } from '../seat';
import type { State } from '../state';
import { build, filters, recipes, scrap, settings, strip } from './factory';
import * as first from './first';
import { escort, layOut } from './guard';
import { decisionDue, give, isLate, refill } from './purse';
import { runColonyRivals } from './colony';
import { unlock } from './shut';
import { newMind, survey, type Mind } from './survey';
import { travel } from './travel';
import { healthOf, stations, war } from './war';

export { newMind, type Mind };

/**
 * Rivals play by the same rules as everybody else. They get the view of their
 * own seat, fog and all, and answer with the same commands a player gives.
 */

/** Matches from before there was a second kind have rivals without the mark. They go on as they began. */
const isNew = (mind: Mind | first.Mind): mind is Mind => 'brain' in mind;

export function runRivals(state: State, replay35 = false, replay38 = false) {
  if (state.colony) return runColonyRivals(state, replay35, replay38);
  for (const corp of state.corps) {
    if (corp.human || corp.conceded || !decisionDue(state.tick, corp.seat, corp.difficulty)) continue;
    const mind = (corp.mind ??= newMind()) as Mind | first.Mind;
    const view = viewFor(state, corp.seat);
    for (const command of isNew(mind) ? decide(view, mind, corp.difficulty, replay38) : first.decide(view, mind)) {
      const answer = perform(state, corp.seat, command);
      if (command.type === 'refit' && !answer.ok && answer.code === 'obstructed') mind.blocked++;
      if (command.type === 'refit' && answer.ok) mind.blocked = 0;
      if (command.type !== 'buildShip') continue;
      if (answer.ok) Object.assign(mind, { guards: mind.guards + 1, laid: state.tick, tries: 0 });
      else mind.tries++;
    }
  }
}

/** All of a rival's judgement: its own view, its own memory, and nothing else. */
export function decide(view: View, mind: Mind, difficulty: RivalDifficulty = 'standard', replay38 = false): Command[] {
  refill(mind, view.tick);
  const s = survey(view, mind, difficulty);
  if (!s) return [];
  const missingDrill = needsDrill(s.ship);
  const drill = missingDrill && fitDrill(s);
  if (drill) return give(mind, () => [drill]);
  if (replay38) s.replay38 = true;
  // The most urgent comes first. What there is no order left for is worked out again at the next look.
  let off: Command[] | null = null;
  const apart = give(mind, () => (off = scrap(s) ?? strip(s) ?? (replay38 ? null : unlock(s))) ?? []);
  const fight = give(mind, () => war(s));
  // The main ship goes on with its work unless it is the one that fights.
  const busy = mind.war?.ship === s.id;
  if (busy && !off) mind.strength = healthOf(s.ship);
  if (busy || off) mind.duty.main = off ? 'take parts off' : 'fight';
  const turned = filters(s);
  const way = busy || off ? [] : give(mind, () => {
    const orders = travel(s);
    return missingDrill ? orders.filter(c => c.type !== 'mine') : orders;
  });
  const second = give(mind, () => escort(s), 0);
  // Two designs for one ship at a time would undo each other.
  // Without an airlock nothing gets to a new room or to another ship, and new rooms would take what the airlock needs.
  const shut = !replay38 && isShut(s.ship);
  const rooms = off ? apart : shut ? [] : give(mind, () => build(s));
  const ship = shut ? [] : give(mind, () => layOut(s));
  const ready = give(mind, () => stations(s, busy), busy ? 0 : 1);
  const last = [...turned, ...settings(s)];
  const early = isLate(mind) ? give(mind, () => last, 1) : null;
  const making = give(mind, () => recipes(s), 1);
  const rest = early ?? give(mind, () => last, 2);
  mind.purse.late = rest.length < last.length ? mind.purse.late || view.tick : 0;
  const haul = s.courier && !busy && !off && !way.length ? give(mind, () => ferry(s), 1) : [];
  return [...rest, ...ready, ...making, ...rooms, ...ship, ...fight, ...way, ...second, ...haul];
}
