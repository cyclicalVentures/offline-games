import { GOODS, MADE, isGood, type Good, type MadeGood, type Stock } from './goods';
import type { Blueprint, Placed } from './layout';
import { isModuleType } from './modules';
import { GRID_MAX, GRID_MIN, TURN, type DepositId, type ModuleId, type OrderId, type ShipId } from './units';

export type Side = 'buy' | 'sell';
export const ORDER_KINDS = ['market', 'limit', 'stop', 'stopLimit'] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];

/** What robots do. Each kind has a default priority that a preset or a player can change. */
export const TASKS = [
  /** Energy packets to modules that are running low. */
  'energy',
  /** Ingredients to factories. */
  'supply',
  /** Finished goods and ore out of small output bins. */
  'clear',
  /** Transfers and stock rules between ships and the depot. */
  'transfer',
  'build',
  'repair',
  /** Steel to cannons and interceptors. */
  'ammo',
  /** Energy packets to capacitors. */
  'charge',
] as const;
export type Task = (typeof TASKS)[number];
/** 1 waits longest, 9 goes first. */
export type Priority = number;
export const PRESETS = ['industrial', 'trading', 'combat'] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_PRIORITIES: Readonly<Record<Preset, Readonly<Record<Task, Priority>>>> = {
  industrial: { energy: 6, supply: 5, clear: 5, transfer: 7, build: 6, repair: 6, ammo: 3, charge: 3 },
  trading: { energy: 6, supply: 4, clear: 4, transfer: 8, build: 5, repair: 6, ammo: 3, charge: 3 },
  combat: { energy: 8, supply: 3, clear: 3, transfer: 5, build: 4, repair: 8, ammo: 8, charge: 7 },
};

export const STANCES = ['hold', 'defend', 'attack'] as const;
/**
 * What guns do by themselves. Hold never fires. Defend answers attackers.
 * Attack fires on any rival in range. An order to attack is something else: it
 * names one module, and the guns fire at nothing else until that is gone.
 */
export type Stance = (typeof STANCES)[number];

export interface MoveTo {
  ship: ShipId;
  x: number;
  y: number;
  /** Final heading. Null keeps the direction of travel. */
  heading: number | null;
}

/**
 * Everything a player can ask for. Ship, deposit and order numbers are the ones
 * in that player's own view. The host decides every outcome and answers each
 * command with one receipt.
 *
 * `queue: true` adds a waypoint after the current route. `false` replaces it.
 */
export type Command =
  /** One order for a ship or a whole formation. Rejected as a unit if any ship cannot take it. */
  | { type: 'move'; moves: MoveTo[]; queue: boolean }
  /** Fly into mining range of ore, a wreck or debris and work it until full or empty. */
  | { type: 'mine'; ship: ShipId; deposit: DepositId; queue: boolean }
  /** Fly to a free spot inside robot range of the depot. */
  | { type: 'visitDepot'; ship: ShipId; queue: boolean }
  /** Pair an airlock with one of your own ships. */
  | { type: 'dock'; ship: ShipId; target: ShipId; queue: boolean }
  /** Robots finish crossing first, then the ships part. */
  | { type: 'undock'; ship: ShipId }
  | { type: 'follow'; ship: ShipId; target: ShipId }
  | { type: 'undoWaypoint'; ship: ShipId }
  /** Clears the route and the mining target. */
  | { type: 'stop'; ship: ShipId }
  | { type: 'rename'; ship: ShipId; name: string }
  /** Null returns the module to its ship's defaults. */
  | { type: 'setPriority'; ship: ShipId; module: ModuleId; priority: Priority | null }
  | { type: 'setPreset'; ship: ShipId; preset: Preset }
  /** Null returns the task to the preset's value. */
  | { type: 'setTaskPriority'; ship: ShipId; task: Task; priority: Priority | null }
  | { type: 'setActive'; ship: ShipId; module: ModuleId; on: boolean }
  /** `limit` pauses the factory once this ship and your depot account hold that many. */
  | { type: 'setRecipe'; ship: ShipId; module: ModuleId; good: MadeGood | null; limit: number | null }
  /**
   * Standing cargo rule. While the depot is in robot range they load up to
   * `min` and unload anything above `max`. `min` is also held back from
   * transfers. Null removes that side.
   */
  | { type: 'setStockRule'; ship: ShipId; good: Good; min: number | null; max: number | null }
  /** Robots carry these amounts between this ship and the depot or a docked ship. */
  | { type: 'transfer'; ship: ShipId; with: ShipId | 'depot'; load: Stock; unload: Stock }
  | { type: 'cancelTransfer'; ship: ShipId; transfer: number }
  /** Drops cargo outside as debris anyone can collect. */
  | { type: 'jettison'; ship: ShipId; stock: Stock }
  /** Plans new modules on an existing hull. Robots bring the parts and install them. */
  | { type: 'build'; ship: ShipId; modules: Placed[] }
  /** Takes modules apart. Their parts return to cargo. */
  | { type: 'remove'; ship: ShipId; modules: ModuleId[] }
  /** Drops planned or unfinished modules. Parts already delivered are carried back. */
  | { type: 'cancelBuild'; ship: ShipId; modules: ModuleId[] }
  /**
   * Starts a new hull against one of the parent's airlocks. `connect` is the
   * index of the blueprint airlock that pairs with it and gets built first.
   */
  | { type: 'buildShip'; parent: ShipId; airlock: ModuleId; blueprint: Blueprint; connect: number }
  /** Spends goods from your depot account on more storage there. */
  | { type: 'expandDepot' }
  | { type: 'setStance'; ships: ShipId[]; stance: Stance }
  /**
   * Close to range and fire at one module of a rival ship in sight. `target`
   * only says which hull it is on. The order ends when the module is gone.
   */
  | { type: 'attack'; ships: ShipId[]; target: ShipId; module: ModuleId }
  | {
      type: 'placeOrder';
      kind: OrderKind;
      side: Side;
      good: Good;
      qty: number;
      /** The worst price per unit you accept, in cents. */
      limit: number;
      /** Trade price that wakes a stop order. Null for market and limit orders. */
      stop: number | null;
      /** Optional ceiling on what a market buy may cost in total. */
      maxSpend: number | null;
    }
  | { type: 'cancelOrder'; order: OrderId }
  /** Leaves the race. Your ships stay where they are. */
  | { type: 'concede' }
  /** The match ends as a draw once every player still racing offers one. */
  | { type: 'offerDraw'; on: boolean };

