import { CELL, CREDIT, ticks, type MadeGood, type Placed, type RawGood, type Stock } from '../shared';
import { COMPONENTS, POWERWORKS, SMELTER } from '../shared/blueprints';

/**
 * Host-side balance numbers. Numbers a player can look up live in the shared
 * catalogue instead.
 */

// Bots
/** Ticks to pick up or put down a load. */
export const HANDLE = 4;
/** How long a bot keeps what it carries when the way is missing on a ship that is still being built, and how often it looks. */
export const NO_WAY = { most: ticks(20), again: 5 };
/** World units a bot flies outside in a second, on top of the speed of the ship it goes to. */
export const FLIGHT = 9 * CELL;
/** A leg outside is aimed again after this long, because ships move. */
export const LEG = ticks(1.5);
/** What a step in priority is worth against everything else that matters. */
export const RANK = { low: -300, medium: 0, high: 300 } as const;
/** A request that waits gains this much each second, up to a point. */
export const AGEING = { each: 12, most: 420 };
/** After this long, what a room is about to run out of counts like a post that has to be filled. */
export const PATIENCE = ticks(3);
/** Below this share of its store a room is about to run out of energy. */
export const LOW = 0.25;
/** Seconds that a packet of energy is on its way, more or less. What a room uses in that time may be on its way at once. */
export const TRIP = 6;
/** Packets a room may ask for in one go. One hit of a cannon takes four of them out of a shield. */
export const TOGETHER = 4;
/** Operators stay this long after their module last had something to do. */
export const LINGER = ticks(8);
/** Ticks of work for each point of strength a bot gives back to a damaged module, and how many in one go. */
export const MENDING = 2;
export const MENDED_AT_ONCE = 40;
/** A module that was shot away comes back with this share of its strength. */
export const REBUILT = 0.25;

// Building
/** Slower than this a ship counts as stopped, in world units and heading units a second. */
export const STILL = { speed: 600, spin: 900 };
export const MAX_SHIPS = 12;
/** A wreck that somebody took over and then left alone for this long is a wreck again, for anybody to take. */
export const UNATTENDED = ticks(120);
/** All ships of all corporations together, which keeps the host phone quick. */
export const MAX_ROUTE = 16;
export const MAX_TRANSFERS = 8;

// Fighting
/** A ship counts as in a fight this long after someone fired at it. */
export const ENGAGED = ticks(20);
/** Defending ships answer whoever fired at their company this recently. */
export const GRUDGE = ticks(30);
/** Nobody can fire at a company without a working command module, nor this long after it has one again. */
export const TRUCE = ticks(60);

/**
 * A company that lost its last ship that flies gets the starting ship again, this
 * much later. Each time after that it waits longer.
 */
export const RELIEF = ticks(75);

// Industry
/** Fabricators keep this many batches of ingredients and finished goods. */
export const BATCHES_KEPT = 2;
/** Drills pause when this many loads already float around their ship that its storage rooms would take. */
export const PILES_KEPT = 24;
/**
 * Loose piles on the whole map. From `crowded` on, goods of a kind that come to rest
 * close to each other lie in one pile. At `most` the two closest ones of a kind join
 * for every new one. Nothing is ever lost.
 */
export const PILES = { crowded: 300, most: 500, near: 6 * CELL };
/** Drills reach this far to either side of straight ahead, as a cosine. */
export const DRILL_ARC = 0.17;

// Flight
/** Close enough to a rock or a target to start work, in world units, units a second and heading units. */
export const ARRIVE = { near: 700, slow: 500, turned: 900 };
/** A place it was sent to counts as reached this near, this slow and this well turned: a third of a cell and 2 degrees. */
export const REST = { near: 350, slow: 100, turned: 364, spin: 270 };
/** Points on the way are only passed, no further off than this. */
export const PASS = { near: 4 * CELL, missed: 12 * CELL };
/** Up to this far a ship keeps its heading unless it is told another. */
export const SLIDE = 18 * CELL;
/**
 * A ship that has not got this far for this long, while something is in its
 * way, gives up on its order. So does one that lies still for even longer
 * short of its place.
 */
export const HELD = { wait: ticks(12), far: 3 * CELL, still: ticks(20) };

// World
export const DEPOT = { x: 0, y: 0, radius: 22 * CELL, safe: 100 * CELL };
export const FOG_TILE = 50 * CELL;

