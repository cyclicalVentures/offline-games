import type { State } from '../state';
import type { ColonyState } from './state';

/** The pirates' ships come and go here. What they do is in `core/rivals/colony/pirates.ts`. This file belongs to the rivals lane. */
export function runRaiders(state: State, colony: ColonyState) {
  void [state, colony];
}
