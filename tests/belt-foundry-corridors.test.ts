import { describe, expect, it } from 'vitest';
import {
  GRID_MIN, GRID_MAX, MAX_BLUEPRINT, STARTER, cellsOf, doorsOf, frontOf, hallwaysOf,
  inspect, onGrid, pieces, type ModuleType, type Rot,
} from '../src/games/belt-foundry/shared';
import { connectCorridors } from '../src/games/belt-foundry/ui/corridors';
import { Plan, type Piece } from '../src/games/belt-foundry/ui/plan';

const at = (x: number, y: number, type: ModuleType = 'corridor', rot: Rot = 0): Piece => ({ x, y, type, rot });
const armor = (x: number, y: number) => at(x, y, 'plating');
const point = ({ x, y }: { x: number; y: number }) => x + ',' + y;
const layout = (w: number, h: number, step = 1) =>
  Array.from({ length: w * h }, (_, i) => at((i % w) * step - 24, Math.floor(i / w) * step - 24));

function solve(base: Piece[], original: Piece[] = []) {
  const before = structuredClone(base);
  const result = connectCorridors(base, original);
  expect(result.message).toBe('');
  expect(result.blocked).toEqual([]);
  expect(base).toEqual(before);
  const forbidden = new Set(base.flatMap(p => [...cellsOf(p), ...frontOf(p)]).map(point));
  for (const p of result.added) {
    expect(p).toEqual(at(p.x, p.y));
    expect(onGrid(p.x, p.y) && !forbidden.has(point(p))).toBe(true);
    forbidden.add(point(p));
  }
  const next = [...base, ...result.added];
  expect(next.length).toBeLessThanOrEqual(MAX_BLUEPRINT);
  expect(pieces(next)).toHaveLength(1);
  expect(hallwaysOf(next)).toHaveLength(1);
  expect(inspect(next).issues.filter(i => ['cutOff', 'byAirlock', 'noAccess', 'detached'].includes(i.code))).toEqual([]);
  expect(connectCorridors(next, original).message).toMatch(/Already connected/);
  return result.added;
}