// Exchange
export const START_CASH = 1000 * CREDIT;
export const PRACTICE_CASH = 600 * CREDIT;
/** One allowance per corporation, shared across all exchange stations, including goods on the way. */
export const DEPOT_CAPACITY = 2000;
/** One allowance per player. The Courier takes its share out of this. */
export const START_CARGO: Stock = { steel: 80, wire: 20, polymer: 10, wafer: 8 };
/** Enough to fit one drill if the miner is lost. No additional starting goods. */
export const COURIER_CARGO: Stock = { steel: 12, wire: 6 };
/** The practice game: its safe zone is small, and the target waits outside it. */
export const PRACTICE_ZONE = 40 * CELL;
export const PRACTICE_RANGE = 85 * CELL;
/** The same for the lesson: a drill, a Fabricator I and some corridor to reach it. */
export const PRACTICE_CARGO: Stock = { steel: 48, wire: 20 };

// Rocks. Radius in cells, share of ore cells, and what the ore is.
export interface HomeRock {
  ore: Partial<Record<RawGood, number>>;
  radius: number;
  share: number;
  /** From the middle of the zone. */
  far: number;
  /** Bare rock around all of the ore, in cells. */
  shell?: number;
}
/** Rocks around every start. The same for everyone. */
const FIRST_HOME: readonly HomeRock[] = [
  // Iron and carbon together, so that the first stop is enough for steel.
  { ore: { iron: 3, carbon: 1 }, radius: 7.5, share: 0.44, far: 34 * CELL },
  { ore: { carbon: 1 }, radius: 6.5, share: 0.42, far: 44 * CELL },
  { ore: { copper: 2, silica: 3 }, radius: 7, share: 0.42, far: 54 * CELL },
  { ore: { iron: 3, carbon: 2 }, radius: 6.5, share: 0.38, far: 68 * CELL },
  { ore: { ice: 1 }, radius: 4.5, share: 0.4, far: 60 * CELL },
  { ore: { silica: 1, copper: 1 }, radius: 6, share: 0.36, far: 80 * CELL },
];
export interface Field {
  ore: Partial<Record<RawGood, number>>;
  rocks: number;
  radius: [number, number];
  share: number;
  /** Distance from the middle of the belt, as a share of its radius. */
  ring: [number, number];
  /** Bare rock around all of the ore, in cells. */
  shell?: number;
}
/** Rich regions. Every match has each of them `copies` times, scaled with the table. */
const FIELDS: readonly Field[] = [
  { ore: { iron: 5, carbon: 2 }, rocks: 7, radius: [7, 12], share: 0.42, ring: [0.68, 0.9] },
  { ore: { copper: 5, silica: 3 }, rocks: 7, radius: [6, 11], share: 0.42, ring: [0.68, 0.9] },
  { ore: { carbon: 4, silica: 3, ice: 1 }, rocks: 7, radius: [6, 11], share: 0.4, ring: [0.62, 0.88] },
  { ore: { ice: 5, copper: 1 }, rocks: 5, radius: [5, 9], share: 0.4, ring: [0.3, 0.55] },
  { ore: { iron: 3, copper: 2, silica: 2, carbon: 2 }, rocks: 6, radius: [5, 9], share: 0.34, ring: [0.2, 0.42] },
];
/** Neutral factories. What they begin with is all they ever get. `recipes` go to the fabricators of the ship in turn. */
export interface FirmPlan {
  name: string;
  modules: readonly Placed[];
  recipes: readonly MadeGood[];
  /** What it can change over to when that pays more. */
  makes: readonly MadeGood[];
  cargo: Stock;
  /** At their station. */
  stock: Stock;
  cash: number;
  capacity: number;
}
/** Those of a match. How many of them there are depends on how many companies play. */
export interface Firms {
  plans: readonly FirmPlan[];
  count: (seats: number) => number;
}
export const FIRMS: Firms = {
  plans: [
    {
      name: SMELTER.name,
      modules: SMELTER.modules,
      recipes: ['steel', 'wire', 'wafer'],
      makes: ['steel', 'wire', 'wafer', 'polymer', 'coolant'],
      cargo: { iron: 30, copper: 20, silica: 20, carbon: 20 },
      stock: {},
      cash: 900 * CREDIT,
      capacity: 240,
    },
    {
      name: COMPONENTS.name,
      modules: COMPONENTS.modules,
      recipes: ['control', 'motor'],
      makes: ['control', 'motor', 'battery', 'exchanger'],
      cargo: { steel: 20, wire: 30, wafer: 20, polymer: 10 },
      stock: {},
      cash: 900 * CREDIT,
      capacity: 240,
    },
    {
      name: POWERWORKS.name,
      modules: POWERWORKS.modules,
      recipes: ['truss', 'powerAssembly'],
      makes: ['truss', 'exchanger', 'powerAssembly', 'radar'],
      cargo: { steel: 20, polymer: 10, wire: 20, control: 8, stellium: 4 },
      stock: {},
      cash: 1200 * CREDIT,
      capacity: 240,
    },
  ],
  count: (seats) => Math.min(3, Math.max(1, seats)),
};
/**
 * What a new match is laid out from. Nothing reads it later on: the size of the belt, the zones and
 * the rocks are part of the match, so one that is running keeps those it began with.
 */
