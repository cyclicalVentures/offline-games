import {
  CELL,
  MODULES,
  boxOf,
  cellOf,
  centreOf,
  cellsOf,
  frontOf,
  isProtected,
  motionOf,
  moduleId,
  toWorld,
  type Cell,
  type ModuleDef,
  type Motion,
  type Placed,
} from '../shared';
import { bag, total, type Bag } from './bag';
import type { Hull, Part, State } from './state';

export const defOf = (part: Part): ModuleDef => MODULES[part.type];
/** Damaged modules keep working until they have lost seven tenths of their strength. */
export const sound = (part: Part) => part.phase === 'built' && part.hp * 10 >= defOf(part).integrity * 3;
export const working = (part: Part) => part.on && sound(part);
/** Gives a ship its orders. */
export const isCommand = (part: Part) => defOf(part).group === 'core' && !!defOf(part).sight;
/** Robots can still walk over a corridor that is waiting to be taken apart. */
export const walkable = (part: Part) => !!defOf(part).walk && part.phase !== 'planned';

/** Cell numbers match module numbers, so a one-cell module and its cell share one. */
const COLUMNS = 64;
/** The next cell to the right, below, to the left or above. -1 past the edge of the grid. */
export function beside(cell: number, direction: number): number {
  const x = cell % COLUMNS;
  if (direction === 0) return x === COLUMNS - 1 ? -1 : cell + 1;
  if (direction === 1) return cell + COLUMNS < COLUMNS * COLUMNS ? cell + COLUMNS : -1;
  if (direction === 2) return x === 0 ? -1 : cell - 1;
  return cell >= COLUMNS ? cell - COLUMNS : -1;
}
export const cellNumbers = (part: Part) => cellsOf(part).map((c) => moduleId(c.x, c.y));
export const asPlaced = ({ type, x, y, rot }: Part): Placed => ({ type, x, y, rot });

/** Lookups worked out from a hull's parts. Rebuilt when `revision` moves. */
export interface Plan {
  revision: number;
  byId: Map<number, Part>;
  /** The part on each cell, whatever its state. */
  at: Map<number, Part>;
  /** Where robots can stand, lowest number first. */
  walk: number[];
  holds: Part[];
  miners: Part[];
  factories: Part[];
  thrusters: Part[];
  /** Cannons and beams. */
  guns: Part[];
  interceptors: Part[];
  shields: Part[];
  /** Distance from the pivot to the farthest corner. */
  radius: number;
  /** The same without plans, which is all that others can see. */
  shell: number;
  /** Half its width when seen from the front. */
  beam: number;
  /** Middles of the finished cells along its edge, seen from the pivot. */
  rim: Cell[];
  access: Map<number, number[]>;
}
const plans = new WeakMap<Hull, Plan>();

export function planOf(hull: Hull): Plan {
  const known = plans.get(hull);
  if (known?.revision === hull.revision) return known;
  const plan: Plan = {
    revision: hull.revision,
    byId: new Map(),
    at: new Map(),
    walk: [],
    holds: [],
    miners: [],
    factories: [],
    thrusters: [],
    guns: [],
    interceptors: [],
    shields: [],
    radius: 0,
    shell: 0,
    beam: 0,
    rim: [],
    access: new Map(),
  };
  for (const part of hull.parts) {
    const def = defOf(part);
    plan.byId.set(part.id, part);
    for (const cell of cellNumbers(part)) plan.at.set(cell, part);
    if (walkable(part)) plan.walk.push(...cellNumbers(part));
    if (part.phase === 'built') {
      if (def.hold) plan.holds.push(part);
      if (def.mining) plan.miners.push(part);
      if (def.factory) plan.factories.push(part);
      if (def.thrust) plan.thrusters.push(part);
      if (def.weapon) (def.weapon.kind === 'interceptor' ? plan.interceptors : plan.guns).push(part);
      if (def.shield) plan.shields.push(part);
    }
    const { x, y, w, h } = boxOf(part);
    for (const cx of [x, x + w])
      for (const cy of [y, y + h]) {
        const dx = cx * CELL - hull.pivot.x,
          dy = cy * CELL - hull.pivot.y;
        const far = Math.ceil(Math.sqrt(dx * dx + dy * dy));
        plan.radius = Math.max(plan.radius, far);
        plan.beam = Math.max(plan.beam, Math.abs(dy));
        if (part.phase !== 'planned') plan.shell = Math.max(plan.shell, far);
      }
  }
  const solid = (cell: number) => (plan.at.get(cell)?.phase ?? 'planned') !== 'planned';
  for (const cell of plan.at.keys())
    if (solid(cell) && [0, 1, 2, 3].some((d) => !solid(beside(cell, d)))) {
      const { x, y } = cellOf(cell);
      plan.rim.push({ x: (x + 0.5) * CELL - hull.pivot.x, y: (y + 0.5) * CELL - hull.pivot.y });
    }
  plan.walk.sort((a, b) => a - b);
  plans.set(hull, plan);
  return plan;
}