export type CommandType = Command['type'];

/** Binds one command to a match, a seat and its place in that seat's sequence. */
export interface Envelope {
  match: string;
  seat: number;
  /** 1 for the seat's first command, then up by one. */
  seq: number;
  id: string;
  /** `payloadHash(command)`. A reused id with a different hash is refused. */
  hash: string;
  command: Command;
}

const MAX_QTY = 100_000;
const MAX_PRICE = 100_000_000;
const MAX_COORDINATE = 10_000_000;
export const MAX_NAME = 24;
export const MAX_BLUEPRINT = 400;

type Fields = Record<string, unknown>;
const whole = (v: unknown, low: number, high: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= low && v <= high;
const id = (v: unknown) => whole(v, 0, 1_000_000_000);
const flag = (v: unknown) => typeof v === 'boolean';
const orNull = (v: unknown, check: (v: unknown) => boolean) => v === null || check(v);
const record = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown, max: number, check: (v: unknown) => boolean) =>
  Array.isArray(v) && v.length > 0 && v.length <= max && v.every(check);
const unique = (v: unknown) => new Set(v as unknown[]).size === (v as unknown[]).length;
const priority = (v: unknown) => orNull(v, (p) => whole(p, 1, 9));
const name = (v: unknown) =>
  typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= MAX_NAME && !/[\p{Cc}<>]/u.test(v);
const stock = (v: unknown): v is Stock =>
  record(v) && Object.entries(v).every(([good, n]) => isGood(good) && whole(n, 1, MAX_QTY));
const placed = (v: unknown): v is Placed =>
  record(v) &&
  isModuleType(v.type) &&
  whole(v.x, GRID_MIN, GRID_MAX) &&
  whole(v.y, GRID_MIN, GRID_MAX) &&
  whole(v.rot, 0, 3) &&
  Object.keys(v).length === 4;
const blueprint = (v: unknown): v is Blueprint =>
  record(v) && name(v.name) && list(v.modules, MAX_BLUEPRINT, placed) && Object.keys(v).length === 2;
const moveTo = (v: unknown) =>
  record(v) &&
  id(v.ship) &&
  whole(v.x, -MAX_COORDINATE, MAX_COORDINATE) &&
  whole(v.y, -MAX_COORDINATE, MAX_COORDINATE) &&
  orNull(v.heading, (h) => whole(h, 0, TURN - 1)) &&
  Object.keys(v).length === 4;

