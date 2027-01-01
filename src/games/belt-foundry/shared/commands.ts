import type { AutomationPlan } from './automation';
import { FABRICATED, GOODS, RAW, isGood, type FabGood, type Good, type Stock } from './goods';
import type { Blueprint, DesignPart, Placed } from './layout';
import { isModuleType } from './modules';
import { GRID_MAX, GRID_MIN, TURN, type ModuleId, type OrderId, type RockId, type ShipId } from './units';

export type SaleLevel = [cents: number, units: number];
export type Side = 'buy' | 'sell';
export const ORDER_KINDS = ['market', 'limit', 'stop', 'stopLimit'] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];

/** How much a module matters when bots choose what to do next. */
export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const STANCES = ['hold', 'defend', 'attack'] as const;
/**
 * What guns do by themselves. Hold never fires. Defend answers attackers.
 * Attack fires on any rival in range. An order to attack is something else: it
 * names one module, and the guns fire at nothing else until that is gone.
 */
export type Stance = (typeof STANCES)[number];

/**
 * Everything a player can ask for. Ships, modules, rocks and orders go by the
 * numbers in the view. The host decides every outcome and answers each command
 * with one receipt.
 *
 * `queue: true` adds a waypoint after the current route. `false` replaces it.
 * `'first'` puts it ahead of the route, which stays in its order behind it.
 */
