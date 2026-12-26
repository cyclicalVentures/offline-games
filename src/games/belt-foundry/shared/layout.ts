import { addStock, type Stock } from './goods';
import { ALL_ROUND, CARGO_MASS, MODULES, isProject, type ModuleDef, type ModuleType, type Spot } from './modules';
import { cosine, sine } from './math';
import { bomOf, type ProjectSpec } from './project';
import { CELL, GRID_MAX, GRID_MIN, TURN, cellNumber, type ModuleId, type Rot } from './units';

/** `x` and `y` name the top-left cell after rotation. */
export interface Placed {
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
}
/** One module of a design for a ship that already exists. `id` is null for a new one. */
export interface DesignPart extends Placed {
  id: ModuleId | null;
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
/** The empty cells an airlock, nozzle, drill or gun looks out on. */
export function frontOf(placed: Placed): Cell[] {
  const { x, y, w, h } = boxOf(placed);
  const step = STEPS[placed.rot];
  return cellsOf(placed)
    .filter((c) =>
      step.x > 0 ? c.x === x + w - 1 : step.x < 0 ? c.x === x : step.y > 0 ? c.y === y + h - 1 : c.y === y,
    )
    .map((c) => ({ x: c.x + step.x, y: c.y + step.y }));
}
/**
 * Where a spot inside a module lies on the hull grid once the module is placed
 * and turned. In cells, so the middle of cell (3, 0) is 3.5, 0.5.
 */
export function spotIn({ type, x, y, rot }: Placed, spot: Spot): Cell {
  const { w, h } = MODULES[type];
  if (rot === 0) return { x: x + spot.x, y: y + spot.y };
  if (rot === 1) return { x: x + h - spot.y, y: y + spot.x };
  if (rot === 2) return { x: x + w - spot.x, y: y + h - spot.y };
  return { x: x + spot.y, y: y + w - spot.x };
}

/**
 * Where a drill or gun works from, in cells on the hull grid: the middle of its
 * front, or its own middle if it turns all the way round.
 */
export function muzzleOf(placed: Placed): Cell {
  const { w, h, weapon } = MODULES[placed.type];
  return spotIn(placed, { x: weapon?.arc === ALL_ROUND ? w / 2 : w, y: h / 2 });
}
/** What a gun can hit, or a shield covers. For drawing it, and for the rule itself. */
export interface Reach {
  /** On the hull grid, in cells. */
  from: Cell;
  /** In cells. */
  radius: number;
  /** Which way its middle points, and how far it goes to either side, in heading units on the hull. */
  heading: number;
  arc: number;
}
export function reachOf(placed: Placed): Reach | null {
  const { weapon, shield } = MODULES[placed.type];
  const heading = (placed.rot * TURN) / 4;
  if (weapon) return { from: muzzleOf(placed), radius: weapon.range / CELL, heading, arc: weapon.arc };
  if (!shield) return null;
  const { x, y, w, h } = boxOf(placed);
  return { from: { x: x + w / 2, y: y + h / 2 }, radius: shield.radius / CELL, heading, arc: shield.arc };
}

/**
 * A way through between two modules that touch. Doors place themselves: one for
 * each pair, in the middle of the wall they share. Corridors have none between
 * them, their floor simply joins up.
 */
export interface Door {
  /** Positions in the list of modules. `a` always has floor to walk on. */
  a: number;
  b: number;
  /** The cell on the side of `a`, and the way from there to `b`. */
  x: number;
  y: number;
  side: Rot;
  /**
   * `open`: joined floor without a door. `door`: bots walk through. `hatch`:
   * `b` is solid, so bots hand things in from the cell on the side of `a`.
   */
  kind: 'open' | 'door' | 'hatch';
}
export function doorsOf(modules: readonly Placed[]): Door[] {
  const taken = occupancy(modules);
  const shared = new Map<number, { a: number; b: number; x: number; y: number; side: Rot }[]>();
  modules.forEach((m, i) => {
    const def = MODULES[m.type] as ModuleDef;
    if (def.floor !== 'room') return;
    for (const { x, y } of cellsOf(m))
      STEPS.forEach((step, side) => {
        const j = taken.get(cellNumber(x + step.x, y + step.y));
        if (j === undefined || j === i) return;
        const other = MODULES[modules[j].type] as ModuleDef;
        // Two rooms share one door, so only the first of them lists it.
        if (other.floor === 'room' ? j < i : !other.floor && !other.energy) return;
        const key = i * 1024 + j;
        const edges = shared.get(key) ?? [];
        edges.push({ a: i, b: j, x, y, side: side as Rot });
        shared.set(key, edges);
      });
  });
  return [...shared.values()].map((edges) => {
    const edge = edges[Math.floor((edges.length - 1) / 2)];
    const plain = modules[edge.a].type === 'corridor' && modules[edge.b].type === 'corridor';
    const solid = !(MODULES[modules[edge.b].type] as ModuleDef).floor;
    return { ...edge, kind: plain ? 'open' : solid ? 'hatch' : 'door' };
  });
}

export type LayoutCode =
  /** These keep a design from being applied. */
  | 'overlap'
  | 'outside'
  | 'detached'
  | 'blockedFront'
  | 'noCommand'
  | 'noQuarters'
  | 'noReactor'
  | 'noAirlock'
  /** These are allowed, but part of the ship will not work. */
  | 'noAccess'
  | 'cutOff';
export const LAYOUT_WORDS: Readonly<Record<LayoutCode, string>> = {
  overlap: 'Two modules are in the same place.',
  outside: 'This is outside the building area.',
  detached: 'This is not attached to the rest of the ship.',
  blockedFront: 'Something is in front of it. This side has to face open space.',
  noCommand: 'The ship needs a command module.',
  noQuarters: 'The ship needs quarters for its bots.',
  noReactor: 'The ship needs a reactor.',
  noAirlock: 'The ship needs an airlock.',
  noAccess: 'No room or corridor touches this, so bots cannot reach it.',
  cutOff: 'Bots cannot walk here from the rest of the ship.',
};
const WARNINGS: readonly LayoutCode[] = ['noAccess', 'cutOff'];
export interface LayoutIssue {
  code: LayoutCode;
  /** Position in the list of modules, when one of them is at fault. */
  at?: number;
  fatal: boolean;
}

export interface Layout {
  issues: LayoutIssue[];
  /** Can be applied. */
  buildable: boolean;
  /** Nothing at all is wrong with it. */
  operational: boolean;
  /** Has at least one thruster. Without one it is a station, which is fine. */
  mobile: boolean;
  doors: Door[];
  bounds: Box;
  mass: number;
  bots: number;
  /** Bots needed at posts when everything works at once. */
  posts: number;
  /** Most units it can store. */
  storage: number;
  /** Energy per second: generated, and drawn if everything runs at once. */
  output: number;
  demand: number;
  sight: number;
  bom: Stock;
  handling: Handling;
}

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

/** Which module covers each cell, by `cellNumber`. Later modules win a contested cell. */
export function occupancy(modules: readonly Placed[]): Map<number, number> {
  const taken = new Map<number, number>();
  modules.forEach((m, i) => {
    for (const c of cellsOf(m)) taken.set(cellNumber(c.x, c.y), i);
  });
  return taken;
}

const around = (cells: readonly Cell[]) =>
  cells.flatMap((c) => STEPS.map((s) => cellNumber(c.x + s.x, c.y + s.y)));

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

/** Checks a whole design. The host runs the same check before it accepts one. */
export function inspect(modules: readonly Placed[], project?: Pick<ProjectSpec, 'bom'>): Layout {
  const issues: LayoutIssue[] = [];
  const flag = (code: LayoutCode, at?: number) => {
    const fatal = !WARNINGS.includes(code);
    issues.push(at === undefined ? { code, fatal } : { code, at, fatal });
  };
  const defs = modules.map((m) => MODULES[m.type] as ModuleDef);
  const taken = new Map<number, number>();
  modules.forEach((m, i) => {
    const cells = cellsOf(m);
    if (cells.some((c) => c.x < GRID_MIN || c.y < GRID_MIN || c.x > GRID_MAX || c.y > GRID_MAX))
      flag('outside', i);
    if (cells.some((c) => taken.has(cellNumber(c.x, c.y)))) flag('overlap', i);
    for (const c of cells) if (!taken.has(cellNumber(c.x, c.y))) taken.set(cellNumber(c.x, c.y), i);
  });
  const [, ...loose] = pieces(modules);
  for (const group of loose) for (const i of group) flag('detached', i);
  modules.forEach((m, i) => {
    if (defs[i].open && frontOf(m).some((c) => taken.has(cellNumber(c.x, c.y)))) flag('blockedFront', i);
  });
  if (!modules.some((m) => m.type === 'command')) flag('noCommand');
  if (!defs.some((d) => d.bots)) flag('noQuarters');
  if (!defs.some((d) => d.reactor)) flag('noReactor');
  if (!modules.some((m) => m.type === 'airlock')) flag('noAirlock');

  const doors = doorsOf(modules);
  const next = modules.map((): number[] => []);
  for (const { a, b } of doors) {
    next[a].push(b);
    if (defs[b].floor === 'room') next[b].push(a);
  }
  const rooms = groups(modules.length, (i) => (defs[i].floor === 'room' ? next[i] : [])).filter((g) =>
    g.some((i) => defs[i].floor === 'room'),
  );
  // Bots live in quarters, so whatever they can walk to from there is the main part.
  const main = new Set(rooms.find((g) => g.some((i) => defs[i].bots)) ?? rooms[0] ?? []);
  // A machine between two parts counts for the one that has the bots.
  for (const { a, b } of doors) if (main.has(a) && defs[a].floor === 'room') main.add(b);
  modules.forEach((_, i) => {
    if (main.has(i)) return;
    if (defs[i].floor === 'room') flag('cutOff', i);
    else if (defs[i].floor || defs[i].energy) flag('noAccess', i);
  });

  const total = (read: (def: ModuleDef) => number | undefined) =>
    defs.reduce((sum, def) => sum + (read(def) ?? 0), 0);
  return {
    issues,
    buildable: modules.length > 0 && !issues.some((i) => i.fatal),
    operational: modules.length > 0 && !issues.length,
    mobile: defs.some((d) => d.thrust),
    doors,
    bounds: boundsOf(modules),
    mass: total((d) => d.mass),
    bots: total((d) => d.bots),
    posts: total((d) => d.posts?.length),
    storage: total((d) => d.storage && d.storage.slots * d.storage.size),
    output: total((d) => d.reactor?.output),
    demand: total((d) => d.energy?.use),
    sight: Math.max(0, ...defs.map((d) => d.sight ?? 0)),
    bom: modules.reduce(
      (sum, m) => addStock(sum, project || !isProject(m.type) ? bomOf(m.type, project!) : {}),
      {} as Stock,
    ),
    handling: handlingOf(modules, 0),
  };
}

/** Speed is lost by itself this fast, in seconds, so ships have a top speed and come to rest. */
export const DRAG = 9;
export const SPIN_DRAG = 1.6;
/** No ship is faster than this, in world units a second, or turns faster, in heading units a second. */
export const TOP_SPEED = 26 * CELL;
export const TOP_SPIN = TURN / 5;

export interface Handling {
  /** Everything it weighs, cargo included. */
  mass: number;
  /** Turning resistance, in mass units times cells squared. */
  inertia: number;
  /** Centre of mass, in cells on the hull grid. Cargo is not counted. */
  centre: Cell;
  /** How hard it can speed up each way, in world units a second squared. The hull faces +x. */
  ahead: number;
  astern: number;
  left: number;
  right: number;
  /** Heading units a second squared. */
  turn: number;
  /** Top speed straight ahead, in world units a second. */
  speed: number;
}

/**
 * How a hull flies with the modules that run. Every thruster pushes mostly
 * away from its nozzle and a little every other way, so where they point and
 * where they sit both matter. The flywheels in a command module only turn it.
 */
export function handlingOf(
  modules: readonly Placed[],
  cargo: number,
  runs: (at: number) => boolean = () => true,
): Handling {
  let mass = 0,
    cx = 0,
    cy = 0;
  const boxes = modules.map((m) => {
    const { x, y, w, h } = boxOf(m);
    const weight = MODULES[m.type].mass;
    mass += weight;
    cx += (x + w / 2) * weight;
    cy += (y + h / 2) * weight;
    return { x: x + w / 2, y: y + h / 2, w, h, weight };
  });
  const none = { ahead: 0, astern: 0, left: 0, right: 0, turn: 0, speed: 0 };
  if (!mass) return { mass: cargo * CARGO_MASS, inertia: 1, centre: { x: 0, y: 0 }, ...none };
  cx /= mass;
  cy /= mass;
  let spread = 0;
  for (const b of boxes)
    spread += b.weight * ((b.x - cx) ** 2 + (b.y - cy) ** 2 + (b.w * b.w + b.h * b.h) / 12);
  const all = mass + cargo * CARGO_MASS;
  const inertia = Math.max(1, (spread * all) / mass);
  const push = [0, 0, 0, 0];
  let twist = 0;
  modules.forEach((m, i) => {
    const { thrust, gyro } = MODULES[m.type] as ModuleDef;
    if (gyro && runs(i)) twist += gyro;
    if (!thrust || !runs(i)) return;
    // It pushes the ship the way opposite to its nozzle.
    push[(m.rot + 2) % 4] += thrust.main;
    push[(m.rot + 1) % 4] += thrust.side;
    push[(m.rot + 3) % 4] += thrust.side;
    push[m.rot] += thrust.side;
    const way = STEPS[(m.rot + 2) % 4];
    const rx = boxes[i].x - cx,
      ry = boxes[i].y - cy;
    twist += (Math.abs(rx * way.y - ry * way.x) * thrust.main) / 2 + Math.abs(rx * way.x + ry * way.y) * thrust.side;
  });
  const each = (n: number) => Math.round((n / all) * CELL);
  return {
    mass: all,
    inertia,
    centre: { x: cx, y: cy },
    ahead: each(push[0]),
    right: each(push[1]),
    astern: each(push[2]),
    left: each(push[3]),
    turn: Math.round(((twist / inertia) * TURN) / (2 * 3.141592653589793)),
    speed: Math.min(TOP_SPEED, each(push[0]) * DRAG),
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
/** The point a new hull is held by: the middle of its blueprint. It never moves after that. */
export function pivotOf(modules: readonly Placed[]): Cell {
  const { x, y, w, h } = boundsOf(modules);
  return { x: (x + w / 2) * CELL, y: (y + h / 2) * CELL };
}
