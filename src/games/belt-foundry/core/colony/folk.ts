import type { Doing } from '../../shared';
import { indexOf } from '../bag';
import type { Mover } from '../moves';
import type { Hull, State } from '../state';
import type { Person } from './state';

/** Small things that everything about people uses. All of `folk`, `people`, `living`, `rooms`, `air`, `boarding` and `survivors` belongs to the human lane. */
export const FOOD = indexOf.food;
export const WATER = indexOf.water;

/** Somebody who moves about, in the way that bots do. */
export type Walker = Person & Mover;
/** Alive, and neither waiting at an exchange nor settled in the colony. */
export const isOut = (p: Person) => p.at.on !== 'exchange' && p.at.on !== 'colony' && p.at.on !== 'dead';
export const isMoving = (p: Person): p is Walker => p.at.on === 'hull' || p.at.on === 'space' || p.at.on === 'depot';

const everybody = (state: State): readonly Person[] => state.colony?.people.list ?? [];
/** Everybody who is on board a hull right now. */
export const peopleOn = (state: State, hull: Pick<Hull, 'id'>): Walker[] =>
  everybody(state).filter((p): p is Walker => p.at.on === 'hull' && p.at.hull === hull.id);
export const peopleIn = (state: State, rock: number) => everybody(state).filter((p) => p.at.on === 'wreck' && p.at.rock === rock);

/** Says what somebody does from now on. The same thing going on has no new beginning. */
export function now(state: State, p: Person, what: Doing, until: number | null = null) {
  if (p.doing.what !== what) p.doing = { what, since: state.tick, until };
  else p.doing.until = until;
}