export type Command =
  /** Fly there. Null as heading keeps the direction of travel. */
  | { type: 'move'; ship: ShipId; x: number; y: number; heading: number | null; queue: boolean }
  /** Fly up to a rock and stay with it until nothing is left that its drills can reach. */
  | { type: 'mine'; ship: ShipId; rock: RockId; queue: boolean | 'first' }
  /** Fly to a free spot where bots can cross to a station. Null takes the nearest.
   * A purchase pins the trip to a paid pickup and requires an idle route. */
  | { type: 'visitDepot'; ship: ShipId; station: number | null; queue: boolean; purchase?: OrderId }
  | { type: 'undoWaypoint'; ship: ShipId }
  /** Clears the route and comes to rest. */
  | { type: 'stop'; ship: ShipId }
  | { type: 'rename'; ship: ShipId; name: string }
  | { type: 'setPriority'; ship: ShipId; module: ModuleId; priority: Priority }
  | { type: 'setActive'; ship: ShipId; module: ModuleId; on: boolean }
  /**
   * What a fabricator makes. `limit` stops it once the ship has that many, null
   * for no limit. Another recipe cancels the running batch at once and gives its
   * ingredients back.
   */
  | { type: 'setRecipe'; ship: ShipId; module: ModuleId; good: FabGood | null; limit: number | null }
  /** The construction job of a ship. Only the host computes the bill and picks the machines. Earlier screens
   * and hosts name a fabricator, which decides nothing any more. */
  | { type: 'queueParts'; ship: ShipId; module?: ModuleId; action: 'start' | 'pause' | 'resume' | 'cancel' }
  /** Make additional units, or keep a stock level on this ship. */
  | { type: 'produce'; ship: ShipId; good: FabGood; kind: 'make' | 'maintain'; qty: number }
  | { type: 'productionOrder'; ship: ShipId; order: number; action: 'pause' | 'resume' | 'cancel' }
  | { type: 'automate'; ship: ShipId; plan: AutomationPlan }
  | { type: 'automationJob'; ship: ShipId; job: number; action: 'pause' | 'resume' | 'cancel' | 'up' | 'down' }
  | { type: 'automationJob'; ship: ShipId; job: number; action: 'quantity'; qty: number }
  | { type: 'setFabAuto'; ship: ShipId; module: ModuleId; on: boolean }
  | { type: 'setSharing'; ship: ShipId; on: boolean }
  /** Goods a storage room takes. Null for everything. Bots move out what no longer belongs. */
  | { type: 'setStorage'; ship: ShipId; module: ModuleId; allow: Good[] | null }
  /** Bots bring what comes aboard to this storage room first. What lies elsewhere stays there. */
  | { type: 'setFirst'; ship: ShipId; module: ModuleId; on: boolean }
  /** Whether bots bring in loose goods that float near this ship. */
  | { type: 'setCollect'; ship: ShipId; on: boolean }
  /** Bots carry these goods between two of your ships, or a ship and the station it is at, while both are in reach. */
  | { type: 'transfer'; from: ShipId | 'depot'; to: ShipId | 'depot'; goods: Stock }
  /** Reserve exactly these loads, all at the named exchange or none. */
  | { type: 'unload'; station: number; loads: { ship: ShipId; goods: Stock }[] }
  /** Manually fetch existing stock. Never buy anything or fly the ship. */
  | { type: 'pickup'; station: number; ship: ShipId; good: Good; qty: number }
  /** Route uncollected and future paid fills. Null stops pickup alone. */
  | { type: 'routePurchase'; order: OrderId; ship: ShipId | null }
  | { type: 'collectPurchases'; station: number; ship: ShipId; lines: { order: OrderId; fill: number; trip: number; qty: number }[] }
  /** Sell qty units together on delivery. The other qty - aboard units must already be at this depot. */
  | { type: 'sellCargo'; station: number; ship: ShipId; good: Good; qty: number; aboard: number; limit: number | null; stop: number | null }
  /** A single checked dispatch. Each good has its own cancellable delivery and protected sweep. */
  | { type: 'sellHold'; station: number; ship: ShipId; lines: { good: Good; keep: number; bids: SaleLevel[] }[] }
  | { type: 'cancelTransfer'; transfer: number }
  /** Drops cargo outside, where anyone can collect it. */
  | { type: 'jettison'; ship: ShipId; goods: Stock }
  /**
   * The whole design a ship should have. Modules keep their `id`, new ones have
   * null, and installed ones that are not listed are taken apart. The ship has to
   * be still. Everything whose materials are on board happens at once, the rest
   * waits as ghosts until bots have brought what is missing.
   */
  | { type: 'refit'; ship: ShipId; modules: DesignPart[] }
  /** Remove this owned hull and drop the physical materials. Never inferred from an empty refit. */
  | { type: 'scrapShip'; ship: ShipId }
  /** Sends a bot of the ship into a wreck with a working airlock. The first one that gets in has it. Null calls it off. */
  | { type: 'claim'; ship: ShipId; rock: RockId | null }
  /** Forgets everything a refit has not done yet. Materials already brought float free. */
  | { type: 'cancelRefit'; ship: ShipId }
  /**
   * Lays out a new ship or station within bot range of one of your ships. Bots
   * carry the materials over from ships and the depot nearby. `x`, `y` is where
   * the middle of the design goes.
   */
  | {
      type: 'buildShip';
      near: ShipId;
      x: number;
      y: number;
      heading: number;
      blueprint: Blueprint;
    }
  /** Spends goods that lie at one station on more storage space, which counts for all of them. */
  | { type: 'expandDepot'; station: number }
  | { type: 'setStance'; ship: ShipId; stance: Stance }
  /**
   * Close to range and fire at one module of a rival ship in sight. The order
   * ends when the module is gone. What the ship did before waits for `resumeRoute`.
   * A `move` during the attack only takes the helm.
   */
  | { type: 'attack'; ship: ShipId; target: ShipId; module: ModuleId }
  /** Chase the target again after a Move during the attack. */
  | { type: 'pursue'; ship: ShipId }
  /** Drops the target. The plan from before the attack stays paused. */
  | { type: 'endAttack'; ship: ShipId }
  /** Takes up the plan from before the attack, once that is over. */
  | { type: 'resumeRoute'; ship: ShipId }
  | {
      type: 'placeOrder';
      /** Ordinary buy tickets pin a ship or explicitly choose depot storage.
       * Older commands and procurement orders omit this field. */
      destination?: ShipId | null;
      kind: OrderKind;
      side: Side;
      good: Good;
      /** Goods are sold where they lie, and bought where they are to be picked up. */
      station: number;
      qty: number;
      /**
       * The worst price per unit you accept, in cents. Needed for limit and stop
       * limit orders. Must be null for market and stop orders, which take any price.
       */
      limit: number | null;
      /** Trade price that wakes a stop order. Null for market and limit orders. */
      stop: number | null;
      /** The most a market or stop buy may cost in total. Null allows all free cash. */
      maxSpend: number | null;
    }
  | { type: 'cancelOrder'; order: OrderId }
  // --- Only in a colony match ---
  /**
   * So many people come from the station that the ship is at, each to a free bed that they can reach. Nobody is aboard
   * before they really are. 0 calls back those who have not left the station.
   */
  | { type: 'board'; ship: ShipId; count: number }
  /**
   * People get off at the colony, which pays each of them as they arrive. Null for everybody aboard. `least` is the
   * lowest base fare in cents to take. Those it does not pay that much for go back to their beds. An empty list calls everybody back.
   */
  | { type: 'disembark'; ship: ShipId; people: number[] | null; least: number | null }
  /**
   * Bots carry goods between the ship and the colony it is at. Each load is paid for when it is handed over, at the
   * price of that moment. They stop when that is worse than `limit`, in cents for a unit. Null takes any price.
   */
  | { type: 'deal'; ship: ShipId; side: Side; good: Good; qty: number; limit: number | null }
  /** People who are left in a wreck or outside near the ship come over, as far as there are free beds. */
  | { type: 'rescue'; ship: ShipId; rock: RockId | null }
  /** Only the host, and only once the time is up: the same match goes on for 20 more minutes. */
  | { type: 'extend' }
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
/** More than any ship has beds for. */
const MAX_PEOPLE = 400;
const MAX_PRICE = 100_000_000;
const MAX_COORDINATE = 10_000_000;
export const MAX_NAME = 24;
export const MAX_BLUEPRINT = 400;