/** Call after anything that changes a hull's parts, their phase or where robots can walk. */
export function changed(state: State, hull: Hull) {
  hull.revision++;
  state.topology++;
}

/**
 * Walkway cells of the same hull that touch a part. Plating often sits on the
 * outside, so robots work on it from the nearest walkway instead.
 */
export function accessOf(hull: Hull, part: Part): number[] {
  const plan = planOf(hull);
  let found = plan.access.get(part.id);
  if (!found) {
    const outer = defOf(part).group === 'structure';
    const seen = new Set(cellNumbers(part));
    let ring = [...seen];
    const cells = new Set<number>();
    do {
      const next: number[] = [];
      for (const cell of ring)
        for (let d = 0; d < 4; d++) {
          const to = beside(cell, d);
          const other = plan.at.get(to);
          if (!other || other.phase === 'planned' || seen.has(to)) continue;
          seen.add(to);
          if (walkable(other)) cells.add(to);
          else next.push(to);
        }
      ring = next;
    } while (outer && !cells.size && ring.length);
    found = [...cells].sort((a, b) => a - b);
    plan.access.set(part.id, found);
  }
  return found;
}

/** Internal hull numbers start with the owner. Players only ever see the rest. */
export const HULLS_EACH = 1000;
export const numberOf = (hull: { id: number }) => hull.id % HULLS_EACH;
export const partOf = (hull: Hull, id: number) => planOf(hull).byId.get(id);
export const hullOf = (state: State, id: number) => state.hulls.find((h) => h.id === id);
export const hullsOf = (state: State, owner: number) => state.hulls.filter((h) => h.owner === owner);
export const linksOf = (state: State, hull: Hull) =>
  state.links.filter((l) => l.a.hull === hull.id || l.b.hull === hull.id);

/** Safe from fire and unable to fire, because of where it is or because its company was crippled. */
export const atPeace = (state: State, hull: Hull) =>
  isProtected(state.world, hull) || state.tick < state.corps[hull.owner].truce;
/** A working command module with energy left. One is enough, however many the hull has. */
export const hasCommand = (hull: Hull) => hull.parts.some((p) => isCommand(p) && working(p) && p.energy > 0);
/** Takes orders, or does not only because its owner switched the command module off. */
export const steerable = (hull: Hull) =>
  hull.parts.some((p) => isCommand(p) && sound(p) && (p.energy > 0 || !p.on));

export const holdSpace = (part: Part) => (defOf(part).hold ?? 0) - total(part.hold!);
export function cargoOf(hull: Hull): Bag {
  const sum = bag();
  for (const part of planOf(hull).holds) for (let i = 0; i < sum.length; i++) sum[i] += part.hold![i];
  return sum;
}
export function loadOf(hull: Hull): number {
  let sum = 0;
  for (const part of hull.parts) {
    if (part.hold) sum += total(part.hold);
    if (part.input) sum += total(part.input);
    if (part.output) sum += total(part.output);
  }
  return sum;
}

/** What a hull weighs with everything aboard. Plans weigh nothing. */
export const massOf = (hull: Hull) =>
  hull.parts.reduce((sum, p) => sum + (p.phase === 'planned' ? 0 : defOf(p).mass), loadOf(hull));

const motions = new WeakMap<Hull, { key: string; motion: Motion }>();
/** How the hull handles right now, with the thrusters that have energy. */
export function motionNow(hull: Hull): Motion {
  const plan = planOf(hull);
  const load = loadOf(hull);
  const powered = plan.thrusters.filter((p) => working(p) && p.energy > 0);
  const key = plan.revision + ':' + load + ':' + powered.map((p) => p.id).join();
  const known = motions.get(hull);
  if (known?.key === key) return known.motion;
  const motion = motionOf(
    hull.parts.filter((p) => p.phase !== 'planned' && (!defOf(p).thrust || powered.includes(p))),
    load,
  );
  motions.set(hull, { key, motion });
  return motion;
}

export const partCentre = (hull: Hull, part: Part): Cell => toWorld(hull, hull.pivot, centreOf(part));
/** The middle of the empty cell an airlock opens onto. */
export function doorstep(hull: Hull, airlock: Part): Cell {
  const [front] = frontOf(airlock);
  return toWorld(hull, hull.pivot, { x: (front.x + 0.5) * CELL, y: (front.y + 0.5) * CELL });
}

/** Spreads a whole amount per second evenly over ten ticks, in whole units. */
export const perTick = (perSecond: number, tick: number) =>
  Math.floor((((tick % 10) + 1) * perSecond) / 10) - Math.floor(((tick % 10) * perSecond) / 10);

export function meter(hull: Hull, tick: number, kind: 'delivered' | 'used', amount: number) {
  hull.meter[kind][Math.floor(tick / 10) % 10] += amount;
}
/** Takes energy from a module's own store. False, and nothing taken, when there is not enough. */
export function draw(state: State, hull: Hull, part: Part, amount: number): boolean {
  if (part.energy < amount) return false;
  part.energy -= amount;
  state.ledger.energyUsed += amount;
  meter(hull, state.tick, 'used', amount);
  return true;
}
