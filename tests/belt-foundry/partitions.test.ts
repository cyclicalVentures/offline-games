import { describe, expect, it, vi } from 'vitest';
import {
  GOODS,
  GRID_MAX,
  GRID_MIN,
  MODULES,
  MODULE_TYPES,
  PRACTICE_STARTER,
  STARTER,
  STEPS,
  cellsOf,
  doorsOf,
  inspect,
  type Good,
  type ModuleDef,
  type Placed,
} from '../../src/games/belt-foundry/shared';
import { FAR, isFloor, walkTo, wayTo } from '../../src/games/belt-foundry/core/floor';
import { cellNumbers, planOf } from '../../src/games/belt-foundry/core/hull';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/first/guard';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { ink } from '../../src/games/belt-foundry/ui/atlas';
import { FLOOR, HALL, STORE } from '../../src/games/belt-foundry/ui/metal';
import { GAP, areasOf, doorway, partitions, type Wall } from '../../src/games/belt-foundry/ui/partitions';
import { hasCutOff, regionsOf } from '../../src/games/belt-foundry/ui/paths';
import { ROOMY } from '../belt-foundry-ui-rooms';
import { Scene, at, UNARMED } from './scene';
import { FIRST_SHIP, FIRST_UNARMED } from './unarmed';

vi.setConfig({ testTimeout: 60_000 });