type Fields = Record<string, unknown>;
const whole = (v: unknown, low: number, high: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= low && v <= high;
const id = (v: unknown) => whole(v, 0, 1_000_000_000);
const station = (v: unknown) => whole(v, 0, 63);
const flag = (v: unknown) => typeof v === 'boolean';
const orNull = (v: unknown, check: (v: unknown) => boolean) => v === null || check(v);
const record = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown, max: number, check: (v: unknown) => boolean) =>
  Array.isArray(v) && v.length > 0 && v.length <= max && v.every(check);
const unique = (v: unknown) => new Set(v as unknown[]).size === (v as unknown[]).length;
const name = (v: unknown) =>
  typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= MAX_NAME && !/[\p{Cc}<>]/u.test(v);
const stock = (v: unknown): v is Stock =>
  record(v) && Object.entries(v).every(([good, n]) => isGood(good) && whole(n, 1, MAX_QTY));
function saleLine(v: unknown) {
  if (!record(v) || Object.keys(v).length !== 3 || !isGood(v.good) || !id(v.keep) || !Array.isArray(v.bids) || !v.bids.length) return false;
  let previous = MAX_PRICE + 1, total = 0;
  for (const level of v.bids) {
    if (!Array.isArray(level) || level.length !== 2 || !whole(level[0], 1, previous - 1) ||
        !whole(level[1], 1, MAX_QTY - total)) return false;
    previous = level[0];
    total += level[1];
  }
  return true;
}
const spot = (v: Fields) =>
  isModuleType(v.type) &&
  whole(v.x, GRID_MIN, GRID_MAX) &&
  whole(v.y, GRID_MIN, GRID_MAX) &&
  whole(v.rot, 0, 3);
const placed = (v: unknown): v is Placed => record(v) && spot(v) && Object.keys(v).length === 4;
const designed = (v: unknown): v is DesignPart =>
  record(v) && spot(v) && orNull(v.id, id) && Object.keys(v).length === 5;
const design = (v: unknown) => {
  if (!list(v, MAX_BLUEPRINT, designed)) return false;
  const ids = (v as DesignPart[]).flatMap((m) => (m.id === null ? [] : [m.id]));
  return unique(ids);
};
const blueprint = (v: unknown): v is Blueprint =>
  record(v) && name(v.name) && list(v.modules, MAX_BLUEPRINT, placed) && Object.keys(v).length === 2;
