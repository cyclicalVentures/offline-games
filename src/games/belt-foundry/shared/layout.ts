import { addStock, type Stock } from './goods';
import { ALL_ROUND, CARGO_MASS, MODULES, nozzleLimit, withEngines40, isOld, isProject, type ModuleDef, type ModuleType, type Spot } from './modules';
import { cosine, distance, sine } from './math';
import { bomOf, massOf, type ProjectSpec } from './project';
import { BOT_RANGE, CELL, GRID_MAX, GRID_MIN, TURN, cellNumber, type ModuleId, type Rot } from './units';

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
/** The cells an airlock, nozzle, drill or gun needs empty in front of it, the nearest ones first. */
export function frontOf(placed: Placed): Cell[] {
  const { x, y, w, h } = boxOf(placed);
  const step = STEPS[placed.rot];
  const edge = cellsOf(placed).filter((c) =>
    step.x > 0 ? c.x === x + w - 1 : step.x < 0 ? c.x === x : step.y > 0 ? c.y === y + h - 1 : c.y === y,
  );
  const { clear = 0 } = MODULES[placed.type] as ModuleDef;
  return Array.from({ length: clear }, (_, i) =>
    edge.map((c) => ({ x: c.x + step.x * (i + 1), y: c.y + step.y * (i + 1) })),
  ).flat();
}
/** Which of the cells that a module needs empty have something of the same ship on them. */
export function inTheWay(placed: Placed, taken: ReadonlyMap<number, unknown>): Cell[] {
  return frontOf(placed).filter((c) => taken.has(cellNumber(c.x, c.y)));
}
/** Thrusters with something behind the nozzle, by position in the list. They give no push. */
export function choked(modules: readonly Placed[]): Set<number> {
  const found = new Set<number>();
  if (!modules.some((m) => (MODULES[m.type] as ModuleDef).thrust)) return found;
  const taken = occupancy(modules);
  modules.forEach((m, i) => {
    if ((MODULES[m.type] as ModuleDef).thrust && inTheWay(m, taken).length) found.add(i);
  });
  return found;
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

/** Hallways. Only these let bots through to somewhere else. */
export const isHall = (placed: Pick<Placed, 'type'>) => placed.type === 'corridor';
/**
 * A way through between a corridor and a module that touches it. Doors place
 * themselves: one for each pair, in the middle of the wall they share. Corridors
 * have none between them, their floor simply joins up. Two rooms side by side
 * never have a door, so every way through a ship leads along its corridors.
 */
export interface Door {
  /** Positions in the list of modules. `a` is always a corridor. */
  a: number;
  b: number;
  /** The cell on the side of `a`, and the way from there to `b`. */
  x: number;
  y: number;
  side: Rot;
  /**
   * `open`: joined corridors without a door. `door`: bots walk through. `hatch`:
   * `b` is solid, so bots hand things in from the cell on the side of `a`.
   */
  kind: 'open' | 'door' | 'hatch';
}
export function doorsOf(modules: readonly Placed[]): Door[] {
  const taken = occupancy(modules);
  const shared = new Map<number, { a: number; b: number; x: number; y: number; side: Rot }[]>();
  modules.forEach((m, i) => {
    if (!isHall(m)) return;
    for (const { x, y } of cellsOf(m))
      STEPS.forEach((step, side) => {
        const j = taken.get(cellNumber(x + step.x, y + step.y));
        if (j === undefined || j === i) return;
        const other = MODULES[modules[j].type] as ModuleDef;
        // Two corridors join once, so only the first of them lists it.
        if (isHall(modules[j]) ? j < i : !other.floor && !other.energy) return;
        const key = i * 1024 + j;
        const edges = shared.get(key) ?? [];
        edges.push({ a: i, b: j, x, y, side: side as Rot });
        shared.set(key, edges);
      });
  });
  return [...shared.values()].map((edges) => {
    const edge = edges[Math.floor((edges.length - 1) / 2)];
    const solid = !(MODULES[modules[edge.b].type] as ModuleDef).floor;
    return { ...edge, kind: isHall(modules[edge.b]) ? 'open' : solid ? 'hatch' : 'door' };
  });
}

/** Corridors that hang together, and every module with a door to them. */
export interface Hallway {
  /** Positions in the list of modules. */
  halls: number[];
  /** Everything beside them. A room between two hallways belongs to both, because it lets nobody through. */
  rooms: number[];
  /** The one that leads to the bunks. */
  main: boolean;
  /** Not that one, but bots get from there to here through airlocks. */
  outside: boolean;
}
/** Whether bots get from one hallway to another outside, out of an airlock of the one and in at one of the other. */
function flies(modules: readonly Placed[], a: Hallway, b: Hallway): boolean {
  const locks = (h: Hallway) => h.rooms.filter((i) => modules[i].type === 'airlock');
  return locks(a).some((i) =>
    locks(b).some((j) => {
      const [from] = frontOf(modules[i]),
        [to] = frontOf(modules[j]);
      return i !== j && distance(from.x, from.y, to.x, to.y) * CELL <= BOT_RANGE;
    }),
  );
}
/** Splits a design into hallways, the main one first. Rooms without a door are in none of them. */
export function hallwaysOf(modules: readonly Placed[], doors: readonly Door[] = doorsOf(modules)): Hallway[] {
  const next = modules.map((): number[] => []);
  for (const { a, b, kind } of doors) {
    next[a].push(b);
    if (kind === 'open') next[b].push(a);
  }
  const lead = (h: Hallway) => h.rooms.some((i) => (MODULES[modules[i].type] as ModuleDef).bots);
  const list = groups(modules.length, (i) => next[i].filter((j) => isHall(modules[j])))
    .filter(([i]) => isHall(modules[i]))
    .map((halls): Hallway => ({
      halls: halls.sort((a, b) => a - b),
      rooms: [...new Set(halls.flatMap((i) => next[i].filter((j) => !isHall(modules[j]))))].sort((a, b) => a - b),
      main: false,
      outside: false,
    }));
  // Bots live in quarters, so whatever they can walk to from there is the main part.
  const main = list.find(lead) ?? list[0];
  if (!main) return list;
  main.main = true;
  for (const h of list) if (h !== main) h.outside = flies(modules, main, h);
  return [main, ...list.filter((h) => h !== main)];
}

export type LayoutCode =
  /** These keep a design from being applied. */
  | 'overlap'
  | 'outside'
  | 'detached'
  | 'blockedFront'
  | 'oldRoom'
  | 'noCommand'
  | 'noQuarters'
  | 'noReactor'
  | 'noAirlock'
  /** These are allowed, but part of the ship will not work. */
  | 'noAccess'
  | 'cutOff'
  /** Allowed, and works while the ship is slow. */
  | 'byAirlock';
export const LAYOUT_WORDS: Readonly<Record<LayoutCode, string>> = {
  overlap: 'Two modules are in the same place.',
  outside: 'This is outside the building area.',
  detached: 'This is not attached to the rest of the ship.',
  blockedFront: 'Something of the ship is too close in front of an open side, or behind a thruster.',
  oldRoom: 'This is no longer built in this size.',
  noCommand: 'The ship needs a command module.',
  noQuarters: 'Add a bot bay (Bots → Small Bot Bay or Quarters).',
  noReactor: 'The ship needs a reactor.',
  noAirlock: 'The ship needs an airlock.',
  noAccess: 'No corridor touches this, so bots cannot get in.',
  cutOff: 'No corridor leads here from the rest of the ship.',
  byAirlock: 'No corridor leads here. Bots fly from airlock to airlock, and only while the ship is slow.',
};
const WARNINGS: readonly LayoutCode[] = ['noAccess', 'cutOff', 'byAirlock'];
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

/** Check the intended rooms, including planned replacements. Live bot counts can fall to zero in combat. */
export const hasBotBay = (modules: readonly Placed[]) => modules.some(({ type }) => MODULES[type].bots);

/** Checks a whole design. The host runs the same check before it accepts one. Modules that exist already have an `id`. */
export function inspect(modules: readonly (Placed & { id?: ModuleId | null })[], project?: Pick<ProjectSpec, 'bom' | 'prices'>): Layout {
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
    if (inTheWay(m, taken).length) flag('blockedFront', i);
    if (isOld(m.type) && (m.id ?? null) === null) flag('oldRoom', i);
  });
  if (!modules.some((m) => m.type === 'command')) flag('noCommand');
  if (!hasBotBay(modules)) flag('noQuarters');
  if (!defs.some((d) => d.reactor)) flag('noReactor');
  if (!modules.some((m) => m.type === 'airlock')) flag('noAirlock');

  const doors = doorsOf(modules);
  const hallways = hallwaysOf(modules, doors);
  const [main] = hallways;
  const reached = new Set(main ? [...main.halls, ...main.rooms] : []);
  const others = (outside: boolean) => new Set(hallways.slice(1).flatMap((h) => (h.outside === outside ? [...h.halls, ...h.rooms] : [])));
  const flown = others(true),
    other = others(false);
  modules.forEach((_, i) => {
    if (reached.has(i)) return;
    if (flown.has(i)) flag('byAirlock', i);
    else if (other.has(i)) flag('cutOff', i);
    else if (defs[i].floor || defs[i].energy) flag('noAccess', i);
  });

  const total = (read: (def: ModuleDef) => number | undefined) =>
    defs.reduce((sum, def) => sum + (read(def) ?? 0), 0);
  const handling = handlingOf(modules, 0, undefined, project ? project.prices ?? 0 : undefined);
  return {
    issues,
    buildable: modules.length > 0 && !issues.some((i) => i.fatal),
    operational: modules.length > 0 && !issues.length,
    mobile: defs.some((d) => d.thrust),
    doors,
    bounds: boundsOf(modules),
    mass: handling.mass,
    bots: total((d) => d.bots),
    posts: total((d) => d.posts?.length),
    storage: total((d) => d.storage && d.storage.slots * d.storage.size),
    output: total((d) => d.reactor?.output),
    demand: total((d) => d.energy?.use),
    sight: Math.max(0, ...defs.map((d) => d.sight ?? 0)),
    bom: modules.reduce(
      (sum, m) => addStock(sum, project || !isProject(m.type) ? bomOf(m.type, project) : {}),
      {} as Stock,
    ),
    handling,
  };
}

