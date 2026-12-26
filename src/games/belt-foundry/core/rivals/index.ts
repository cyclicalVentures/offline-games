import type { Command, View } from '../../shared';
import { perform } from '../orders';
import { viewFor } from '../seat';
import type { State } from '../state';
import { build, recipes, scrap, settings } from './factory';
import * as first from './first';
import { escort, layOut } from './guard';
import { newMind, survey, type Mind } from './survey';
import { travel } from './travel';
import { healthOf, war } from './war';

export { newMind, type Mind };

/**
 * Rivals play by the same rules as everybody else. They get the view of their
 * own seat, fog and all, and answer with the same commands a player gives. In a new
 * match there is one kind of rival, and it has no advantage of any sort.
 */

/** Ticks between two looks at the view. */
const LOOK = 20;

/** Matches from before there was a second kind have rivals without the mark. They go on as they began. */
const isNew = (mind: Mind | first.Mind): mind is Mind => 'brain' in mind;

export function runRivals(state: State) {
  for (const corp of state.corps) {
    if (corp.human || corp.conceded || (state.tick + corp.seat * 7) % LOOK) continue;
    const mind = (corp.mind ??= newMind()) as Mind | first.Mind;
    const view = viewFor(state, corp.seat);
    for (const command of isNew(mind) ? decide(view, mind) : first.decide(view, mind)) {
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
export function decide(view: View, mind: Mind): Command[] {
  const s = survey(view, mind);
  if (!s) return [];
  const off = scrap(s);
  // The main ship goes on with its work unless it is the one that fights.
  const fight = war(s);
  const busy = mind.war?.ship === s.id;
  if (busy && !off) mind.strength = healthOf(s.ship);
  if (busy || off) mind.duty.main = off ? 'take parts off' : 'fight';
  return [
    ...settings(s),
    ...recipes(s),
    // Two designs for one ship at a time would undo each other.
    ...(off ?? build(s)),
    ...layOut(s),
    ...fight,
    ...(busy || off ? [] : travel(s)),
    ...escort(s),
  ];
}