const defOf = (m: Placed) => MODULES[m.type] as ModuleDef;
/** The same numbers every time. */
function dice(seed: number) {
  let n = seed;
  return (below: number) => {
    n = (Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    return ((n ^ (n >>> 13)) >>> 0) % below;
  };
}
/** Grows a hull piece by piece. With `clash`, pieces may lie on top of each other or apart. */
function scatter(seed: number, clash: boolean): Placed[] {
  const roll = dice(seed);
  const list: Placed[] = [at('corridor', 0, 0)];
  const taken = new Set(['0 0']);
  const cells = (m: Placed) => cellsOf(m).map((c) => c.x + ' ' + c.y);
  const count = 3 + roll(24);
  for (let tries = 0; list.length < count && tries < 900; tries++) {
    const type = roll(3) ? MODULE_TYPES[roll(MODULE_TYPES.length)] : 'corridor';
    const m = at(type, roll(17) - 8, roll(13) - 6, roll(4) as Placed['rot']);
    if (!clash) {
      if (cells(m).some((c) => taken.has(c))) continue;
      if (!cellsOf(m).some((c) => STEPS.some((s) => taken.has(c.x + s.x + ' ' + (c.y + s.y))))) continue;
    }
    list.push(m);
    for (const c of cells(m)) taken.add(c);
  }
  return list;
}
const KNOWN: [string, readonly Placed[]][] = [
  ['starter', STARTER.modules],
  ['unarmed', UNARMED.modules],
  ['practice', PRACTICE_STARTER.modules],
  ['rival guard', GUARD.modules],
  ['test ship', ROOMY],
  // The first generation's shield sits where the current starter carries storage.
  ...GROWTH.map((s, i): [string, Placed[]] => ['rival with ' + s.name, [...FIRST_SHIP.modules, ...GROWTH.slice(0, i + 1).flatMap((g) => g.modules)]]),
];
const TRIES = Array.from({ length: 200 }, (_, i) => i + 1);

/** Whether a wall stands at a point of the line between two cells. */
const solid = (walls: readonly Wall[], x: number, y: number) =>
  walls.some((w) => x >= w.x1 - 1e-6 && x <= w.x2 + 1e-6 && y >= w.y1 - 1e-6 && y <= w.y2 + 1e-6);

function compare(name: string, modules: readonly Placed[]) {
  const doors = doorsOf(modules);
  const walls = partitions(modules);
  const taken = new Map<string, number>();
  modules.forEach((m, i) => cellsOf(m).forEach((c) => taken.set(c.x + ' ' + c.y, i)));
  let joins = 0,
    length = 0;
  for (const [cell, i] of taken) {
    const [x, y] = cell.split(' ').map(Number);
    for (const side of [0, 1] as const) {
      const j = taken.get(x + STEPS[side].x + ' ' + (y + STEPS[side].y));
      const mid = doorway({ x, y, side });
      // Along the wall, from the middle of this edge.
      const point = (d: number) => solid(walls, mid.x + (side ? d : 0), mid.y + (side ? 0 : d));
      // Where drafts lie on top of each other an edge can have two, and the wider one counts.
      const here = doors.filter((d) => {
        const other = doorway(d);
        return other.x === mid.x && other.y === mid.y && d.kind !== 'hatch';
      });
      const door = here.find((d) => d.kind === 'open') ?? here[0];
      const seen = [-0.45, -GAP - 0.02, -GAP + 0.02, 0, GAP - 0.02, GAP + 0.02, 0.45].map(point);
      if (j === undefined || j === i) expect([name, x, y, side, seen]).toEqual([name, x, y, side, seen.map(() => false)]);
      else if (!door) {
        expect([name, x, y, side, seen]).toEqual([name, x, y, side, seen.map(() => true)]);
        length++;
      } else {
        joins++;
        const frame = door.kind === 'door';
        length += frame ? 1 - 2 * GAP : 0;
        expect([name, x, y, side, seen]).toEqual([name, x, y, side, [frame, frame, false, false, false, frame, frame]]);
      }
    }
  }
  // Nothing is drawn anywhere else either, and every join has its gap.
  expect(walls.reduce((n, w) => n + w.x2 - w.x1 + w.y2 - w.y1, 0)).toBeCloseTo(length, 6);
  return { joins, doors: doors.filter((d) => d.kind !== 'hatch').length };
}

describe('walls and doors', () => {
  it('leave a gap exactly where the layout joins two rooms', () => {
    for (const [name, modules] of KNOWN) {
      const { joins, doors } = compare(name, modules);
      expect([name, joins]).toEqual([name, doors]);
      expect(joins).toBeGreaterThan(20);
    }
    let whole = 0;
    for (const seed of TRIES) {
      const modules = scatter(seed, false);
      const { joins, doors } = compare('random ' + seed, modules);
      expect(joins).toBe(doors);
      if (inspect(modules).buildable) whole++;
    }
    // Most of them could never fly. That is the point of a draft.
    expect(whole).toBeLessThan(TRIES.length);
  });
  it('hold for drafts with modules on top of each other or apart', () => {
    for (const seed of TRIES) compare('clash ' + seed, scatter(seed, true));
    expect(partitions([])).toEqual([]);
    // At the very edge of the building area nothing continues on the other side.
    expect(partitions([at('corridor', GRID_MAX, 0), at('plating', GRID_MIN, 1)])).toEqual([]);
  });
  it('stand out from both floors', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => (light(a) + 0.05) / (light(b) + 0.05);
    for (const floor of [HALL, FLOOR]) expect(contrast(floor, ink)).toBeGreaterThan(5);
    // A store is darker than what leads to it, and its walls still show.
    expect(contrast(STORE, ink)).toBeGreaterThan(3);
    expect(contrast(HALL, STORE)).toBeGreaterThan(2);
  });
});

/** Two stretches cross, or touch. */
function meets(w: Wall, ax: number, ay: number, bx: number, by: number) {
  const upright = w.x1 === w.x2;
  const [a, b, line, u, v] = upright ? [ax, bx, w.x1, ay, by] : [ay, by, w.y1, ax, bx];
  if (a === b) return a === line;
  const t = (line - a) / (b - a);
  if (t < 0 || t > 1) return false;
  const p = u + (v - u) * t;
  return upright ? p >= w.y1 && p <= w.y2 : p >= w.x1 && p <= w.x2;
}

