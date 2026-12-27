/**
 * node --import tsx tests/belt-foundry/colony/settlers.ts seed=1 minutes=30 seats=4 levels=standard,relaxed set=... longer=0 json=file
 * force=0:2:berths+more_berths,1:5:cabins makes the first rival decide on those rooms in minute 2 and the second one in minute 5, to see what that is
 * worth. They still have to pay for them and to build them.
 *
 * Whether the rivals of the game bring people, and what becomes of them and of the colony. Nobody plays but those rivals.
 */
import { appendFileSync } from 'node:fs';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { extend } from '../../../src/games/belt-foundry/core/colony/clock';
import { bundle } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { RivalDifficulty } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';
import { apply } from './reserve-knobs';
import { watchSupply } from './reserve-probe';
import { watchSettlers } from './settler-probe';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split(/=(.*)/s)));
const { seed = '1', minutes = '50', seats = '4', set = '', json = '', longer = '0', levels = 'standard', arm = '', force = '' } = args;
apply(set);
const list = levels.split(',') as RivalDifficulty[];
const state = colonyMatch({
  seed: Number(seed),
  minutes: Number(minutes) as 50,
  players: Array.from({ length: Number(seats) }, (_, i) => ({ name: 'Company ' + (i + 1), human: false, difficulty: list[i % list.length] })),
});
const supply = watchSupply(state),
  settlers = watchSettlers(state);
const total = () => state.accounts.reduce((sum, a) => sum + a.cash, 0);
const money = total();
const began = Date.now();
const faults: Record<string, number> = {};
const forced = (force as string).split(',').filter(Boolean).map((f) => f.split(':')).map(([seat, minute, names]) => ({ seat: Number(seat), tick: Number(minute) * 600, names: names.replaceAll('_', ' ').split('+') }));
function once() {
  for (const { seat, tick, names } of forced)
    if (tick === state.tick) {
      const { colony } = state.corps[seat].mind as ColonyMind;
      colony.chosen.push(...bundle(names, new Set([...colony.chosen, 'the first ship'])));
      colony.since = tick;
    }
  step(state);
  supply.look();
  settlers.look();
  if (state.tick % 600) return;
  for (const p of [...problems(state), ...tallyProblems(state), ...(total() === money ? [] : ['money'])]) {
    const kind = p.replace(/\d+/g, '#');
    faults[kind] = (faults[kind] ?? 0) + 1;
  }
}
while (!state.result) once();
for (let i = 0; i < Number(longer); i++) {
  extend(state, state.colony!);
  while (!state.result) once();
}
const { series: _series, ...water } = supply.result();
const result = { arm, seed: Number(seed), minutes: Number(minutes), longer: Number(longer), levels, set, force, settlers: settlers.result(), supply: water, faults, seconds: Math.round((Date.now() - began) / 1000) };
if (json) appendFileSync(json, JSON.stringify(result) + '\n');
else console.log(JSON.stringify(result));
