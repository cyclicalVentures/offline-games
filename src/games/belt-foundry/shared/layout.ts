import { addStock, type Stock } from './goods';
import { MODULES, isProject, type ModuleDef, type ModuleType } from './modules';
import { cosine, sine } from './math';
import { bomOf, type ProjectSpec } from './project';
import { CELL, GRID_MAX, GRID_MIN, moduleId, type ModuleId, type Rot } from './units';

/** `x` and `y` name the top-left cell after rotation. */
export interface Placed {
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
}
export interface Blueprint {
  name: string;
  modules: Placed[];
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Cell {
  x: number;
  y: number;
}
/** World position and heading. */
export interface Pose extends Cell {
  heading: number;
}

/** Unit steps for rotations 0 to 3: right, down, left, up. */
export const STEPS: readonly Cell[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

export function boxOf({ type, x, y, rot }: Placed): Box {
  const { w, h } = MODULES[type];
  return rot % 2 ? { x, y, w: h, h: w } : { x, y, w, h };
}
export function cellsOf(placed: Placed): Cell[] {
  const { x, y, w, h } = boxOf(placed);
  return Array.from({ length: w * h }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }));
}
/** The empty cells an airlock, nozzle, arm or gun looks out on. */
export function frontOf(placed: Placed): Cell[] {
  const { x, y, w, h } = boxOf(placed);
  const step = STEPS[placed.rot];
  return cellsOf(placed)
    .filter((c) =>
      step.x > 0 ? c.x === x + w - 1 : step.x < 0 ? c.x === x : step.y > 0 ? c.y === y + h - 1 : c.y === y,
    )
    .map((c) => ({ x: c.x + step.x, y: c.y + step.y }));
}

export type LayoutCode =
  /** These stop construction from starting. */
  | 'overlap'
  | 'outside'
  | 'detached'
  | 'blockedFront'
  /** These stop part of a finished hull from working. */
  | 'noAccess'
  | 'cutOff'
  | 'noCommand'
  | 'noQuarters'
  | 'noReactor'
  | 'noAirlock';
export interface LayoutIssue {
  code: LayoutCode;
  /** Present when one module is at fault. */
  module?: ModuleId;
}

export interface Layout {
  issues: LayoutIssue[];
  /** Nothing overlaps and everything holds together. */
  buildable: boolean;
  /** Has command, quarters, energy, an airlock and a walkway to every working module. */
  operational: boolean;
  /** Has at least one thruster. A hull without one is a station. */
  mobile: boolean;
  bounds: Box;
  mass: number;
  robots: number;
  hold: number;
  /** Energy per second: generated, and drawn if everything runs at once. */
  output: number;
  demand: number;
  sight: number;
  bom: Stock;
}

const FATAL: readonly LayoutCode[] = ['overlap', 'outside', 'detached', 'blockedFront'];
const key = (x: number, y: number) => (y + 64) * 256 + x + 64;

/** Groups of indexes joined by `touches`. Largest group first, then the earliest. */
function groups(count: number, neighbours: (i: number) => Iterable<number>): number[][] {
  const seen = new Uint8Array(count);
  const found: number[][] = [];
  for (let start = 0; start < count; start++) {
    if (seen[start]) continue;
    const group = [start];
    seen[start] = 1;
    for (let at = 0; at < group.length; at++)
      for (const next of neighbours(group[at]))
        if (!seen[next]) {
          seen[next] = 1;
          group.push(next);
        }
    found.push(group);
  }
  return found.sort((a, b) => b.length - a.length);
}

export function boundsOf(modules: readonly Placed[]): Box {
  if (!modules.length) return { x: 0, y: 0, w: 0, h: 0 };
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const m of modules) {
    const b = boxOf(m);
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.w);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Which module covers each cell. Later modules win a contested cell. */
export function occupancy(modules: readonly Placed[]): Map<number, number> {
  const taken = new Map<number, number>();
  modules.forEach((m, i) => {
    for (const c of cellsOf(m)) taken.set(key(c.x, c.y), i);
  });
  return taken;
}

const around = (cells: readonly Cell[]) =>
  cells.flatMap((c) => STEPS.map((s) => key(c.x + s.x, c.y + s.y)));

/** Splits a hull into the pieces that still touch each other. */
export function pieces(modules: readonly Placed[]): number[][] {
  const taken = occupancy(modules);
  return groups(modules.length, function* (i) {
    for (const k of around(cellsOf(modules[i]))) {
      const other = taken.get(k);
      if (other !== undefined && other !== i) yield other;
    }
  });
}