describe('real bots', () => {
  it('walk on floor and through doors only, in ships at work', () => {
    const scene = new Scene();
    const cargo = { iron: 80, copper: 60, silica: 40, ice: 20, carbon: 60 };
    const recipes: Good[] = ['steel', 'wire', 'polymer', 'wafer'];
    const ships = [
      scene.ship([...FIRST_UNARMED.modules, ...GROWTH.slice(0, 13).flatMap((s) => s.modules)], { dy: 120, cargo }),
      scene.ship(ROOMY, { dy: -120, cargo }),
      scene.ship(GUARD.modules, { dy: 240, cargo }),
    ];
    for (const hull of ships) {
      hull.parts.filter((p) => p.fab).forEach((p, i) => (p.fab!.good = GOODS.indexOf(recipes[i % 4])));
      for (const p of hull.parts) if (['reactor', 'command', 'cannon', 'plating'].includes(p.type)) p.hp = Math.round(p.hp * 0.6);
    }
    const walls = new Map(ships.map((h) => [h.id, partitions(h.parts)]));
    const seen = new Set<string>();
    let steps = 0;
    for (let i = 0; i < 2500; i++) {
      step(scene.state);
      if (i % 3) continue;
      for (const { place } of Object.values(scene.view().bots)) {
        if (place === 'depot' || !('ship' in place) || !walls.has(place.ship)) continue;
        const key = place.ship + JSON.stringify(place.path);
        if (seen.has(key)) continue;
        seen.add(key);
        const hull = ships.find((h) => h.id === place.ship)!;
        place.path.forEach(([x, y], n) => {
          const [cell] = cellNumbers(at('corridor', Math.floor(x), Math.floor(y)));
          expect([key, n, isFloor(hull, cell)]).toEqual([key, n, true]);
          if (!n) return;
          const [px, py] = place.path[n - 1];
          steps++;
          expect([key, n, walls.get(place.ship)!.filter((w) => meets(w, px, py, x, y))]).toEqual([key, n, []]);
        });
      }
    }
    expect(seen.size).toBeGreaterThan(250);
    expect(steps).toBeGreaterThan(1500);
  });
});

/** A hull the simulation can walk about in, without a match around it. */
const hullFrom = (modules: readonly Placed[]) =>
  ({ parts: modules.map((m, i) => ({ ...m, id: i + 1 })), pivot: { x: 0, y: 0 }, revision: 1 }) as unknown as Hull;

