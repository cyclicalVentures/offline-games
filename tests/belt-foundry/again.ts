import type { Command } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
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
/**
 * Plays the same match of rivals twice at once, one of them saved and loaded every
 * `every` ticks, and says at which tick they first differ. At `loss` seat 0 loses its ship.
 */
export function resumed(seed: number, seats: number, every: number, loss = 0, end = 48_000) {
  const start = () =>
    newMatch({ match: 'resume', seed, players: Array.from({ length: seats }, (_, i) => ({ name: 'R' + i, human: false })) });
  let straight = start(),
    saved = start(),
    differs: number | null = null;
  while (!straight.result && straight.tick < end) {
    if (loss && straight.tick === loss)
      for (const state of [straight, saved])
        for (const hull of state.hulls.filter((h) => h.owner === 0))
          for (const part of [...hull.parts]) if (hull.parts.includes(part)) hurt(state, hull, part, 999, partCentre(hull, part));
    if (saved.tick % every === every - 1) saved = JSON.parse(JSON.stringify(saved)) as State;
    step(straight);
    step(saved);
    if (straight.tick % 50 === 0 && hashOf(straight) !== hashOf(saved)) {
      differs = straight.tick;
      break;
    }
  }
  if (differs === null && hashOf(straight) !== hashOf(saved)) differs = straight.tick;
  return { differs, tick: straight.tick, winners: straight.result?.winners ?? [], relieved: straight.corps[0].reliefs };
}