/**
 * What keeps a design from being applied, if anything does. Ships from before a rule
 * about open sides existed can have modules that break it. Those may stay as they
 * are, so that the rest can still be changed, but nothing new gets in their way.
 * `before` is the ship as it is and as it was planned.
 */
export function objection(
  { issues }: Pick<Layout, 'issues'>,
  design: readonly (Placed & { id?: ModuleId | null })[],
  before: readonly (Placed & { id?: ModuleId | null })[] = [],
): LayoutIssue | undefined {
  let now: Map<number, number>;
  return issues.find(({ code, at, fatal }) => {
    if (!fatal || code !== 'blockedFront' || at === undefined) return fatal;
    const m = design[at];
    if (m.id === undefined || m.id === null) return true;
    if (!before.some((o) => o.id === m.id && o.x === m.x && o.y === m.y && o.rot === m.rot)) return true;
    const old = new Set(before.flatMap((o) => (o.id === m.id ? [] : cellsOf(o).map((c) => cellNumber(c.x, c.y)))));
    return inTheWay(m, (now ??= occupancy(design))).some((c) => !old.has(cellNumber(c.x, c.y)));
  });
}

/**
 * The thin dust of the belt slows ships down. While they are slow it hardly matters, so a ship that pushes no more glides on for
 * a long while and has to brake if it wants to stop. The faster it is, the more every bit of speed costs. So how fast it gets
 * comes from its push, its weight and the energy that its bots bring. There is no other limit.
 * The share of its speed that it loses in a second: a little always, and more for each world unit a second.
 */
