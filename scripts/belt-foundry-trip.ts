/** What the runs with passengers begin from: a colony match after 14 minutes, with a passenger ship that nobody has the time to
 * build in a test. It is played in Node by the same code as on a phone. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { CELL, MODULES, inspect, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';
import { problems } from '../src/games/belt-foundry/core/audit';
import { planOf } from '../src/games/belt-foundry/core/hull';
import type { State } from '../src/games/belt-foundry/core/state';
import { step } from '../src/games/belt-foundry/core/step';
import { endow } from '../tests/belt-foundry/colony/economy-hands';
import { colonyMatch } from '../tests/belt-foundry/colony/fixture';
import { park, shipAt, waiting } from '../tests/belt-foundry/colony/people-ships';

export const PEOPLE = 4;
const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const row = (types: readonly ModuleType[], below: boolean) => {
  let x = 0;
  return types.map((type) => {
    const { w, h } = MODULES[type];
    x += w;
    return put(type, x - w, below ? 1 : -h);
  });
};
/** Four beds and air for them, and two big thrusters. */
export const EXPRESS: Placed[] = [
  ...Array.from({ length: 14 }, (_, i) => put('corridor', i - 1, 0)),
  ...[-3, -2, -1, 1, 2, 3].map((y) => put('corridor', -1, y)),
  put('airlock', 13, 0),
  ...row(['quarters', 'quarters', 'cabin', 'cabin', 'command'], false),
  ...row(['bigReactor', 'bigReactor', 'oxygen', 'oxygen', 'smallStorage'], true),
  put('largeThruster', -5, -3, 2),
  put('largeThruster', -5, 1, 2),
];
/** `seats` companies of people, and the ship belongs to the one at `seat`. With a file it is made once and read after that. */
export function tripMatch({ file, seats = 1, seat = 0 }: { file?: string; seats?: number; seat?: number } = {}): State {
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as State;
  assert.deepEqual(inspect(EXPRESS).issues, []);
  const state = colonyMatch({ match: 'trip', seats, seed: 11, minutes: 30 });
  while (state.tick < 14 * 600) step(state);
  shipAt(state, 0, EXPRESS, { water: 40, wafer: 40, stellium: 20 }, seat).name = 'Express';
  waiting(state, PEOPLE);
  // The others look on from beside it.
  const express = state.hulls.at(-1)!;
  state.hulls.filter((h) => h !== express && h.owner < seats && h.owner !== seat).forEach((h, i) => {
    park(state, h, 0);
    h.y += (i % 2 ? -1 : 1) * (planOf(express).radius + planOf(h).radius + 10 * CELL);
  });
  // What ten settlers make in a few minutes. Nobody lives there yet.
  endow(state, { lattice: 5 });
  // Bots bring water to the generators, and the reactors charge.
  for (let i = 0; i < 300; i++) step(state);
  assert.deepEqual(problems(state), []);
  if (file) writeFileSync(file, JSON.stringify(state));
  return state;
}
