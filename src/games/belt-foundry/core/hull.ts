import {
  CELL,
  GRID_MAX,
  GRID_MIN,
  MODULES,
  TICK_RATE,
  cellNumber,
  cellOf,
  cellsOf,
  centreOf,
  choked,
  doorsOf,
  frontOf,
  boxOf,
  handlingOf,
  isBeam,
  isProtected,
  muzzleOf,
  toWorld,
  type Cell,
  type Door,
  type Handling,
  type ModuleDef,
  type ModuleType,
  type Placed,
} from '../shared';
import { KINDS, bag, total, type Bag } from './bag';
import { contents } from './store';
import { recordPower } from './throughput';
import type { Fab, Hull, Part, State } from './state';

export const defOf = (part: { type: Part['type'] }): ModuleDef => MODULES[part.type];
/** Damaged modules keep working until they have lost seven tenths of their strength. */
export const sound = (part: Part) => part.hp * 10 >= defOf(part).integrity * 3;
export const working = (part: Part) => part.on && sound(part);
/** Gives a ship its orders. */
export const isCommand = (part: { type: Part['type'] }) => part.type === 'command';
export const isStructure = (part: { type: Part['type'] }) => defOf(part).group === 'structure';

export const SIZE = GRID_MAX - GRID_MIN + 1;
/** The next cell to the right, below, to the left or above. -1 past the edge of the grid. */
export function beside(cell: number, direction: number): number {
  const x = cell % SIZE;
  if (direction === 0) return x === SIZE - 1 ? -1 : cell + 1;
  if (direction === 1) return cell + SIZE < SIZE * SIZE ? cell + SIZE : -1;
  if (direction === 2) return x === 0 ? -1 : cell - 1;
  return cell >= SIZE ? cell - SIZE : -1;
}
export const cellNumbers = (part: Placed) => cellsOf(part).map((c) => cellNumber(c.x, c.y));
export const asPlaced = ({ type, x, y, rot }: Placed): Placed => ({ type, x, y, rot });

/** Lookups worked out from a hull's parts. Rebuilt when `revision` moves. */
export interface Plan {
  revision: number;
  parts: readonly Part[];
  byId: Map<number, Part>;
  /** The part on each cell. */
  at: Map<number, Part>;
  /** One byte per grid cell that is solid. */
  solid: Uint8Array;
  doors: { a: Part; b: Part; from: number; to: number; kind: Door['kind'] }[];
  stores: Part[];
  drills: Part[];
  fabs: Part[];
  /** Those that can push. The others have something right behind the nozzle. */
  thrusters: Part[];
  choked: Part[];
  reactors: Part[];
  /** Rooms that keep energy for the modules. */
  batteries: Part[];
  quarters: Part[];
  /** Rooms for people: with beds, with something to come for, for air, and to grow food. */
  cabins: Part[];
  services: Part[];
  airs: Part[];
  farms: Part[];
  airlocks: Part[];
  commands: Part[];
  wheels: Part[];
  /** Cannons and beams, light and heavy. */
  guns: Part[];
  interceptors: Part[];
  shields: Part[];
  /** Parts with posts. */
  posts: Part[];
  /** Parts that store energy of their own. */
  powered: Part[];
  /** Distance from the pivot to the farthest corner. */
  radius: number;
  /** How far it reaches ahead of the pivot, and to either side. */
  nose: number;
  beam: number;
  /** Middles of the cells along its edge, in hull points. */
  rim: Cell[];
  /** Everything worked out about how it flies, without cargo and with every thruster running. */
  frame: Handling;
  /** Steps through the hull to a part, by part number. See `floor.ts`. */
  walks: Map<number, Int16Array>;
}
const plans = new WeakMap<Hull, Plan>();