const flight39 = { still: 1 / 20, each: 1 / (1100 * CELL) };
export let DRAG = { still: 1 / 80, each: 1 / (2200 * CELL) };
export const replayingFlight39 = () => DRAG === flight39;

/** Old orders, rivals and physics all need the same handling model.
 * Only synchronous journal steps and commands run in this scope. */
export function withFlight39<T>(run: () => T): T {
  const current = DRAG;
  DRAG = flight39;
  try {
    return withEngines40(run);
  } finally {
    DRAG = current;
  }
}

/** The share of its speed that a ship loses in a second at a speed. */
export const dragAt = (speed: number) => DRAG.still + DRAG.each * speed;
/** The speed at which drag takes all of a push. */
export const topSpeed = (push: number) =>
  push > 0 ? Math.round((Math.sqrt(DRAG.still * DRAG.still + 4 * DRAG.each * push) - DRAG.still) / (2 * DRAG.each)) : 0;
/** Rotational damping time in seconds, independent of straight-line drag. */
export const SPIN_DRAG = 20;
/** No ship turns faster than this, in heading units a second. */
export const TOP_SPIN = TURN / 5;

interface Couple<P> {
  a: P;
  b: P;
  /** Shared deflection in heading units, even for different engine sizes. */
  deflection: number;
  force: number;
  torque: number;
}

