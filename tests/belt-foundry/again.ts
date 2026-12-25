import type { Command } from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';

export interface Entry {
  tick: number;
  seat: number;
  command: Command;
}
export const fresh = (seed: number, seats = 3) =>
  newMatch({
    match: 'replay',
    seed,
    players: Array.from({ length: seats }, (_, i) => ({ name: 'S' + i, human: true })),
  });
/** Runs a list of commands at their ticks, optionally saving and loading along the way. */
export function play(
  state: State,
  log: Entry[],
  end: number,
  reload = 0,
) {
  let i = 0;
  while (state.tick < end) {
    while (log[i]?.tick === state.tick) perform(state, log[i].seat, log[i++].command);
    if (reload && state.tick % reload === reload - 1) state = JSON.parse(JSON.stringify(state)) as State;
    step(state);
  }
  return state;
}
