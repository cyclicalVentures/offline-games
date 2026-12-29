import { newMatch } from '../../src/games/belt-foundry/core/match';
import { step } from '../../src/games/belt-foundry/core/step';
import { CELL, PIRATE_SCHEDULE, TURN, ticks, type GameMode, type PirateDifficulty } from '../../src/games/belt-foundry/shared';

/** Bring the real first patrol into range of the starting miner. No replacement
 * weapons, crews, cargo or terrain. The miner faces away, exposing its holds. */
export function encounter(mode: GameMode, pirates: PirateDifficulty, seed: number, range = 44) {
  const state = newMatch({ mode, pirates, seed, match: 'encounter', minutes: 50, players: [{ name: 'Pilot', human: true }] });
  state.tick = ticks(PIRATE_SCHEDULE[pirates].first * 60) - 1;
  step(state);
  const miner = state.hulls[0];
  const pirate = state.hulls.find(h => state.corps[h.owner].raider)!;
  const pose = { y: 500 * CELL, heading: TURN / 2, moved: state.tick };
  Object.assign(miner, pose, { x: 500 * CELL });
  Object.assign(pirate, pose, { x: (500 + range) * CELL });
  return { state, miner, pirate };
}
