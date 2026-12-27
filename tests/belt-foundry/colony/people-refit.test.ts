import { describe, expect, it, vi } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { hullOf, partOf, planOf } from '../../../src/games/belt-foundry/core/hull';
import { cellUnder } from '../../../src/games/belt-foundry/core/moves';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';
import { POINT, inspect, type OwnShipView, type DesignPart, type ModuleType, type Placed } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { along, serve, shipAt, waiting } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });

/** Three cabins at the end, so that one of them can go without a hole in the ship. */
const HOMES = along(['command', 'quarters', 'reactor', 'reactor', 'oxygen', 'oxygen', 'smallStorage', 'smallStorage', 'cabin', 'cabin', 'cabin']);
function settled(n: number) {
  const state = colonyMatch();
  const ship = shipAt(state, 0, HOMES, { water: 20, food: 20, steel: 40 });
  serve(state, ship);
  const people = waiting(state, n);
  expect(perform(state, 0, { type: 'board', ship: ship.id, count: n }).ok).toBe(true);
  pass(state, 150, 10);
  expect(people.every((p) => p.at.on === 'hull')).toBe(true);
  return { state, ship, people };
}
const design = (ship: Hull): (DesignPart & Placed)[] => ship.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
const cabins = (ship: Hull) => ship.parts.filter((p) => p.type === ('cabin' satisfies ModuleType));
/** Steps on until something is true. */
function until(state: State, done: () => boolean, most = 1200) {
  for (let i = 0; i < most && !done(); i++) step(state);
  expect(done()).toBe(true);
  expect(problems(state)).toEqual([]);
}
/** Everybody has a bed of their own in a cabin that is there. */
const housed = (ship: Hull, people: ReturnType<typeof waiting>) =>
  people.every((p) => p.berth && partOf(ship, p.berth.part)?.type === 'cabin') && new Set(people.map((p) => `${p.berth?.part}.${p.berth?.bed}`)).size === people.length;

describe('rebuilding a ship with people in it', () => {
  it('gives those another bed whose cabin goes, and nobody is hurt', () => {
    const { state, ship, people } = settled(4);
    const [first, second] = cabins(ship).filter((c) => people.some((p) => p.berth!.part === c.id));
    expect(second).toBeDefined();
    const answer = perform(state, 0, { type: 'refit', ship: ship.id, modules: design(ship).filter((m) => m.id !== first.id) });
    expect(answer.ok).toBe(true);
    // Nobody new moves into a cabin that is on its way out.
    until(state, () => !partOf(ship, first.id));
    pass(state, 200, 10);
    expect(housed(ship, people)).toBe(true);
    expect(people.every((p) => p.at.on === 'hull' && p.health === 100 * POINT)).toBe(true);
    expect((viewFor(state, 0).ships[ship.id] as OwnShipView).life).toMatchObject({ berths: 4, taken: 4, people: 4, free: 0 });
  });

  it('with more people than beds leaves some without one, who still eat and breathe', () => {
    const { state, ship, people } = settled(6);
    const gone = cabins(ship)[0];
    expect(perform(state, 0, { type: 'refit', ship: ship.id, modules: design(ship).filter((m) => m.id !== gone.id) }).ok).toBe(true);
    until(state, () => !partOf(ship, gone.id));
    pass(state, 1300, 50);
    const out = people.filter((p) => !p.berth);
    expect(out).toHaveLength(2);
    // Air for four is not enough for six, so nobody is as well as before, but the ship lies still and nobody is left behind.
    expect(people.every((p) => p.at.on === 'hull')).toBe(true);
    // A new cabin takes them in.
    const { x, y, rot, type } = gone;
    expect(perform(state, 0, { type: 'refit', ship: ship.id, modules: [...design(ship), { id: null, x, y, rot, type }] }).ok).toBe(true);
    until(state, () => cabins(ship).length === 3, 3000);
    pass(state, 100, 10);
    expect(housed(ship, people)).toBe(true);
  });

  it('moves a cabin together with those who are in it', () => {
    const { state, ship, people } = settled(6);
    const [from] = cabins(ship).slice(-1);
    const inside = people.filter((p) => p.at.on === 'hull' && planOf(ship).at.get(cellUnder(p.at))?.id === from.id);
    expect(inside.length).toBeGreaterThan(0);
    // To the first free place along the corridor.
    const rest = design(ship).filter((m) => m.id !== from.id);
    const free = [...Array(24).keys()].flatMap((x) => [-2, 1].map((y) => ({ x, y }))).filter((at) => at.x !== from.x || at.y !== from.y);
    const next = free.map((at) => [...rest, { ...design(ship).find((m) => m.id === from.id)!, ...at }]).find((d) => !inspect(d).issues.length)!;
    expect(next).toBeDefined();
    const answer = perform(state, 0, { type: 'refit', ship: ship.id, modules: next });
    expect(answer).toMatchObject({ ok: true });
    until(state, () => !partOf(ship, from.id)!.move);
    expect(people.every((p) => p.at.on === 'hull')).toBe(true);
    expect(housed(ship, people)).toBe(true);
    pass(state, 300, 10);
    expect(people.every((p) => p.at.on === 'hull' && p.health > 95 * POINT)).toBe(true);
  });

  it('goes on the same after it was saved in the middle of it', () => {
    const { state, ship, people } = settled(6);
    const gone = cabins(ship)[0];
    perform(state, 0, { type: 'refit', ship: ship.id, modules: design(ship).filter((m) => m.id !== gone.id) });
    pass(state, 3);
    const copy = reopened(state);
    pass(state, 400);
    pass(copy, 400);
    expect(JSON.stringify(copy)).toBe(JSON.stringify(state));
    expect(hullOf(copy, ship.id)).toBeDefined();
    expect(people).toHaveLength(6);
  });
});

describe('a ship that runs low', () => {
  it('says so while there is still time, once for water and once for food', () => {
    const state = colonyMatch();
    const ship = shipAt(state, 0, HOMES, { water: 12, food: 6 });
    serve(state, ship);
    waiting(state, 6);
    perform(state, 0, { type: 'board', ship: ship.id, count: 6 });
    const told = () => state.corps[0].notices.filter((n) => n.code === 'supplyLow');
    let first = 0;
    for (let i = 0; i < 1500 && !first; i++) {
      step(state);
      if (told().some((n) => n.good !== undefined)) first = state.tick;
    }
    expect(first).toBeGreaterThan(0);
    // The air is still good at that moment, so there is time to do something about it.
    expect(ship.air).toBeGreaterThan(0);
    pass(state, 100);
    expect(new Set(told().map((n) => n.good)).size).toBe(told().length);
    expect(Object.values(viewFor(state, 0).feed).some((n) => n.code === 'supplyLow' && (n.good === 'water' || n.good === 'food'))).toBe(true);
  });
});