export interface MapPlan {
  radius: number;
  /** Distance of the starts from the middle. */
  ring: number;
  /** Radius of the protected zone around a start. */
  zone: number;
  home: readonly HomeRock[];
  fields: readonly Field[];
  /** Room between a protected area and every rock but those of a start. These rocks keep it for good, whatever pushes them. */
  off?: number;
  /** Two stations opposite each other on a ring, in place of one in the middle. */
  stations?: {
    ring: number;
    safe: number;
    /** By the number of companies: how far round from the first start the first station is, as a part of a full turn. */
    turn: readonly number[];
  };
  /** The rich ground in the middle, without a station. `rare`: rocks with stellium there for each one outside. */
  middle?: { reach: number; fields: readonly Omit<Field, 'ring'>[]; rare: number };
  /** It stands right in the middle, solid as far as `radius`, and its bolts go as far as `reach`. */
  quasar?: { radius: number; reach: number };
  /** Bare rock around stellium, in cells, also around the kind that drifts in later. */
  shells?: { rare: number };
  /** Neutral factories beside the stations. */
  firms?: Firms;
  /** Layouts are compared by the shared ore this near to each start. Without it, by all of it. */
  near?: number;
  /** Ground everybody wants, between each start and its neighbours, beside the way to the depot. */
  between?: {
    /** For every start: those on one side of it, and those on the other. */
    rocks: readonly [readonly Omit<HomeRock, 'far'>[], readonly Omit<HomeRock, 'far'>[]];
    /** How far apart the rocks of a group lie. */
    wide: number;
    /** From a start to the middle of a group, beside the way to a station on that side. */
    first?: number;
    /** With one station in the middle: from the straight way to it to the middle of a group, and at least this far out. */
    beside?: number;
    out?: number;
    /**
     * Other ore for these rocks, in the order of `rocks`, so that starts beside each other have different things to
     * spare: the first list for the first start, and so on round the belt. Every rock keeps its place, its size
     * and what it is worth, so dearer ore means less of it. Without it every start has the same.
     */
    mixes?: readonly (readonly Partial<Record<RawGood, number>>[])[];
  };
}
/**
 * From the border of a protected area to the nearest edge of a rock from outside: the longest reach of a
 * drill and half of a large ship, so that nobody digs out there from where they cannot be shot at.
 */
export const KEEP_OFF = 40 * CELL;
/** The practice game, and every match that began before the belt got smaller. */
export const FIRST_MAP: MapPlan = { radius: 1000 * CELL, ring: 600 * CELL, zone: 110 * CELL, home: FIRST_HOME, fields: FIELDS };
/** Rocks around every start in the smaller belt: enough for a first factory and a radar, not for the project. */
const HOME: readonly HomeRock[] = [
  { ore: { iron: 3, carbon: 1 }, radius: 5.8, share: 0.41, far: 30 * CELL },
  { ore: { carbon: 3, ice: 1 }, radius: 4.6, share: 0.4, far: 40 * CELL },
  { ore: { copper: 2, silica: 3 }, radius: 5.2, share: 0.42, far: 48 * CELL },
];
/** Bare rock around ore, in cells: the better the ore, the more of it. */
const SHELL = { carbon: 1, copper: 2, rich: 3, rare: 4 };
/**
 * Basic ore outside, where the companies start, and the best ground in the middle, around the quasar, open to everyone.
 * Two stations stand opposite each other on a ring between the two. They are turned so that the way to the nearest one is
 * as equal as it can be: the same for two and for four companies, and not for the other numbers.
 */
