import type { Command, View } from '../../shared';
import { perform } from '../orders';
import { viewFor } from '../seat';
import type { State } from '../state';
import { build, recipes, settings } from './factory';
import { newMind, survey, type Mind } from './survey';
import { travel } from './travel';

export { newMind, type Mind };

/**
 * Rivals play by the same rules as everybody else. They get the view of their
 * own seat, fog and all, and answer with the same commands a player gives. There
 * is one kind of rival and it has no advantage of any sort.
 */

/** Ticks between two looks at the view. */
const LOOK = 20;

export function runRivals(state: State) {
  for (const corp of state.corps) {
    if (corp.human || corp.conceded || (state.tick + corp.seat * 7) % LOOK) continue;
    const mind = (corp.mind ??= newMind()) as Mind;
    for (const command of decide(viewFor(state, corp.seat), mind)) {
      const answer = perform(state, corp.seat, command);
      if (command.type === 'refit' && !answer.ok && answer.code === 'obstructed') mind.blocked++;
      if (command.type === 'refit' && answer.ok) mind.blocked = 0;
    }
  }
}

/** All of a rival's judgement: its own view, its own memory, and nothing else. */
export function decide(view: View, mind: Mind): Command[] {
  const s = survey(view, mind);
  if (!s) return [];
  return [...settings(s), ...recipes(s), ...build(s), ...travel(s)];
}
