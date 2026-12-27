/** What the runs with passengers begin from: a colony match after 14 minutes, with a passenger ship that nobody has the time to
 * build in a test. It is played in Node by the same code as on a phone. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { CELL, MODULES, inspect, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';
import { problems } from '../src/games/belt-foundry/core/audit';
import { hurt } from '../src/games/belt-foundry/core/damage';
import { hullOf, planOf } from '../src/games/belt-foundry/core/hull';
import { perform } from '../src/games/belt-foundry/core/orders';
import { peopleIn, peopleOn } from '../src/games/belt-foundry/core/colony/folk';
import type { State } from '../src/games/belt-foundry/core/state';
import { step } from '../src/games/belt-foundry/core/step';
import { endow } from '../tests/belt-foundry/colony/economy-hands';
import { colonyMatch } from '../tests/belt-foundry/colony/fixture';
import { park, serve, shipAt, waiting } from '../tests/belt-foundry/colony/people-ships';
import { choose, tap as press } from './belt-foundry-input';
import { NAMES, home, joinLobby, openBelt, tap, watch } from './belt-foundry-party';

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
/** The guest's passenger ship was shot to pieces far from everything, with everybody aboard. The host has one of the same kind some
 * way off. `wreck` is where the people wait. The file is the one of the guest's trip. */
export function rescueMatch(file?: string): { state: State; wreck: number; ship: number } {
  const state = tripMatch({ file, seats: 2, seat: 1 });
  const lost = state.hulls.find((h) => h.name === 'Express')!;
  assert(perform(state, 1, { type: 'board', ship: lost.id, count: PEOPLE }).ok);
  const helper = shipAt(state, 0, EXPRESS, { water: 40, wafer: 40 }, 0);
  helper.name = 'Lifeboat';
  helper.y += 2 * planOf(helper).radius + 20 * CELL;
  serve(state, helper);
  for (let i = 0; i < 400; i++) step(state);
  assert.equal(peopleOn(state, lost).filter((p) => p.at.on === 'hull').length, PEOPLE);
  // Near the colony, where nothing else is, so that nobody bumps into a rock.
  const town = state.world.stations[state.colony!.station];
  const solid = [...state.rocks, ...state.world.stations, ...state.hulls];
  const free = Array.from({ length: 360 }, (_, i) => {
    const [x, y] = [Math.cos, Math.sin].map((f) => Math.round(f((i * Math.PI) / 180) * 400 * CELL));
    return { x: town.x + x, y: town.y + y };
  }).find(({ x, y }) => solid.every((b) => Math.hypot(b.x - x, b.y - y) > 160 * CELL));
  assert(free, 'there is no free place for the wreck');
  const lie = { vx: 0, vy: 0, spin: 0, route: [], moved: state.tick };
  Object.assign(lost, lie, { x: free.x, y: free.y });
  Object.assign(helper, lie, { x: free.x, y: free.y + 110 * CELL });
  for (const type of ['quarters', 'command'] as const)
    for (const part of lost.parts.filter((p) => p.type === type)) hurt(state, lost, part, 100_000, { x: lost.x + 9 * CELL, y: lost.y });
  for (let i = 0; i < 20; i++) step(state);
  assert.equal(hullOf(state, lost.id), undefined);
  const wreck = state.rocks.find((r) => peopleIn(state, r.id).length)!;
  assert.equal(peopleIn(state, wreck.id).length, PEOPLE);
  assert.deepEqual(problems(state), []);
  return { state, wreck: wreck.id, ship: helper.id };
}
/** Two passenger ships of one company at the colony, and only the first one, the Express, is in reach of its door. */
export function cargoMatch(file?: string): { state: State; express: number; barge: number } {
  const state = tripMatch({ file });
  const { station } = state.colony!;
  const express = state.hulls.find((h) => h.name === 'Express')!;
  const barge = shipAt(state, station, EXPRESS);
  barge.name = 'Barge';
  serve(state, barge);
  park(state, express, station);
  barge.x += 2 * planOf(barge).radius + 4 * CELL;
  for (let i = 0; i < 300; i++) step(state);
  assert.deepEqual(problems(state), []);
  return { state, express: express.id, barge: barge.id };
}
/** The Transfer page of a ship, from the map or from wherever it is open already. `other` is `ship:7` or `station:2`. */
export async function openTransfer(p: Page, ship: number, other: string) {
  if (!(await p.locator('.transfer-floor').isVisible())) {
    await press(p, 'resources');
    await press(p, 'floor:transfer');
  }
  await choose(p, 'transferShip', String(ship));
  await choose(p, 'transferWith', other);
}
/** Two phones from the game picker into a colony match without rivals. The host starts it in its usual way, and what is on the
 * map comes from `state`. */
export async function beginWith(host: Page, guest: Page, origin: string, state: State) {
  const both = [host, guest];
  await Promise.all(both.map((p, i) => home(p, origin, NAMES[i])));
  await joinLobby(host, [guest]);
  await openBelt(host, 'host');
  await openBelt(guest, 'guest');
  await Promise.all(both.map(watch));
  await tap(host, 'mode:colony');
  await tap(host, 'minutes:30');
  await tap(host, 'rivals:0');
  await Promise.all(both.map((p) => tap(p, 'ready')));
  await host.locator('[data-do=start]:enabled').waitFor();
  await host.evaluate(
    async ([path, text]) => {
      const { HostSession } = (await import(path)) as typeof import('../src/games/belt-foundry/net/host');
      const { start } = HostSession.prototype;
      HostSession.prototype.start = function () {
        return start.call(this, (state) => {
          const { match, corps } = state;
          const saved = JSON.parse(text) as typeof state;
          saved.corps.forEach((c, i) => corps[i].human && (c.name = corps[i].name));
          Object.assign(state, saved, { match });
        });
      };
    },
    ['/src/games/belt-foundry/net/host.ts', JSON.stringify(state)],
  );
  await tap(host, 'start');
  await Promise.all(both.map((p) => p.locator('canvas[data-surface=map]').waitFor()));
  await Promise.all(both.map((p) => p.waitForFunction(() => window.beltTable.state)));
}
/** The engines of the host and the guest: `--webkit` is Safari's for both, `--engines=webkit,chromium` names them. */
export function engines(): [string, string] {
  const named = process.argv.find((a) => a.startsWith('--engines='))?.slice(10).split(',');
  if (named) assert(named.length === 2 && named.every((e) => e === 'webkit' || e === 'chromium'), 'two of webkit and chromium');
  const all = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
  return (named as [string, string] | undefined) ?? [all, all];
}