export const MAP: MapPlan = {
  radius: 750 * CELL,
  ring: 540 * CELL,
  zone: 75 * CELL,
  home: HOME,
  fields: [
    { ore: { iron: 5, carbon: 2 }, rocks: 7, radius: [7, 12], share: 0.42, ring: [0.5, 0.88] },
    { ore: { carbon: 4, silica: 3, ice: 1 }, rocks: 7, radius: [6, 11], share: 0.4, ring: [0.5, 0.88], shell: SHELL.carbon },
    { ore: { ice: 5, copper: 1 }, rocks: 5, radius: [5, 9], share: 0.4, ring: [0.45, 0.85] },
    { ore: { copper: 5, silica: 3 }, rocks: 5, radius: [5, 8], share: 0.4, ring: [0.5, 0.85], shell: SHELL.copper },
  ],
  off: KEEP_OFF,
  near: 350 * CELL,
  stations: { ring: 270 * CELL, safe: 50 * CELL, turn: [0, 1 / 6, 1 / 4, 0, 3 / 8, 0, 0, 0, 1 / 16] },
  middle: {
    reach: 150 * CELL,
    rare: 0.65,
    fields: [
      { ore: { copper: 5, silica: 3, stellium: 1 }, rocks: 4, radius: [7, 10], share: 0.52, shell: SHELL.rich },
      { ore: { copper: 3, silica: 3, stellium: 1 }, rocks: 4, radius: [7, 10], share: 0.52, shell: SHELL.rich },
    ],
  },
  // As far as the rich ground, and not as far as the stations.
  quasar: { radius: 12 * CELL, reach: 150 * CELL },
  shells: { rare: SHELL.rare },
  firms: FIRMS,
  // What used to lie in the zones, now on both sides of the way in from each start.
  between: {
    rocks: [
      [
        { ore: { iron: 3, carbon: 1 }, radius: 7.5, share: 0.44 },
        { ore: { carbon: 1 }, radius: 5, share: 0.42 },
      ],
      [
        { ore: { copper: 1, silica: 1 }, radius: 7.2, share: 0.44, shell: SHELL.copper },
        { ore: { carbon: 1, ice: 1 }, radius: 5.2, share: 0.44 },
      ],
    ],
    wide: 34 * CELL,
    first: 170 * CELL,
  },
};
/** Bolts from the quasar in a second, and what one does to the room it strikes. */
export const BOLT = { rate: 14, damage: 55 };
/** Shields are manned and filled this far before the first bolt can come. */
export const BRACE = 45 * CELL;
/** Stellium lies on its own, in the middle of ordinary rock. */
export const RARE = { rocks: 6, radius: [6, 8] as [number, number], share: 0.12, ring: [0.45, 0.85] as [number, number] };
export const WRECKS: readonly Stock[] = [
  { steel: 40, control: 12, motor: 8 },
  { steel: 30, wire: 24, battery: 8 },
  { steel: 30, polymer: 24, exchanger: 6 },
  { steel: 40, truss: 12, control: 8 },
];
export const ARRIVALS = {
  wait: ticks(240),
  /** World units a second when it comes in. It slows down by itself and stays. */
  fast: 26 * CELL,
  radius: 8,
  share: 0.62,
  kinds: ['iron', 'carbon', 'silica', 'copper', 'ice', 'stellium'] as RawGood[],
};

// Market traders. They start with real stock and money, and get no more.
export const MAKERS: readonly { name: string; cash: number; capacity: number; spread: number; stock: Stock }[] = [
  {
    name: 'Orrin Ore & Supply',
    cash: 4500 * CREDIT,
    capacity: 1400,
    spread: 0.06,
    stock: {
      iron: 220,
      copper: 180,
      silica: 180,
      ice: 90,
      carbon: 180,
      stellium: 12,
      steel: 30,
      wire: 30,
      coolant: 40,
      polymer: 40,
      wafer: 30,
    },
  },
  {
    name: 'Tallow Parts Exchange',
    cash: 4500 * CREDIT,
    capacity: 900,
    spread: 0.08,
    stock: {
      steel: 20,
      wire: 20,
      polymer: 30,
      wafer: 20,
      truss: 14,
      control: 24,
      motor: 18,
      battery: 14,
      radar: 8,
      exchanger: 14,
      powerAssembly: 8,
    },
  },
];
/**
 * Two that buy to sell again, each in its own way. One reckons what a good is worth from what goes into it at the prices of
 * the moment. The other buys what an announced contract will want.
 */
export const QUANTS: readonly { name: string; cash: number; capacity: number; margin: number; style: 'recipes' | 'contracts' }[] = [
  { name: 'Pike & Daughters', cash: 1200 * CREDIT, capacity: 240, margin: 0.12, style: 'recipes' },
  { name: 'Halden Futures', cash: 1200 * CREDIT, capacity: 240, margin: 0.12, style: 'contracts' },
];
/** Funded outside demand. The first three are the same in every match, so players can plan. */
export const CONTRACTS = {
  opening: [
    { good: 'steel', n: 80, over: 1.6, opens: ticks(300) },
    { good: 'control', n: 40, over: 1.55, opens: ticks(840) },
    { good: 'battery', n: 28, over: 1.55, opens: ticks(1440) },
  ] as { good: MadeGood; n: number; over: number; opens: number }[],
  notice: ticks(120),
  open: ticks(840),
  wait: ticks(480),
  kinds: [
    { good: 'steel', n: 80 },
    { good: 'wire', n: 100 },
    { good: 'polymer', n: 80 },
    { good: 'wafer', n: 70 },
    { good: 'control', n: 36 },
    { good: 'truss', n: 36 },
    { good: 'motor', n: 26 },
    { good: 'battery', n: 28 },
  ] as { good: MadeGood; n: number }[],
};

/** Bump with any change that makes the same commands lead to another match. */
export { RULES_VERSION } from '../shared';