type Checks = {
  [T in CommandType]: {
    [K in Exclude<keyof Extract<Command, { type: T }>, 'type'>]: (v: unknown) => boolean;
  };
};
const oneOf = (values: readonly unknown[]) => (v: unknown) => values.includes(v);
const checks: Checks = {
  move: {
    moves: (v) => list(v, 64, moveTo) && unique((v as MoveTo[]).map((m) => m.ship)),
    queue: flag,
  },
  mine: { ship: id, deposit: id, queue: flag },
  visitDepot: { ship: id, queue: flag },
  dock: { ship: id, target: id, queue: flag },
  undock: { ship: id },
  follow: { ship: id, target: id },
  undoWaypoint: { ship: id },
  stop: { ship: id },
  rename: { ship: id, name },
  setPriority: { ship: id, module: id, priority },
  setPreset: { ship: id, preset: oneOf(PRESETS) },
  setTaskPriority: { ship: id, task: oneOf(TASKS), priority },
  setActive: { ship: id, module: id, on: flag },
  setRecipe: {
    ship: id,
    module: id,
    good: (v) => orNull(v, oneOf(MADE)),
    limit: (v) => orNull(v, (n) => whole(n, 1, MAX_QTY)),
  },
  setStockRule: {
    ship: id,
    good: isGood,
    min: (v) => orNull(v, (n) => whole(n, 0, MAX_QTY)),
    max: (v) => orNull(v, (n) => whole(n, 0, MAX_QTY)),
  },
  transfer: { ship: id, with: (v) => v === 'depot' || id(v), load: stock, unload: stock },
  cancelTransfer: { ship: id, transfer: id },
  jettison: { ship: id, stock },
  build: { ship: id, modules: (v) => list(v, MAX_BLUEPRINT, placed) },
  remove: { ship: id, modules: (v) => list(v, MAX_BLUEPRINT, id) && unique(v) },
  cancelBuild: { ship: id, modules: (v) => list(v, MAX_BLUEPRINT, id) && unique(v) },
  buildShip: { parent: id, airlock: id, blueprint, connect: (v) => whole(v, 0, MAX_BLUEPRINT - 1) },
  expandDepot: {},
  setStance: { ships: (v) => list(v, 64, id) && unique(v), stance: oneOf(STANCES) },
  attack: { ships: (v) => list(v, 64, id) && unique(v), target: id, module: id },
  placeOrder: {
    kind: oneOf(ORDER_KINDS),
    side: oneOf(['buy', 'sell']),
    good: oneOf(GOODS),
    qty: (v) => whole(v, 1, MAX_QTY),
    limit: (v) => whole(v, 1, MAX_PRICE),
    stop: (v) => orNull(v, (n) => whole(n, 1, MAX_PRICE)),
    maxSpend: (v) => orNull(v, (n) => whole(n, 1, Number.MAX_SAFE_INTEGER)),
  },
  cancelOrder: { order: id },
  concede: {},
  offerDraw: { on: flag },
};

/** Accepts only a complete command with no unknown fields. Everything from another phone passes through here. */
export function parseCommand(value: unknown): Command | null {
  if (!record(value) || typeof value.type !== 'string' || !Object.hasOwn(checks, value.type)) return null;
  const fields = Object.entries(checks[value.type as CommandType]) as [string, (v: unknown) => boolean][];
  if (Object.keys(value).length !== fields.length + 1) return null;
  if (!fields.every(([field, check]) => Object.hasOwn(value, field) && check(value[field]))) return null;
  const c = value as Command;
  if (c.type === 'setStockRule' && c.min !== null && c.max !== null && c.max < c.min) return null;
  if (c.type === 'transfer' && !Object.keys(c.load).length && !Object.keys(c.unload).length) return null;
  if (c.type === 'placeOrder' && (c.stop !== null) !== (c.kind === 'stop' || c.kind === 'stopLimit'))
    return null;
  if (c.type === 'placeOrder' && c.maxSpend !== null && (c.kind !== 'market' || c.side !== 'buy'))
    return null;
  return c;
}

/** The same command always hashes the same, whatever order its fields were written in. */
export const payloadHash = (command: Command) => hashText(canonical(command));
/** A 64-bit name for a text. It catches mix-ups between friends, not forgery. */
export function hashText(text: string): string {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join() + ']';
  if (!record(value)) return JSON.stringify(value);
  const fields = Object.keys(value).sort();
  return '{' + fields.map((f) => JSON.stringify(f) + ':' + canonical(value[f])).join() + '}';
}
