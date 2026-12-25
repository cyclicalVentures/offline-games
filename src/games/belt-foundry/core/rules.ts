import { CELL, CREDIT, ticks, type MadeGood, type RawGood, type Stock } from '../shared';

/**
 * Host-side balance numbers. All of them are first-playtest values. Numbers a
 * player can look up live in the shared catalogue instead.
 */

// Robots
/** Ticks to walk one cell. */
export const WALK = 5;
/** Ticks to pick up or put down a load. Halved beside a powered manipulator. */
export const HANDLE = 5;
/** World units a robot flies outside in one tick. */
export const OUTSIDE = 500;
/** A waiting request gains one priority each time this passes, twice at most. */
export const AGEING = ticks(10);
export const MAX_AGEING = 2;
/** How long a ship waits for its robots before it parts or leaves the depot. */
export const RECALL = ticks(20);

// Fighting
/** Lowest priority of energy and steel for guns and shields while a ship is in a fight. */
export const SUPPORT = 7;
/** A ship counts as in a fight this long after someone fired at it. */
export const ENGAGED = ticks(20);
/** Defending ships answer whoever fired at their company this recently. */
export const GRUDGE = ticks(30);
/** Nobody can fire at a company without a working command module, nor this long after it has one again. */
export const TRUCE = ticks(60);

// Industry
/** Ore an arm holds before robots must clear it. */
export const ORE_BIN = 8;
/** Factories keep this many batches of ingredients and finished goods. */
export const BATCHES_KEPT = 2;
export const RETOOL = ticks(12);
/** Loose cargo is already broken up, so an arm collects it faster than ore. */
export const DEBRIS_SPEED = 3;

// Ships
export const MAX_SHIPS = 24;
export const MAX_ROUTE = 24;
export const MAX_TRANSFERS = 8;
/** Close enough to count as arrived, in world units, units a second and heading units. */
export const ARRIVE = { near: 250, slow: 600, turned: 364 };
/** A ship that touches others and has not got this far for this long gives up on its order. */
export const HELD = { wait: ticks(10), far: 2 * CELL };
/**
 * How hard a ship holds its place while others push it, in world units a second
 * each second. The same for every ship, so weight decides who can move whom.
 */
export const HOLD = 0.6 * CELL;
/** Sight of a hull with no working command module. */
export const BARE_SIGHT = 18 * CELL;

// World
export const MAP_RADIUS = 320 * CELL;
export const HOME_RING = 130 * CELL;
export const HOME_RADIUS = 48 * CELL;
export const DEPOT = { x: 0, y: 0, radius: 14 * CELL, reach: 18 * CELL, safe: 46 * CELL };
export const FOG_TILE = 20 * CELL;

// Exchange
export const START_CASH = 350 * CREDIT;
export const DEPOT_CAPACITY = 180;
/** Aboard every starting ship. Enough for a first refit without buying anything. */
export const START_CARGO: Stock = {
  steel: 19,
  polymer: 4,
  motor: 4,
  control: 6,
  wire: 1,
  battery: 2,
  exchanger: 1,
};
export const EXPANSIONS: readonly { cost: Stock; adds: number }[] = [
  { cost: { steel: 8, polymer: 2 }, adds: 90 },
  { cost: { steel: 12, truss: 3 }, adds: 150 },
  { cost: { steel: 16, truss: 6, control: 2 }, adds: 240 },
];

// Resources. Amounts are for a table of five corporations and scale with the table.
/** Rocks around every start, in units and distance from the middle of the zone. */
export const HOME: readonly { good: RawGood; n: number; far: number }[] = [
  { good: 'iron', n: 40, far: 22 * CELL },
  { good: 'carbon', n: 34, far: 30 * CELL },
  { good: 'copper', n: 26, far: 26 * CELL },
  { good: 'silica', n: 30, far: 32 * CELL },
  { good: 'ice', n: 12, far: 24 * CELL },
];
/** Rich regions, each with two poorer copies elsewhere. */
export const FIELDS: readonly { goods: Stock }[] = [
  { goods: { iron: 300, carbon: 300 } },
  { goods: { copper: 220, silica: 280 } },
  { goods: { ice: 120, carbon: 90, iron: 60 } },
];
export const WRECKS: readonly Stock[] = [
  { steel: 10, control: 4, motor: 3 },
  { steel: 8, wire: 6, battery: 3 },
  { steel: 8, polymer: 6, exchanger: 2 },
  { steel: 12, truss: 3, control: 2 },
];
export const ARRIVALS = {
  wait: ticks(180),
  stay: ticks(330),
  /** World units a second. */
  slow: 1100,
  fast: 2000,
  kinds: [
    { good: 'iron', n: 44 },
    { good: 'carbon', n: 44 },
    { good: 'silica', n: 40 },
    { good: 'copper', n: 36 },
    { good: 'ice', n: 24 },
    { good: 'stellium', n: 8 },
  ] as { good: RawGood; n: number }[],
};

// Market traders. They start with real stock and money, and get no more.
export const MAKERS: readonly { cash: number; capacity: number; spread: number; stock: Stock }[] = [
  {
    cash: 900 * CREDIT,
    capacity: 260,
    spread: 0.06,
    stock: {
      iron: 18,
      copper: 18,
      silica: 18,
      ice: 18,
      carbon: 18,
      stellium: 3,
      steel: 12,
      wire: 12,
      coolant: 12,
      polymer: 12,
      wafer: 12,
    },
  },
  {
    cash: 900 * CREDIT,
    capacity: 160,
    spread: 0.08,
    stock: {
      steel: 8,
      wire: 8,
      polymer: 8,
      wafer: 8,
      truss: 3,
      control: 5,
      motor: 4,
      battery: 3,
      radar: 2,
      exchanger: 3,
    },
  },
];
export const QUANTS: readonly { cash: number; capacity: number; margin: number }[] = [
  { cash: 300 * CREDIT, capacity: 60, margin: 0.12 },
  { cash: 300 * CREDIT, capacity: 60, margin: 0.2 },
];
/** Funded outside demand. The first three are the same in every match, so players can plan. */
export const CONTRACTS = {
  opening: [
    { good: 'steel', n: 24, over: 1.65, opens: ticks(300) },
    { good: 'control', n: 12, over: 1.6, opens: ticks(840) },
    { good: 'battery', n: 8, over: 1.6, opens: ticks(1440) },
  ] as { good: MadeGood; n: number; over: number; opens: number }[],
  notice: ticks(120),
  open: ticks(840),
  wait: ticks(480),
  kinds: [
    { good: 'steel', n: 24 },
    { good: 'wire', n: 30 },
    { good: 'polymer', n: 24 },
    { good: 'wafer', n: 20 },
    { good: 'control', n: 10 },
    { good: 'truss', n: 10 },
    { good: 'motor', n: 7 },
    { good: 'battery', n: 8 },
  ] as { good: MadeGood; n: number }[],
};

/** Bump with any change that makes the same commands lead to another match. */
export const RULES_VERSION = 5;
