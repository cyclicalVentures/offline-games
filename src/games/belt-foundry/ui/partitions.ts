import { STEPS, cellsOf, doorsOf, inspect, MODULES, type Door, type ModuleDef, type Placed } from '../shared';
import { index } from './perimeter';

/**
 * Where one module ends and the next begins, and where a bot can step across.
 * Doors come from the layout itself, the same list the simulation walks by, so
 * a gap in a wall is always a real way through. In cells on the hull grid.
 */
export interface Wall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
/** Half of a door. Bots pass its middle, and never step farther to the side than this. */
export const GAP = 0.3;

/** The middle of the edge a door is in. The way through runs along `side`. */
export function doorway({ x, y, side }: Pick<Door, 'x' | 'y' | 'side'>) {
  const step = STEPS[side];
  return { x: x + 0.5 + step.x / 2, y: y + 0.5 + step.y / 2 };
}

export function partitions(modules: readonly Placed[], doors: readonly Door[] = doorsOf(modules)): Wall[] {
  // Later modules win a contested cell, as everywhere else.
  const taken = new Map<number, { x: number; y: number; module: number }>();
  modules.forEach((m, module) => {
    for (const c of cellsOf(m)) taken.set(index(c.x, c.y), { ...c, module });
  });
  // Upright edges by their x, then level ones by their y, each a stretch along the other axis.
  const lines = [new Map<number, [number, number][]>(), new Map<number, [number, number][]>()];
  const openings = new Map<string, number>();
  for (const door of doors) {
    if (door.kind === 'hatch') continue;
    const { x, y } = doorway(door);
    const key = x + ' ' + y;
    openings.set(key, Math.max(openings.get(key) ?? 0, door.kind === 'open' ? 0.5 : GAP));
  }
  for (const { x, y, module } of taken.values()) {
    for (const side of [0, 1] as const) {
      const other = taken.get(index(x + STEPS[side].x, y + STEPS[side].y));
      if (!other || other.module === module) continue;
      const at = doorway({ x, y, side });
      const [line, from] = side ? [at.y, x] : [at.x, y];
      const free = openings.get(at.x + ' ' + at.y);
      const list = lines[side].get(line) ?? [];
      lines[side].set(line, list);
      if (free === undefined) list.push([from, from + 1]);
      else if (free < 0.5) list.push([from, from + 0.5 - free], [from + 0.5 + free, from + 1]);
    }
  }
  const walls: Wall[] = [];
  lines.forEach((map, side) => {
    for (const [line, list] of map) {
      list.sort((a, b) => a[0] - b[0]);
      let [from, to] = list[0] ?? [];
      const add = () => walls.push(side ? { x1: from, y1: line, x2: to, y2: line } : { x1: line, y1: from, x2: line, y2: to });
      for (const [a, b] of list.slice(1)) {
        if (a > to + 1e-9) {
          add();
          from = a;
        }
        to = b;
      }
      if (list.length) add();
    }
  });
  return walls;
}

/** Floor that bots can walk about on without leaving it. */
export interface Area {
  /** The part of the ship its bots live in. */
  main: boolean;
  /** Positions in the list of modules. Machines at its edge belong to it: bots go in, but not through. */
  modules: number[];
}
/**
 * Splits a design into the areas bots can walk about in. A machine between two
 * areas belongs to both, because it lets nobody through. Solid modules with a
 * hatch count as part of the floor they are served from. One without any floor
 * beside it is an area of its own that nobody gets to. Armor is left out.
 */
export function areasOf(modules: readonly Placed[], doors: readonly Door[] = doorsOf(modules)): Area[] {
  const defs = modules.map((m) => MODULES[m.type] as ModuleDef);
  const next = modules.map((): number[] => []);
  for (const { a, b } of doors) {
    next[a].push(b);
    if (defs[b].floor === 'room') next[b].push(a);
  }
  const seen = new Set<number>();
  const areas: Area[] = [];
  const cutOff = new Set(inspect(modules).issues.flatMap(({ code, at }) => (code === 'cutOff' ? [at!] : [])));
  modules.forEach((_, start) => {
    if (defs[start].floor !== 'room' || seen.has(start)) return;
    const group = new Set([start]);
    // Grows while it is walked through.
    for (const i of group) if (defs[i].floor === 'room') for (const j of next[i]) group.add(j);
    for (const i of group) seen.add(i);
    areas.push({ main: !cutOff.has(start), modules: [...group].sort((a, b) => a - b) });
  });
  modules.forEach((_, i) => {
    if (!seen.has(i) && (defs[i].floor || defs[i].energy)) areas.push({ main: false, modules: [i] });
  });
  return areas;
}