/**
 * A hull without a working wheel can still turn in place with two actual
 * opposing nozzles. They deliver equal force at the same local angle. Only
 * the separation of their lines of action contributes to that turn.
 * Callers supply usable, clear thrusters only.
 */
export function turnPairs<P extends Placed>(engines: readonly P[], power: (m: P) => number = () => 1) {
  let left: Couple<P> | undefined, right: Couple<P> | undefined;
  for (let i = 0; i < engines.length; i++) for (let j = i + 1; j < engines.length; j++) {
    const a = engines[i], b = engines[j];
    if (Math.abs(a.rot - b.rot) !== 2) continue;
    const first = MODULES[a.type], second = MODULES[b.type];
    const force = Math.min(first.thrust!.main * power(a), second.thrust!.main * power(b));
    if (!force) continue;
    const A = boxOf(a), B = boxOf(b);
    const x = A.x + A.w / 2 - B.x - B.w / 2, y = A.y + A.h / 2 - B.y - B.h / 2;
    const limit = Math.min(nozzleLimit(a.type), nozzleLimit(b.type));
    for (const deflection of [0, -limit, limit]) {
      const angle = ((a.rot + 2) * TURN) / 4 + deflection;
      const torque = force * (x * sine(angle) - y * cosine(angle));
      if (torque > (right?.torque ?? 0)) right = { a, b, force, deflection, torque };
      if (-torque > (left?.torque ?? 0)) left = { a, b, force, deflection, torque: -torque };
    }
  }
  return { left, right };
}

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
  /** Heading units a second squared available both ways with no net translation. */
  turn: number;
  /** Speed straight ahead at which drag takes all of its push, in world units a second. */
  speed: number;
}

/**
 * Rated push with each bell centred. Tilting a burn
 * gives no independent sideways or reverse rating. An obstructed nozzle
 * cannot fire. Reaction wheels contribute only to turning.
 */
export function handlingOf(
  modules: readonly Placed[],
  cargo: number,
  runs: (at: number) => boolean = () => true,
  prices?: number,
): Handling {
  let mass = 0,
    cx = 0,
    cy = 0;
  const boxes = modules.map((m) => {
    const { x, y, w, h } = boxOf(m);
    const weight = massOf(m.type, prices);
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
  let gyros = 0;
  const shut = choked(modules);
  modules.forEach((m, i) => {
    const { thrust, gyro } = MODULES[m.type] as ModuleDef;
    if (replayingFlight39() && m.type === 'command' && runs(i)) gyros += 600;
    if (gyro && runs(i)) gyros += gyro;
    if (!thrust || shut.has(i) || !runs(i)) return;
    // It pushes the ship the way opposite to its nozzle.
    push[(m.rot + 2) % 4] += thrust.main;
  });
  // Use the better sustained rating. The pilot spends wheel authority
  // first and asks the pair for only the difference on a pure turn.
  if (!replayingFlight39()) {
    const pairs = turnPairs(modules.filter((m, i) => MODULES[m.type].thrust && !shut.has(i) && runs(i)));
    gyros = Math.max(gyros, Math.min(pairs.left?.torque ?? 0, pairs.right?.torque ?? 0));
  }
  const each = (n: number) => Math.round((n / all) * CELL);
  return {
    mass: all,
    inertia,
    centre: { x: cx, y: cy },
    ahead: each(push[0]),
    right: each(push[1]),
    astern: each(push[2]),
    left: each(push[3]),
    turn: Math.round(((gyros / inertia) * TURN) / (2 * 3.141592653589793)),
    speed: topSpeed(each(push[0])),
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