const place = (v: unknown) => whole(v, -MAX_COORDINATE, MAX_COORDINATE);
const heading = (v: unknown) => whole(v, 0, TURN - 1);
const end = (v: unknown) => v === 'depot' || id(v);
const price = (v: unknown) => orNull(v, (n) => whole(n, 1, MAX_PRICE));
const load = (v: unknown) => record(v) && Object.keys(v).length === 2 && id(v.ship) && stock(v.goods) && Object.keys(v.goods).length > 0;

type Checks = {
  [T in CommandType]: {
    [K in Exclude<keyof Extract<Command, { type: T }>, 'type' | (T extends 'placeOrder' ? 'destination' : T extends 'visitDepot' ? 'purchase' : T extends 'queueParts' ? 'module' : never)>]: (v: unknown) => boolean;
  };
};
const oneOf = (values: readonly unknown[]) => (v: unknown) => values.includes(v);
const endpoint = (v: unknown) => record(v) && Object.keys(v).length === 1 &&
  (Object.hasOwn(v, 'station') ? station(v.station) : Object.hasOwn(v, 'ship') && id(v.ship));
function automationPlan(v: unknown) {
  if (!record(v) || !Object.hasOwn(v, 'kind')) return false;
  const fields = (...names: string[]) => Object.keys(v).length === names.length + 1 && names.every(k => Object.hasOwn(v, k));
  if (v.kind === 'industry') return fields('good', 'target', 'qty') && oneOf(FABRICATED)(v.good) &&
    (v.target === 'make' || v.target === 'maintain') && whole(v.qty, 1, MAX_QTY);
  if (v.kind === 'mine') return oneOf(RAW)(v.ore) && orNull(v.region, id) &&
    (Object.hasOwn(v, 'to') ? fields('ore', 'region', 'to') && orNull(v.to, endpoint) : fields('ore', 'region'));
  return v.kind === 'freight' && fields('good', 'from', 'to', 'minStock', 'minCargo') && isGood(v.good) &&
    endpoint(v.from) && endpoint(v.to) && whole(v.minStock, 0, MAX_QTY) && whole(v.minCargo, 1, MAX_QTY);
}
const checks: Checks = {
  move: { ship: id, x: place, y: place, heading: (v) => orNull(v, heading), queue: flag },
  mine: { ship: id, rock: id, queue: (v) => flag(v) || v === 'first' },
  visitDepot: { ship: id, station: (v) => orNull(v, station), queue: flag },
  undoWaypoint: { ship: id },
  stop: { ship: id },
  rename: { ship: id, name },
  setPriority: { ship: id, module: id, priority: oneOf(PRIORITIES) },
  setActive: { ship: id, module: id, on: flag },
  queueParts: { ship: id, action: oneOf(['start', 'pause', 'resume', 'cancel']) },
  produce: { ship: id, good: oneOf(FABRICATED), kind: oneOf(['make', 'maintain']), qty: v => whole(v, 1, MAX_QTY) },
  productionOrder: { ship: id, order: id, action: oneOf(['pause', 'resume', 'cancel']) },
  automate: { ship: id, plan: automationPlan },
  automationJob: { ship: id, job: id, action: oneOf(['pause', 'resume', 'cancel', 'up', 'down', 'quantity']) },
  setFabAuto: { ship: id, module: id, on: flag },
  setSharing: { ship: id, on: flag },
  setRecipe: {
    ship: id,
    module: id,
    good: (v) => orNull(v, oneOf(FABRICATED)),
    limit: (v) => orNull(v, (n) => whole(n, 1, MAX_QTY)),
  },
  setStorage: {
    ship: id,
    module: id,
    allow: (v) => orNull(v, (goods) => list(goods, GOODS.length, isGood) && unique(goods)),
  },
  setFirst: { ship: id, module: id, on: flag },
  setCollect: { ship: id, on: flag },
  transfer: { from: end, to: end, goods: stock },
  unload: { station, loads: (v) => list(v, 12, load) },
  pickup: { station, ship: id, good: oneOf(GOODS), qty: (v) => whole(v, 1, MAX_QTY) },
  routePurchase: { order: id, ship: (v) => orNull(v, id) },
  collectPurchases: {
    station, ship: id,
    lines: (v) => list(v, 8, (l) => record(l) && Object.keys(l).length === 4 &&
      id(l.order) && id(l.fill) && id(l.trip) && whole(l.qty, 1, MAX_QTY)),
  },
  sellCargo: { station, ship: id, good: oneOf(GOODS), qty: (v) => whole(v, 1, MAX_QTY), aboard: (v) => whole(v, 1, MAX_QTY), limit: price, stop: price },
  sellHold: { station, ship: id, lines: (v) => list(v, GOODS.length, saleLine) },
  cancelTransfer: { transfer: id },
  jettison: { ship: id, goods: stock },
  claim: { ship: id, rock: (v) => orNull(v, id) },
  refit: { ship: id, modules: design },
  scrapShip: { ship: id },
  cancelRefit: { ship: id },
  buildShip: { near: id, x: place, y: place, heading, blueprint },
  expandDepot: { station },
  setStance: { ship: id, stance: oneOf(STANCES) },
  attack: { ship: id, target: id, module: id },
  pursue: { ship: id },
  endAttack: { ship: id },
  resumeRoute: { ship: id },
  placeOrder: {
    kind: oneOf(ORDER_KINDS),
    side: oneOf(['buy', 'sell']),
    good: oneOf(GOODS),
    station,
    qty: (v) => whole(v, 1, MAX_QTY),
    limit: price,
    stop: price,
    maxSpend: (v) => orNull(v, (n) => whole(n, 1, Number.MAX_SAFE_INTEGER)),
  },
  cancelOrder: { order: id },
  board: { ship: id, count: (v) => whole(v, 0, MAX_PEOPLE) },
  disembark: {
    ship: id,
    people: (v) => orNull(v, (all) => Array.isArray(all) && all.length <= MAX_PEOPLE && all.every(id) && unique(all)),
    least: price,
  },
  deal: { ship: id, side: oneOf(['buy', 'sell']), good: oneOf(GOODS), qty: (v) => whole(v, 1, MAX_QTY), limit: price },
  rescue: { ship: id, rock: (v) => orNull(v, id) },
  extend: {},
  concede: {},
  offerDraw: { on: flag },
};

