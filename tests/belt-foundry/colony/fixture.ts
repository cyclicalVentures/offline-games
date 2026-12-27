import { problems } from '../../../src/games/belt-foundry/core/audit';
import { newMatch, type Setup } from '../../../src/games/belt-foundry/core/match';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';

/** A real colony match with nobody at the wheel, for tests of every lane. */
export function colonyMatch({ seats = 2, humans = seats, ...setup }: Partial<Setup> & { seats?: number; humans?: number } = {}): State {
  return newMatch({
    match: 'colony-test',
    seed: 7,
    mode: 'colony',
    minutes: 40,
    players: Array.from({ length: seats }, (_, i) => ({ name: 'Company ' + (i + 1), human: i < humans })),
    ...setup,
  });
}
/** Lets time pass, and looks at every unit and every cent along the way. */
export function pass(state: State, ticks: number, every = 50): State {
  for (let i = 0; i < ticks; i++) {
    step(state);
    if (state.tick % every === 0) {
      const wrong = problems(state);
      if (wrong.length) throw Error(`tick ${state.tick}: ${wrong.slice(0, 5).join('; ')}`);
    }
  }
  return state;
}
/** The same match after it was saved and opened again. */
export const reopened = (state: State): State => JSON.parse(JSON.stringify(state)) as State;