/** The areas say the same as the way every bot would walk from every room to every module. */
function walkable(name: string, modules: readonly Placed[]) {
  const areas = areasOf(modules);
  const hull = hullFrom(modules);
  modules.forEach((to, j) => {
    if (!defOf(to).floor && !defOf(to).energy) {
      expect([name, to.type, areas.some((a) => a.modules.includes(j))]).toEqual([name, to.type, false]);
      return;
    }
    const steps = walkTo(hull, hull.parts[j]);
    modules.forEach((from, i) => {
      if (!defOf(from).floor) return;
      const real = cellNumbers(hull.parts[i]).map((c) => steps[c] < FAR);
      // Every cell of one room is as good as any other.
      expect(new Set(real).size).toBe(1);
      const drawn = areas.some((a) => a.modules.includes(i) && a.modules.includes(j));
      expect([name, i, from.type, j, to.type, drawn]).toEqual([name, i, from.type, j, to.type, real[0]]);
    });
  });
  // Every corridor is in one area only, and the main one is what the builder does not complain about.
  const apart = new Map(inspect(modules).issues.flatMap((e) => (e.code === 'cutOff' || e.code === 'noAccess' || e.code === 'byAirlock' ? [[e.at, e.code]] : [])));
  modules.forEach((m, i) => {
    const mine = areas.filter((a) => a.modules.includes(i));
    const beside = cellsOf(m).some((c) => STEPS.some((s) => modules.some((o, j) => j !== i && o.type === 'corridor' && o.x === c.x + s.x && o.y === c.y + s.y)));
    if (m.type === 'corridor') expect(mine.length).toBe(1);
    if (!defOf(m).floor && !defOf(m).energy) return expect([mine.length, apart.get(i)]).toEqual([0, undefined]);
    expect([name, i, m.type, mine.some((a) => a.main) ? undefined : mine.some((a) => a.outside) ? 'byAirlock' : beside || m.type === 'corridor' ? 'cutOff' : 'noAccess']).toEqual([name, i, m.type, apart.get(i)]);
  });
  // A room has doors to corridors and to nothing else.
  for (const d of doorsOf(modules)) expect([modules[d.a].type, d.kind === 'open']).toEqual(['corridor', modules[d.b].type === 'corridor']);
  overlay(name, modules, hull);
  return areas;
}
/** The tint covers the cells bots from the main part can step on, and stripes all other floor. */
function overlay(name: string, modules: readonly Placed[], hull: Hull) {
  const areas = areasOf(modules);
  const regions = regionsOf({ areas, pieces: [...modules] });
  const colored = new Map<number, boolean>();
  for (const { main, cells } of regions)
    for (const c of cells) {
      const [cell] = cellNumbers(at('corridor', c.x, c.y));
      // No cell has two colors.
      expect([name, cell, colored.has(cell)]).toEqual([name, cell, false]);
      colored.set(cell, main);
    }
  const start = areas.find((a) => a.main)?.modules.find((i) => modules[i].type === 'corridor');
  modules.forEach((m, i) => {
    const { floor, energy } = defOf(m);
    const cells = cellNumbers(hull.parts[i]);
    const reached = start !== undefined && walkTo(hull, hull.parts[i])[cellNumbers(hull.parts[start])[0]] < FAR;
    const want = floor ? reached : energy && !reached ? false : undefined;
    expect([name, i, m.type, cells.map((c) => colored.get(c))]).toEqual([name, i, m.type, cells.map(() => want)]);
  });
  expect(hasCutOff({ areas })).toBe([...colored.values()].includes(false));
}
describe('areas bots can walk about in', () => {
  it('are those of the simulation, for known ships and random drafts', () => {
    for (const [name, modules] of KNOWN) walkable(name, modules);
    for (const seed of TRIES) walkable('random ' + seed, scatter(seed, false));
  });
  it('fall apart where a corridor goes missing', () => {
    expect(areasOf(UNARMED.modules)).toHaveLength(1);
    const cut = UNARMED.modules.filter((m) => m.type !== 'corridor' || m.y || m.x !== -5);
    const areas = walkable('cut', cut);
    expect(areas.filter((a) => a.main)).toHaveLength(1);
    expect(areas.length).toBeGreaterThan(1);
  });
  it('end at armor, and at a machine that lets nobody through', () => {
    const row = (middle: Placed['type']) => [at('quarters', 0, 0), at('corridor', 3, 0), at(middle, 4, 0), at('corridor', 5, 0), at('shield', 6, 0)];
    expect(walkable('hall', row('corridor'))).toHaveLength(1);
    const armor = walkable('armor', row('plating'));
    expect(armor.map((a) => a.modules)).toEqual([
      [0, 1],
      [3, 4],
    ]);
    const machine = walkable('machine', row('radar'));
    // Both sides get at the machine, but nobody gets to the other side.
    expect(machine.map((a) => [a.main, a.modules])).toEqual([
      [true, [0, 1, 2]],
      [false, [2, 3, 4]],
    ]);
  });
  it('leave out every room that only touches another room', () => {
    const row = [at('quarters', 0, 0), at('storage', 3, 0), at('storage', 6, 0), at('thruster', 9, 0)];
    expect(walkable('no door', row).map((a) => [a.main, a.modules])).toEqual([0, 1, 2, 3].map((i) => [false, [i]]));
    // A corridor along the first two gives those a door.
    const areas = walkable('one corridor', [...row, ...[2, 3].map((x) => at('corridor', x, 2))]);
    expect(areas.map((a) => [a.main, a.modules])).toEqual([
      [true, [0, 1, 4, 5]],
      [false, [2]],
      [false, [3]],
    ]);
  });
  it('never lead through a room, not even when that is no longer than the corridor', () => {
    // Two corridors around the corner of a small room, and one bed at each end.
    const modules = [at('quarters', 0, 2), at('corridor', 0, 1), at('corridor', 0, 0), at('corridor', 1, 0), at('airlock', 1, 1, 1), at('corridor', 2, 0), at('corridor', 2, 1), at('storage', 3, 0)];
    for (const list of [modules, ...KNOWN.map(([, m]) => m), ...TRIES.map((seed) => scatter(seed, false))]) {
      const hull = hullFrom(list);
      const { at: under } = planOf(hull);
      for (const to of hull.parts)
        for (const from of hull.parts) {
          if (!defOf(from).floor) continue;
          const way = wayTo(hull, cellNumbers(from)[0], to);
          for (const cell of way ?? []) {
            const part = under.get(cell)!;
            if (part !== from && part !== to) expect(part.type).toBe('corridor');
          }
        }
    }
  });
});