/** Accepts only a complete command with no unknown fields. Everything from another phone passes through here. */
export function parseCommand(value: unknown): Command | null {
  if (!record(value) || typeof value.type !== 'string' || !Object.hasOwn(checks, value.type)) return null;
  const fields = Object.entries(checks[value.type as CommandType]) as [string, (v: unknown) => boolean][];
  if (value.type === 'automationJob' && value.action === 'quantity')
    fields.push(['qty', n => whole(n, 1, MAX_QTY)]);
  if (value.type === 'queueParts' && Object.hasOwn(value, 'module')) fields.push(['module', id]);
  if (value.type === 'visitDepot' && Object.hasOwn(value, 'purchase')) {
    if (value.queue !== false || value.station === null) return null;
    fields.push(['purchase', n => whole(n, 1, 1_000_000_000)]);
  }
  const routed = value.type === 'placeOrder' && Object.hasOwn(value, 'destination');
  if (routed && (value.side !== 'buy' || !orNull(value.destination, id))) return null;
  if (Object.keys(value).length !== fields.length + (routed ? 2 : 1)) return null;
  if (!fields.every(([field, check]) => Object.hasOwn(value, field) && check(value[field]))) return null;
  const c = value as Command;
  if (c.type === 'transfer' && (c.from === c.to || !Object.keys(c.goods).length)) return null;
  if (c.type === 'unload' && !unique(c.loads.map((l) => l.ship))) return null;
  if (c.type === 'collectPurchases' && !unique(c.lines.map((l) => l.fill + '/' + l.trip))) return null;
  if (c.type === 'sellHold' && !unique(c.lines.map(l => l.good))) return null;
  if (c.type === 'sellCargo' && c.aboard > c.qty) return null;
  if (c.type === 'jettison' && !Object.keys(c.goods).length) return null;
  if (c.type === 'placeOrder') {
    const waits = c.kind === 'stop' || c.kind === 'stopLimit';
    const capped = c.kind === 'limit' || c.kind === 'stopLimit';
    if ((c.stop !== null) !== waits || (c.limit !== null) !== capped) return null;
    if (c.maxSpend !== null && (capped || c.side !== 'buy')) return null;
  }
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