/** Checks a finished layout. The host runs the same check before it accepts a build order. */
export function inspect(modules: readonly Placed[], project?: Pick<ProjectSpec, 'bom'>): Layout {
  const issues: LayoutIssue[] = [];
  const flag = (code: LayoutCode, at?: Placed) =>
    issues.push(at ? { code, module: moduleId(at.x, at.y) } : { code });
  const defs = modules.map((m) => MODULES[m.type] as ModuleDef);
  const taken = new Map<number, number>();
  modules.forEach((m, i) => {
    const cells = cellsOf(m);
    if (cells.some((c) => c.x < GRID_MIN || c.y < GRID_MIN || c.x > GRID_MAX || c.y > GRID_MAX))
      flag('outside', m);
    if (cells.some((c) => taken.has(key(c.x, c.y)))) flag('overlap', m);
    for (const c of cells) if (!taken.has(key(c.x, c.y))) taken.set(key(c.x, c.y), i);
  });
  const [, ...loose] = pieces(modules);
  for (const group of loose) for (const i of group) flag('detached', modules[i]);
  modules.forEach((m, i) => {
    if (defs[i].open && frontOf(m).some((c) => taken.has(key(c.x, c.y)))) flag('blockedFront', m);
  });

  const walkable = modules.flatMap((_, i) => (defs[i].walk ? [i] : []));
  const walkIndex = new Map(walkable.map((i, n) => [i, n]));
  const [main = [], ...cut] = groups(walkable.length, function* (n) {
    for (const k of around(cellsOf(modules[walkable[n]]))) {
      const next = walkIndex.get(taken.get(k) ?? -1);
      if (next !== undefined && next !== n) yield next;
    }
  });
  const reached = new Set(main.map((n) => walkable[n]));
  for (const group of cut) for (const n of group) flag('cutOff', modules[walkable[n]]);
  modules.forEach((m, i) => {
    if (defs[i].group === 'structure') return;
    if (!around(cellsOf(m)).some((k) => reached.has(taken.get(k) ?? -1))) flag('noAccess', m);
  });

  const total = (read: (def: ModuleDef) => number | undefined) =>
    defs.reduce((sum, def) => sum + (read(def) ?? 0), 0);
  if (!defs.some((d) => d.sight && d.group === 'core')) flag('noCommand');
  if (!defs.some((d) => d.robots)) flag('noQuarters');
  if (!defs.some((d) => d.reactor)) flag('noReactor');
  if (!modules.some((m) => m.type === 'airlock')) flag('noAirlock');

  return {
    issues,
    buildable: modules.length > 0 && !issues.some((i) => FATAL.includes(i.code)),
    operational: modules.length > 0 && !issues.length,
    mobile: defs.some((d) => d.thrust),
    bounds: boundsOf(modules),
    mass: total((d) => d.mass),
    robots: total((d) => d.robots),
    hold: total((d) => d.hold),
    output: total((d) => d.reactor?.output),
    demand: total((d) => d.energy?.use),
    sight: Math.max(0, ...defs.map((d) => d.sight ?? 0)),
    bom: modules.reduce(
      (sum, m) => addStock(sum, project || !isProject(m.type) ? bomOf(m.type, project!) : {}),
      {} as Stock,
    ),
  };
}

export interface Motion {
  /** World units a second. */
  speed: number;
  /** World units a second, each second. */
  accel: number;
  brake: number;
  /** Heading units a second. */
  turn: number;
}

/**
 * How a hull handles with these working modules and this much cargo. The hull
 * faces +x, so nozzles facing left push it forward. Every thruster can also
 * angle part of its push, which keeps one-engine ships controllable.
 */
export function motionOf(modules: readonly Placed[], cargo: number): Motion {
  let ahead = 0,
    astern = 0,
    aside = 0,
    mass = cargo,
    cx = 0,
    cy = 0;
  const centres = modules.map((m) => {
    const box = boxOf(m);
    const weight = MODULES[m.type].mass;
    const centre = { x: box.x + box.w / 2, y: box.y + box.h / 2, weight };
    mass += weight;
    cx += centre.x * weight;
    cy += centre.y * weight;
    return centre;
  });
  const hull = mass - cargo;
  if (!hull) return { speed: 0, accel: 0, brake: 0, turn: 0 };
  cx /= hull;
  cy /= hull;
  let spread = 0;
  for (const c of centres) spread += ((c.x - cx) ** 2 + (c.y - cy) ** 2) * c.weight;
  const reach = Math.max(1, Math.sqrt(spread / hull));
  let twist = 0,
    bridge = false;
  modules.forEach((m, i) => {
    const { thrust } = MODULES[m.type];
    if (m.type === 'bridge') bridge = true;
    if (!thrust) return;
    const push = STEPS[(m.rot + 2) % 4];
    if (push.x > 0) ahead += thrust;
    else if (push.x < 0) astern += thrust;
    else aside += thrust;
    const lever = Math.abs((centres[i].x - cx) * push.y - (centres[i].y - cy) * push.x);
    twist += thrust * (1 + lever / reach);
  });
  const drive = (ahead + (astern + aside) * 0.35) / mass;
  const hold = (astern + ahead * 0.6 + aside * 0.35) / mass;
  const spin = (twist * (bridge ? 1.3 : 1)) / (mass * reach);
  return {
    speed: Math.round(Math.min(12, drive * 8) * CELL),
    accel: Math.round(Math.min(4, drive * 1.5) * CELL),
    brake: Math.round(Math.min(4, hold * 1.5) * CELL),
    turn: Math.round(Math.min(24000, spin * 32000)),
  };
}

/**
 * Places a hull point in the world. Hull points use world units, measured from
 * the corner of cell (0, 0). `pivot` is the hull point at the ship's position.
 */
export function toWorld(pose: Pose, pivot: Cell, point: Cell): Cell {
  const cos = cosine(pose.heading),
    sin = sine(pose.heading);
  const dx = point.x - pivot.x,
    dy = point.y - pivot.y;
  return { x: pose.x + dx * cos - dy * sin, y: pose.y + dx * sin + dy * cos };
}
export function toHull(pose: Pose, pivot: Cell, point: Cell): Cell {
  const cos = cosine(pose.heading),
    sin = sine(pose.heading);
  const dx = point.x - pose.x,
    dy = point.y - pose.y;
  return { x: pivot.x + dx * cos + dy * sin, y: pivot.y - dx * sin + dy * cos };
}
/** The middle of a module, in hull points. */
export function centreOf(placed: Placed): Cell {
  const { x, y, w, h } = boxOf(placed);
  return { x: (x + w / 2) * CELL, y: (y + h / 2) * CELL };
}
/** New hulls turn around the middle of their blueprint. */
export function pivotOf(modules: readonly Placed[]): Cell {
  const { x, y, w, h } = boundsOf(modules);
  return { x: (x + w / 2) * CELL, y: (y + h / 2) * CELL };
}