describe('Connect corridors', () => {
  it('distinguishes an empty draft, a solid hull and a fully served ship from a lone room', () => {
    expect(connectCorridors([]).message).toMatch(/Place a room/);
    for (const list of [[armor(0, 0), armor(1, 0)], STARTER.modules, [at(0, 0)]]) {
      expect(connectCorridors(list)).toMatchObject({ added: [], message: 'Already connected.' });
    }
    expect(solve([at(0, 0, 'reactor')])).toHaveLength(1);
    expect(solve([at(0, 0, 'command'), at(2, 0, 'reactor')])).toHaveLength(2);
  });

  it('attaches an entire solid island on one edge without giving armor a door', () => {
    const base = [at(0, 0), armor(1, 0), armor(4, 0), armor(4, 1), at(5, 1, 'wedge')];
    const added = solve(base);
    expect(added).toEqual([at(0, 1), at(1, 1), at(2, 1), at(3, 1)]);
    expect(doorsOf([...base, ...added]).every(d => d.kind === 'open')).toBe(true);
    expect(solve([armor(1, 0), armor(4, 0)])).toHaveLength(2);
  });

  it('joins halls on the same hull without walking through a room with two doors', () => {
    const base = [at(0, 0), at(1, 0, 'command'), at(3, 0)];
    expect(pieces(base)).toHaveLength(1);
    expect(hallwaysOf(base)).toHaveLength(2);
    expect(solve(base)).toEqual([at(0, -1), at(1, -1), at(2, -1), at(3, -1)]);
  });

  it('joins even the airlock-only route and respects every clear cell', () => {
    const base = [at(0, 0), at(1, 0, 'airlock', 3), armor(2, 0), at(3, 0, 'airlock', 3), at(4, 0)];
    expect(inspect(base).issues.some(i => i.code === 'byAirlock')).toBe(true);
    expect(solve(base)).toHaveLength(5);
    const rotated = [at(0, -3), at(0, 0, 'largeThruster', 1), at(1, 9), at(6, 3, 'drill', 2), at(-4, 4, 'cannon', 1)];
    const next = [...rotated, ...solve(rotated)];
    expect(doorsOf(next).some(d => d.b === 1 && d.kind === 'hatch')).toBe(true);
    expect(inspect(next).issues.some(i => i.code === 'blockedFront')).toBe(false);
  });

  it('counts paid tiles once at a shared junction and reuses existing corridors at zero cost', () => {
    const base = [at(0, 0), at(6, 0), at(3, 4)];
    const added = solve(base);
    expect(added).toHaveLength(8);
    expect(added.filter(p => point(p) === '3,0')).toHaveLength(1);
    expect(solve([...base, at(2, 0), at(3, 0), at(4, 0)])).toHaveLength(5);
    const door = [at(0, 1, 'radar'), at(1, 0, 'radar'), at(1, 2, 'radar'), at(2, 1, 'radar')];
    expect(solve(door)).toEqual([at(1, 1)]);
  });

  it('uses a connected set of portals when the nearest side of a room is sealed off', () => {
    const base = [at(0, 0, 'radar'), armor(0, -2), armor(-1, -1), armor(1, -1), at(0, 4, 'radar')];
    expect(solve(base).map(point)).not.toContain('0,-1');
  });

  it('identifies boxed rooms and separate regions without leaving a partial route', () => {
    const trapped = [at(0, 0), at(4, 0, 'radar'), armor(4, 1), armor(4, -1), armor(3, 0), armor(5, 0)];
    expect(connectCorridors(trapped)).toMatchObject({ added: [], blocked: [1], message: expect.stringContaining('1 section boxed') });
    const wall = Array.from({ length: 64 }, (_, i) => armor(0, GRID_MIN + i));
    expect(connectCorridors([at(-1, 0), at(1, 0), ...wall])).toMatchObject({ added: [], message: expect.stringContaining('boxed') });
  });

  it('does not wrap a row at the grid edges, including detached plating', () => {
    expect(solve([at(GRID_MAX, 0), at(GRID_MIN, 1)])).toHaveLength(63);
    expect(solve([at(GRID_MAX, 0), armor(GRID_MIN, 1)])).toHaveLength(63);
  });

  it('rejects overlaps, out-of-grid rooms and obstructed fronts but permits an unchanged old obstruction', () => {
    expect(connectCorridors([at(1, 1), armor(1, 1)]).message).toMatch(/overlap/);
    expect(connectCorridors([at(GRID_MAX, 0, 'reactor')]).message).toMatch(/grid/);
    const old = [at(-1, 0), at(0, 0, 'thruster'), armor(2, 0), at(4, 0)].map((m, id) => ({ ...m, id }));
    expect(connectCorridors(old).message).toMatch(/striped/);
    expect(solve(old, old)).not.toContainEqual(at(3, 0));
  });

  it('stays deterministic on a large scattered layout and refuses to exceed the module limit', () => {
    const scattered = layout(14, 14, 2);
    const added = solve(scattered);
    expect(added).toHaveLength(195);
    expect(connectCorridors(scattered).added).toEqual(added);
    const full = layout(20, 20);
    full[399] = at(18, 18);
    expect(connectCorridors(full)).toMatchObject({ added: [], message: expect.stringContaining('400-module limit') });
  });

  it('preserves IDs, settings and earlier draft edits across a single approval, undo and redo', () => {
    const seed = STARTER.modules.map((m, id) => ({ ...m, id }));
    const plan = new Plan('corridor-test', 0, 'refit', seed);
    const moved = seed.map(m => m.type === 'command' ? { ...m, y: -6 } : m);
    plan.edit(moved);
    const additions = solve(plan.pieces, seed);
    expect(plan.undo).toHaveLength(1);
    expect(plan.change.add).toEqual([]);
    plan.edit([...plan.pieces, ...additions]);
    expect(plan.change).toMatchObject({ remove: [], add: additions, move: [moved.find(m => m.type === 'command')] });
    plan.history(true);
    expect(plan.pieces).toBe(moved);
    plan.history(false);
    expect(plan.pieces).toEqual([...moved, ...additions]);
  });
});
