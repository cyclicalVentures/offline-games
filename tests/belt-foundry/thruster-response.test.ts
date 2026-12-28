import { expect, it } from 'vitest';
import {
  MODULES, STARTER, TURN, TICK_RATE, bomOf, withEngines40, inspect, type Placed,
} from '../../src/games/belt-foundry/shared';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { tripLane } from '../../src/games/belt-foundry/core/empty-trip';
import { runFlight } from '../../src/games/belt-foundry/core/flight';
import { partCentre, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { newPart } from '../../src/games/belt-foundry/core/refit';
import { countPosts, piloted } from '../../src/games/belt-foundry/core/staff';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { tripShip } from './colony/trip-ships';
import { SHIPS } from './flight-lab';

const engines = [
  ['thruster', 8, 130, 20, 2],
  ['mediumThruster', 40, 600, 85, 8],
  ['largeThruster', 96, 1560, 200, 16],
] as const;

it.each(['colony', 'warp'] as const)('preserves the %s price list including partly delivered engines', mode => {
  const { project } = newMatch({ match: 'prices', seed: 5, mode, players: [{ name: 'A', human: true }] });
  const old = { ...project, prices: mode === 'warp' ? 4 : 5 };
  for (const [type, steel, push, power, ticks] of engines) {
    const bill = bomOf(type, project);
    expect(bill.steel).toBe(steel);
    expect(bill.lattice ?? 0).toBe(mode === 'colony' && type === 'largeThruster' ? 6 : 0);
    expect(bomOf(type, old)).toEqual({ ...bill, steel: ({ thruster: 8, mediumThruster: 32, largeThruster: 64 })[type] });
    expect(MODULES[type]).toMatchObject({ thrust: { main: push, rampTicks: ticks }, energy: { use: power } });
    expect(newPart(42, { type, x: 0, y: 0, rot: 2 })).toMatchObject({ push: 0, swing: 0, energy: 0 });
  }
  expect(bomOf('quarters', old)).toEqual(bomOf('quarters', project));
});

// Isolate a matched pair under continuous maximum turn demand. Every tick
// goes through the real pilot, pair allocator, spin impulse and power draw.
it.each(engines)('ramps the %s pair, charges the actual push and restarts cold', (type, _, main, use, ticks) => {
  const modules: Placed[] = [
    ...STARTER.modules.filter(m => m.type !== 'thruster'),
    ...Array.from({ length: 10 }, (_, i): Placed => ({ type: 'corridor', x: -5 + i, y: -3, rot: 0 })),
    { type, x: -5 - MODULES[type].w, y: -2 - MODULES[type].h, rot: 2 },
    { type, x: 5, y: -2 - MODULES[type].h, rot: 0 },
  ];
  const { state, ship } = tripLane(modules);
  perform(state, 0, { type: 'stop', ship: ship.id });
  for (let i = 0; i < 50; i++) step(state);
  countPosts(state);
  expect(piloted(state, ship)).toBe(true);
  const [a, b] = planOf(ship).thrusters;
  const tick = () => {
    ship.spin = TURN / 10;
    runFlight(state);
  };
  for (let i = 1; i <= ticks + 1; i++) {
    const before = a.energy - a.drain;
    tick();
    const level = Math.min(1, i / ticks);
    // The pilot rounds the maximum turn to a whole heading unit.
    expect(a.push).toBeLessThanOrEqual(level);
    expect(a.push).toBeCloseTo(level, level === 1 ? 3 : 8);
    expect(a.push * main).toBeCloseTo(b.push * main, 8);
    expect([ship.vx, ship.vy]).toEqual([0, 0]);
    expect(before - (a.energy - a.drain)).toBeCloseTo(a.push * use / TICK_RATE, 8);
  }
  const set = (on: boolean) => expect(perform(state, 0, { type: 'setActive', ship: ship.id, module: a.id, on }).ok).toBe(true);
  set(false);
  expect([a.push, a.swing]).toEqual([0, 0]);
  set(true);
  tick();
  expect(a.push).toBeCloseTo(1 / ticks);
  a.energy = 0;
  tick();
  expect([a.push, a.swing, b.push]).toEqual([0, 0, 0]);
  a.energy = 50;
  tick();
  expect(a.push).toBeCloseTo(1 / ticks);
  hurt(state, ship, a, a.hp, partCentre(ship, a));
  expect(planOf(ship).thrusters).toEqual([b]);
  tick();
  expect(b.push).toBe(0);
});

it('keeps the 20.40 full checkpoint and its engine bill, reporting only the interrupted tail', async () => {
  const { state } = tripLane(SHIPS.large.modules);
  const { match } = state;
  const store = new MemoryStore();
  const saved = { ...state, schema: 20, project: { ...state.project, prices: 4 } };
  const checkpoint = { rules: '20.40', tick: state.tick, after: 0, state: JSON.stringify(saved), seats: [{ last: 0, receipts: [] }] };
  const journal = [{ tick: state.tick + 28, n: 1, action: null }];
  expect(goesBack({ checkpoint, journal: [] })).toBe(0);
  expect(goesBack({ checkpoint, journal })).toBe(28);
  await store.commit(match, {
    slot: { match, mode: 'solo', title: '', phase: 'playing', tick: journal[0].tick, updated: 0, names: ['A'], devices: [] },
    checkpoint, journal,
  });
  const host = await Authority.restore(store, match);
  expect(host.state.tick).toBe(checkpoint.tick);
  expect(bomOf('largeThruster', host.state.project).steel).toBe(64);
  await host.flush(true);
  expect(hashOf((await Authority.restore(store, match)).state)).toBe(hashOf(host.state));
});

it.each(['20.41', RULES])('replays a %s large-engine journal and resumes at the saved throttle', async rules => {
  const { state } = tripLane(SHIPS.large.modules);
  const { match } = state;
  const store = new MemoryStore();
  const checkpoint = { rules, tick: 0, after: 0, state: JSON.stringify(state), seats: [{ last: 0, receipts: [] }] };
  const journal = [{ tick: 28, n: 1, action: null }];
  await store.commit(match, {
    slot: { match, mode: 'solo', title: '', phase: 'playing', tick: 0, updated: 0, names: ['A'], devices: [] },
    checkpoint, journal,
  });
  expect(goesBack({ checkpoint, journal })).toBe(0);
  const play = () => { while (state.tick < 28) step(state); };
  if (rules === RULES) play();
  else withEngines40(play);
  const a = planOf(state.hulls[0]).thrusters[0];
  expect(a.push).toBeGreaterThan(0);
  expect(a.push).toBeLessThanOrEqual(rules === RULES ? 6 / 16 : 1);
  const host = await Authority.restore(store, match);
  expect(hashOf(host.state)).toBe(hashOf(state));
  expect(MODULES.largeThruster.energy!.use).toBe(200);
  await host.flush(true);
  const next = await Authority.restore(store, match);
  step(state);
  next.tick();
  expect(hashOf(next.state)).toBe(hashOf(state));
});

it.each(['mediumThruster', 'largeThruster'] as const)('matches the absolute angles of a small and a %s on a powered turn', type => {
  const modules: Placed[] = tripShip('express').map(p => p.type !== 'largeThruster' || type === 'largeThruster'
    ? p : { ...p, type, x: -4, y: p.y < 0 ? -2 : 1 });
  expect(inspect(modules).issues).toEqual([]);
  const { state, ship } = tripLane(modules);
  const { wheels, thrusters } = planOf(ship);
  expect(perform(state, 0, { type: 'setActive', ship: ship.id, module: wheels[0].id, on: false }).ok).toBe(true);
  expect(perform(state, 0, { type: 'stop', ship: ship.id }).ok).toBe(true);
  for (let i = 0; i < 100; i++) step(state);
  countPosts(state);
  for (const direction of [-1, 1]) {
    ship.spin = direction * TURN / 10;
    runFlight(state);
    const fired = thrusters.filter(p => p.push > 0);
    expect(fired).toHaveLength(2);
    const small = fired.find(t => t.type === 'thruster')!;
    const other = fired.find(t => t.type === type)!;
    const tilt = type === 'mediumThruster' ? 15 : 10;
    expect(Math.abs(other.swing)).toBe(1);
    expect(small.swing * 25).toBeCloseTo(other.swing * tilt, 10);
    expect(small.push * 130).toBeCloseTo(other.push * MODULES[type].thrust!.main, 9);
    expect([ship.vx, ship.vy]).toEqual([0, 0]);
    expect(Math.abs(ship.spin)).toBeLessThan(TURN / 10);
  }
});
