import type { State } from '../state';
import type { Arrival, ColonyState, People } from './state';

/** Everybody who is no bot. This file belongs to the human lane. */
export const newPeople = (state: Pick<State, 'corps' | 'streams'>, exchanges: number): People => ({
  next: 1,
  list: [],
  groups: Array.from({ length: exchanges }, () => 0),
  tallies: state.corps.map(() => ({ boarded: 0, delivered: 0, dead: 0, rescued: 0, fares: 0, health: 0, happiness: 0 })),
  quarrels: {},
});

/** Moves everybody on by one tick. Returns those who stand in the colony now, with what is to happen once their fare is known. */
export function runPeople(state: State, colony: ColonyState): { arrival: Arrival; done: (fare: number | null) => void }[] {
  void state;
  void colony;
  return [];
}

/** What is wrong with the people of a match. An empty list means all is well. */
export function personProblems(state: State): string[] {
  void state;
  return [];
}