export function planOf(hull: Hull): Plan {
  const known = plans.get(hull);
  if (known?.revision === hull.revision) return known;
  const { parts, pivot } = hull;
  const shut = choked(parts);
  const having = (test: (def: ModuleDef) => unknown) => parts.filter((p) => test(defOf(p)));
  const plan: Plan = {
    revision: hull.revision,
    parts,
    byId: new Map(parts.map((p) => [p.id, p])),
    at: new Map(),
    solid: new Uint8Array(SIZE * SIZE),
    doors: doorsOf(parts).map(({ a, b, x, y, side, kind }) => {
      const from = cellNumber(x, y);
      return { a: parts[a], b: parts[b], from, to: beside(from, side), kind };
    }),
    stores: having((d) => d.storage),
    drills: having((d) => d.drill),
    fabs: having((d) => d.fab),
    thrusters: having((d) => d.thrust).filter((p) => !shut.has(parts.indexOf(p))),
    choked: [...shut].map((i) => parts[i]),
    reactors: having((d) => d.reactor),
    batteries: having((d) => d.battery),
    quarters: having((d) => d.bots),
    cabins: having((d) => d.berths),
    services: having((d) => d.service),
    airs: having((d) => d.air),
    farms: having((d) => d.farm),
    airlocks: parts.filter((p) => p.type === 'airlock'),
    commands: parts.filter(isCommand),
    wheels: having(d => d.gyro),
    guns: having((d) => d.weapon && d.weapon.kind !== 'interceptor'),
    interceptors: having((d) => d.weapon?.kind === 'interceptor'),
    shields: having((d) => d.shield),
    posts: having((d) => d.posts),
    powered: having((d) => d.energy),
    radius: 0,
    nose: 0,
    beam: 0,
    rim: [],
    frame: handlingOf(parts, 0),
    walks: new Map(),
  };
  for (const part of parts) {
    for (const cell of cellNumbers(part)) {
      plan.at.set(cell, part);
      plan.solid[cell] = 1;
    }
    const { x, y, w, h } = boxOf(part);
    for (const cx of [x, x + w])
      for (const cy of [y, y + h]) {
        const dx = cx * CELL - pivot.x,
          dy = cy * CELL - pivot.y;
        plan.radius = Math.max(plan.radius, Math.ceil(Math.sqrt(dx * dx + dy * dy)));
        plan.nose = Math.max(plan.nose, dx);
        plan.beam = Math.max(plan.beam, Math.abs(dy));
      }
  }
  for (const cell of plan.at.keys())
    if ([0, 1, 2, 3].some((d) => !plan.solid[beside(cell, d)])) {
      const { x, y } = cellOf(cell);
      plan.rim.push({ x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
    }
  plans.set(hull, plan);
  return plan;
}

/** Call after anything that changes which parts a hull has or where they are. */
export function changed(hull: Hull) {
  hull.revision++;
}

export const partOf = (hull: Hull, id: number) => planOf(hull).byId.get(id);
export const hullOf = (state: State, id: number) => state.hulls.find((h) => h.id === id);
export const hullsOf = (state: State, owner: number) => state.hulls.filter((h) => h.owner === owner);

/** Safe from fire and unable to fire, because of where it is or because its company was crippled. */
export const atPeace = (state: State, hull: Hull) =>
  isProtected(state.world, hull) || state.tick < state.corps[hull.owner].truce;
/** Has a command module that could give orders, even if nobody sits there or it lacks energy. */
export const steerable = (hull: Hull) => planOf(hull).commands.some(sound);

/** Everything in its storage rooms. */
export function cargoOf(hull: Hull): Bag {
  const sum = bag();
  for (const part of planOf(hull).stores) contents(part, sum);
  return sum;
}
export function loadOf(hull: Hull): number {
  let sum = 0;
  for (const part of hull.parts) {
    if (part.store) for (const stack of part.store) if (stack) sum += stack[1];
    if (part.input) sum += total(part.input);
    if (part.output) sum += total(part.output);
  }
  return sum;
}

export const partCentre = (hull: Hull, part: Placed): Cell => toWorld(hull, hull.pivot, centreOf(part));
/** The middle of the empty cell an airlock opens onto, in the world. */
export function doorstep(hull: Hull, airlock: Part): Cell {
  const [front] = frontOf(airlock);
  return toWorld(hull, hull.pivot, { x: (front.x + 0.5) * CELL, y: (front.y + 0.5) * CELL });
}
/** Where a gun or a drill reaches out from. */
export function muzzle(hull: Pick<Hull, 'x' | 'y' | 'heading' | 'pivot'>, part: Part): Cell {
  const at = muzzleOf(part);
  return toWorld(hull, hull.pivot, { x: at.x * CELL, y: at.y * CELL });
}

/** Takes energy from a module's own store. False, and nothing taken, when there is not enough. */
export function draw(state: State, hull: Hull, part: Part, amount: number): boolean {
  if (part.energy < amount) return false;
  part.energy -= amount;
  state.ledger.energyUsed += amount;
  recordPower(state, hull, 'used', amount);
  hull.used[Math.floor(state.tick / 10) % 10] += amount;
  return true;
}
/** The most energy a part can hold. */
export const energyRoom = (part: Part): number => {
  const { energy, reactor, battery } = defOf(part);
  return energy?.store ?? reactor?.store ?? battery?.store ?? 0;
};
/**
 * What some rooms held up to 0.15, when a packet was 100. In a match from then they keep what they have until it is used,
 * and a packet that was on its way still fits in.
 */
const HELD_BEFORE: Partial<Record<ModuleType, number>> = {
  ...{ command: 300, radar: 200, drill: 300, fab1: 300, fab2: 400 },
  ...{ thruster: 300, mediumThruster: 1500, largeThruster: 3600 },
  ...{ warpCore: 500, manifold: 500, warpGnc: 500 },
  ...{ shield: 800, heavyShield: 2400 },
};
export const mostEnergy = (part: Part) => Math.max(energyRoom(part), HELD_BEFORE[part.type] ?? 0);
/** The least energy with which a gun does anything: one shot, or a moment of a beam. */
export function shotEnergy(type: ModuleType): number {
  const { energy, reload } = MODULES[type].weapon!;
  return isBeam(type) ? Math.ceil(energy / (reload * TICK_RATE)) : energy;
}
/** Draws energy by the second. Fractions add up until they make a whole unit. */
export function sip(state: State, hull: Hull, part: Part, perSecond: number): boolean {
  if (part.energy <= 0) return false;
  part.drain += perSecond / 10;
  const n = Math.min(part.energy, Math.floor(part.drain));
  part.drain -= n;
  return draw(state, hull, part, n);
}

/** Gives a finished part the bins its type needs. */
export const newFab = (good: number | null = null, limit: number | null = null): Fab => ({
  good,
  limit,
  set: good,
  left: 0,
  recent: Array(12).fill(0),
});
export const none: Readonly<Bag> = Array(KINDS).fill(0);
