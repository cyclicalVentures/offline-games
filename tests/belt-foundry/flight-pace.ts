/**
 * Run serially with node --import tsx tests/belt-foundry/flight-pace.ts [seed ...].
 * Use production rivals, raids, market and map generation. Only observe the
 * completed ticks. The Warp observation stops after 45 minutes if still open.
 */
import assert from 'node:assert/strict';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { step } from '../../src/games/belt-foundry/core/step';
import { isProject, TICK_RATE, type GameMode } from '../../src/games/belt-foundry/shared';

const minute = 60 * TICK_RATE;
const total = (bag: number[]) => bag.reduce((a, b) => a + b, 0);
function watch(seed: number, mode: GameMode) {
  const players = ['A', 'B'].map(name => ({ name, human: false, difficulty: 'standard' as const }));
  const state = newMatch({ match: 'pace', seed, mode, players, minutes: mode === 'colony' ? 30 : undefined });
  const firstSale = [0, 0], firstProject = [0, 0];
  const until = (mode === 'warp' ? 45 : 30) * minute;
  while (state.tick < until && !state.result) {
    step(state);
    if (state.tick % TICK_RATE && !state.result) continue;
    for (const seat of [0, 1]) {
      if (!firstSale[seat] && total(state.corps[seat].tally!.sold)) firstSale[seat] = state.tick;
      if (!firstProject[seat] && state.hulls.some(h => h.owner === seat && h.parts.some(p => isProject(p.type))))
        firstProject[seat] = state.tick;
    }
    if (state.tick % (5 * minute) && !state.result) continue;
    assert.deepEqual([...problems(state), ...tallyProblems(state)], []);
    const seats = players.map((_, seat) => {
      const t = state.corps[seat].tally!, people = state.colony?.people.tallies[seat];
      const parts = state.hulls.filter(h => h.owner === seat).flatMap(h => h.parts);
      return {
        cash: state.accounts[seat].cash, firstSale: firstSale[seat], firstProject: firstProject[seat],
        gathered: total(t.gathered), made: total(t.made), bought: total(t.bought), sold: total(t.sold),
        parts: parts.length, project: parts.filter(p => isProject(p.type)).length, losses: t.lost, damage: t.taken,
        delivered: people?.delivered, dead: people?.dead, fares: people?.fares,
      };
    });
    console.log(JSON.stringify({ mode, seed, tick: state.tick, result: state.result, seats }));
  }
}
const seeds = process.argv.slice(2).map(Number);
for (const seed of seeds.length ? seeds : [7, 11]) {
  watch(seed, 'colony');
  watch(seed, 'warp');
}
