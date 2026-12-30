import { ROOM_PRICES, type Stock, type Tier } from './goods';
import { CELL, TURN } from './units';

export const GROUPS = [
  'structure',
  'command',
  'bots',
  'power',
  'propulsion',
  'mining',
  'industry',
  'storage',
  'combat',
  'project',
  'living',
] as const;
export type ModuleGroup = (typeof GROUPS)[number];
export type Family = 'Cannons' | 'Beams' | 'Shields' | 'Thrusters' | 'Drills' | 'Reactors' | 'Oxygen' | 'Batteries';
export const GROUP_NAMES: Readonly<Record<ModuleGroup, string>> = {
  structure: 'Structure',
  command: 'Command',
  bots: 'Bots',
  power: 'Power',
  propulsion: 'Propulsion',
  mining: 'Mining',
  industry: 'Industry',
  storage: 'Storage',
  combat: 'Combat',
  project: 'Warp drive',
  living: 'Passengers',
};

/** A place inside a module, in cells from its top left corner at rotation 0. See `spotIn`. */
export interface Spot {
  x: number;
  y: number;
}

/**
 * One buildable module. Every number here is a game balance value. Read it from the catalogue, never copy it.
 */
export interface ModuleDef {
  name: string;
  /** For places where the name does not fit. */
  short?: string;
  about: string;
  group: ModuleGroup;
  /** Modules that come in several sizes stand together in the list of parts. */
  family?: Family;
  size?: 'Light' | 'Heavy' | 'Small' | 'Medium' | 'Large';
  /** Cells along the direction the front faces, then across it. Swapped by odd rotations. */
  w: number;
  h: number;
  /** Materials in the finished module. Project modules read theirs from the match. */
  bom: Stock;
  /** A unit of any cargo weighs `CARGO_MASS`. */
  mass: number;
  integrity: number;
  /**
   * `room`: open floor that bots walk about on. `machine`: they go in to work there.
   * Absent: solid, bots serve it from the corridor beside it. Only corridors lead on.
   */
  floor?: 'room' | 'machine';
  /** Where its operators stand. Each post can hold one bot. */
  posts?: readonly Spot[];
  /** The smallest useful team. By default every post is required together. */
  minimumCrew?: number;
  /**
   * So many cells in front of its front edge must stay empty, over its whole width: before a
   * drill, a gun or an airlock, and behind the nozzle of a thruster. A bigger one needs more.
   */
  clear?: number;
  /** Energy it stores itself, and what it draws each second while working. */
  energy?: { store: number; use: number };
  /** Free energy generated each second, kept as packets for bots to collect. */
  reactor?: { output: number; store: number };
  /** Keeps energy that bots brought from the reactors, for them to take to the modules. It makes none itself. */
  battery?: { store: number };
  /** Bots that live here. */
  bots?: number;
  /** Each slot holds one good. `size` is the most of any good, and food and water take more room, see `stackSize`. */
  storage?: { slots: number; size: number; lift?: Lift };
  /** People who can live here. Each has a bed and a locker with a suit of their own. */
  berths?: number;
  /** What people come here for. */
  service?: Service;
  /** Makes air out of water for this many people. `water` is barrels and `use` energy, for one person: a minute, and a second. */
  air?: { people: number; water: number; use: number };
  /** Grows food out of water. Units a minute at full work. */
  farm?: { food: number; water: number };
  /** Goods that bots keep here for the room to use, and the most of each. Not for fabricators and guns, which have their own. */
  bins?: Stock;
  /** The most of its product that lies here until a bot fetches it. */
  shelf?: Stock;
  fab?: { tier: Tier };
  /** It works with one bot already, and quicker with each more. With half of its crew it is half as fast and takes half the energy. */
  drill?: {
    /** World units from its front edge. */
    range: number;
    /** Ticks that a full crew takes to clear one cell of rock, and to break one ore chunk loose. */
    rock: number;
    ore: number;
    /** Hull HP per second for each bot, on a manual Attack order only. */
    damagePerBot: number;
  };
  /**
   * Rated thrust in mass units times cells a second squared. The pilot
   * can tilt that push. There is no separate sideways motor.
   */
  thrust?: {
    main: number;
    side: 0;
    rampTicks: number;
    /** Degrees either side of centre. */
    tilt: number;
  };
  /** Flywheels that turn the ship without pushing it anywhere. In mass units times cells squared a second squared. */
  gyro?: number;
  sight?: number;
  /** The same while it has no bot or no energy, but is whole and switched on. */
  idleSight?: number;
  weapon?: Weapon;
  /**
   * Stops shots that cross its edge from outside. `arc` is how far it covers to either side of where its
   * front faces, in heading units.
   */
  shield?: { radius: number; arc: number; energyPerDamage: number };
}

/** One lift for all the levels of a storage room. Whoever wants something waits for it, one after the other. */
export interface Lift {
  levels: number;
  /** Seconds for the lowest level, and for each one above it. */
  first: number;
  each: number;
  /** Energy for one ride. */
  energy: number;
}
/** What people use a room for, and how many at a time. Everything here is for one visit of one person. */
export interface Service {
  kind: 'meal' | 'wash' | 'play';
  seconds: number;
  /** What it uses up. Halves are possible: two visits take one barrel. */
  uses: Stock;
  /** Where they stand or sit meanwhile, at rotation 0. As many as can use it at once. */
  places: readonly Spot[];
  /** Where the next ones wait. Nobody waits in a corridor. */
  queue: readonly Spot[];
}

/** Game roles only. Projectiles use steel from the module's own bin, beams use its stored energy. */
export interface Weapon {
  kind: 'projectile' | 'beam' | 'interceptor';
  range: number;
  /** How far it turns to either side of where its front faces, in heading units. Half a turn is all the way round. */
  arc: number;
  /** Of one shot. A beam has no shots: it does this much, and takes `energy`, spread evenly over `reload`. */
  damage: number;
  /** Seconds between shots. */
  reload: number;
  steel: number;
  energy: number;
  /** World units a projectile covers in a second. Beams arrive at once. */
  speed?: number;
  /** Units of steel its bin holds. */
  bin?: number;
}

/** Synchronous replay only. Previous journals used instantaneous throttle
 * and charged the old rates, including in bot power forecasts. */
let oldRates = false;
export const replayingEngines40 = () => oldRates;
export function withEngines40<T>(run: () => T): T {
  const current = oldRates;
  oldRates = true;
  try {
    return run();
  } finally {
    oldRates = current;
  }
}

/** Through 21.43 every nozzle had the same travel. This scope is only
 * used while replaying the old journal, before the first live tick. */
let oldSteering = false;
export const replayingSteering43 = () => oldSteering || oldRates;
export function withSteering43<T>(run: () => T): T {
  const current = oldSteering;
  oldSteering = true;
  try {
    return run();
  } finally {
    oldSteering = current;
  }
}

export const nozzleDegrees = (type: ModuleType) => replayingSteering43() ? 10 : MODULES[type].thrust!.tilt;
export const nozzleLimit = (type: ModuleType) => nozzleDegrees(type) * TURN / 360;

/** Whether a gun shines without a break instead of firing shots. */
export const isBeam = (t: ModuleType) => MODULES[t].weapon?.kind === 'beam';
// Instant contacts share a trace. A drill is never an automatic gun.
export const isRay = (t: ModuleType) => isBeam(t) || !!MODULES[t].drill;
/** From degrees in total to heading units on either side. */
const sweep = (degrees: number) => Math.round((degrees * TURN) / 720);
/** Once round. */
export const ALL_ROUND = TURN / 2;
/** How far a ship sees with nothing better: no command module, or one that is broken or switched off. */
export const BARE_SIGHT = 45 * CELL;

/** What one unit of cargo weighs, next to the masses below. */
export const CARGO_MASS = 0.1;

const cells = (n: number) => n * CELL;
const grid = (xs: readonly number[], ys: readonly number[]): Spot[] =>
  ys.flatMap((y) => xs.map((x) => ({ x, y })));

// A match keeps its room catalogue, including partly damaged guns, wrecks
// and future builds. Use the same selection as massOf, including in the UI.
export const WEAPON_CATALOGUE = 10;
const weaponIntegrity = (current: number, previous: number) =>
  (ROOM_PRICES ?? WEAPON_CATALOGUE) < WEAPON_CATALOGUE ? previous : current;

const catalogue = {
  corridor: {
    name: 'Corridor',
    about: 'The way through the ship. Corridors beside each other join up, and every room beside one gets a door. Rooms have no doors to each other.',
    group: 'structure',
    w: 1,
    h: 1,
    bom: { steel: 2 },
    mass: 2,
    integrity: 60,
    floor: 'room',
  },
  plating: {
    name: 'Armor plating',
    about: 'Solid. Protects what is behind it. Bots cannot walk here.',
    group: 'structure',
    w: 1,
    h: 1,
    bom: { steel: 4 },
    mass: 4,
    integrity: 200,
  },
  wedge: {
    name: 'Angled plating',
    about: 'A lighter corner piece. Solid, like armor plating.',
    group: 'structure',
    w: 1,
    h: 1,
    bom: { steel: 2 },
    mass: 2,
    integrity: 100,
  },
  airlock: {
    name: 'Airlock',
    about: 'The way out. Bots leave here to collect loose ore and to carry goods to other ships and the depot. If no corridor joins two parts of a ship, they fly from an airlock of the one to an airlock of the other.',
    group: 'structure',
    w: 1,
    h: 1,
    bom: { steel: 6, polymer: 2 },
    mass: 4,
    integrity: 100,
    floor: 'room',
    clear: 1,
  },
  command: {
    name: 'Command module',
    about: 'A bot flies the ship from here. With no usable airlock, an exposed edge lets one bot through every 5 seconds. Passengers need an airlock. For precise turns fit a powered reaction wheel or a pair of thrusters that can turn the ship both ways.',
    group: 'command',
    w: 2,
    h: 2,
    bom: { steel: 12, wire: 6, wafer: 4 },
    mass: 12,
    integrity: 220,
    floor: 'room',
    posts: [{ x: 1.4, y: 1 }],
    energy: { store: 225, use: 3 },
    sight: cells(150),
    idleSight: cells(80),
  },
  reactionWheel: {
    name: 'Reaction wheel',
    about: 'Turns the ship without pushing it. Anywhere on the hull gives the same torque. A sheltered spot near the centre keeps inertia down. Leave a short path to a reactor for energy deliveries.',
    group: 'propulsion',
    w: 2,
    h: 2,
    bom: { steel: 10, motor: 1 },
    mass: 10,
    integrity: 180,
    floor: 'machine',
    energy: { store: 225, use: 8 },
    gyro: 1200,
  },
  radar: {
    name: 'Radar',
    about: 'Sees much farther than a command module.',
    group: 'command',
    w: 1,
    h: 1,
    bom: { steel: 6, wire: 6, control: 4 },
    mass: 4,
    integrity: 80,
    floor: 'machine',
    posts: [{ x: 0.5, y: 0.5 }],
    energy: { store: 150, use: 6 },
    sight: cells(260),
  },
  quarters: {
    name: 'Quarters',
    about: 'Home for 10 bots. They come with the room and rest here when there is nothing to do.',
    group: 'bots',
    w: 3,
    h: 2,
    bom: { steel: 24, polymer: 6, wire: 6, motor: 4, control: 6 },
    mass: 16,
    integrity: 260,
    floor: 'room',
    bots: 10,
  },
  reactor: {
    name: 'Reactor',
    about: 'Makes energy for free. Bots carry it to every module that needs it.',
    group: 'power',
    family: 'Reactors',
    w: 2,
    h: 2,
    bom: { steel: 16, wire: 8, coolant: 6 },
    mass: 16,
    integrity: 260,
    floor: 'machine',
    posts: [{ x: 0.6, y: 1 }],
    reactor: { output: 90, store: 1500 },
  },
  bigReactor: {
    name: 'Power core',
    about: 'Makes more energy than two reactors in nearly the same space, with one operator. But bots fetch all of it from one place, and one hit takes all of it.',
    group: 'power',
    family: 'Reactors',
    w: 3,
    h: 3,
    bom: { steel: 20, exchanger: 8, battery: 6, control: 4, powerAssembly: 4 },
    mass: 40,
    integrity: 480,
    floor: 'machine',
    posts: [{ x: 0.42, y: 0.9 }],
    reactor: { output: 240, store: 4000 },
  },
  batteryRoom: {
    name: 'Battery room',
    about: 'Stores energy from reactors. Bots choose the shortest available trip to supply a module. Keep the room near busy modules.',
    group: 'power',
    w: 2,
    h: 2,
    bom: { steel: 8, battery: 4 },
    mass: 10,
    integrity: 180,
    floor: 'room',
    battery: { store: 3000 },
  },
  /**
   * For the same push, a bigger thruster takes fewer cells and less of the hull's edge. It costs
   * more, uses more energy and needs more free cells behind it.
   */
  thruster: {
    name: 'Small thruster',
    about: 'The cheapest thruster. Its nozzle has the widest steering range. One with its nozzle to the front brakes the ship. Without one, it turns round to brake. Far from the middle they also help it turn. Nothing of the ship may be right behind the nozzle.',
    group: 'propulsion',
    family: 'Thrusters',
    size: 'Small',
    w: 2,
    h: 1,
    bom: { steel: 8, wire: 6 },
    mass: 6,
    integrity: 130,
    clear: 2,
    energy: { store: 225, use: 20 },
    thrust: { main: 130, side: 0, rampTicks: 2, tilt: 25 },
  },
  mediumThruster: {
    name: 'Medium thruster',
    about: 'Pushes harder for its size than a small one. Takes longer to reach full push, but goes further on the same energy.',
    group: 'propulsion',
    family: 'Thrusters',
    size: 'Medium',
    w: 3,
    h: 2,
    bom: { steel: 40, wire: 20, motor: 4 },
    mass: 26,
    integrity: 360,
    clear: 3,
    energy: { store: 1125, get use() { return oldRates ? 100 : 85; } },
    thrust: { main: 600, side: 0, rampTicks: 8, tilt: 15 },
  },
  largeThruster: {
    name: 'Large thruster',
    about: 'The most push per cell and per unit of energy. Efficient on long runs, but slow to reach full push.',
    group: 'propulsion',
    family: 'Thrusters',
    size: 'Large',
    w: 4,
    h: 3,
    bom: { steel: 96, wire: 24, truss: 12, motor: 8, exchanger: 4, powerAssembly: 4 },
    mass: 64,
    integrity: 700,
    clear: 4,
    energy: { store: 2700, get use() { return oldRates ? 280 : 200; } },
    thrust: { main: 1560, side: 0, rampTicks: 16, tilt: 10 },
  },
  drill: {
    name: 'Drill I',
    about: 'Cuts into the nearest rock or wreck in front of it. Ore floats out, and bots bring it in through an airlock. One bot can run it, two are twice as fast.',
    group: 'mining',
    family: 'Drills',
    w: 2,
    h: 2,
    bom: { steel: 12, wire: 6 },
    mass: 12,
    integrity: 200,
    floor: 'machine',
    minimumCrew: 1,
    posts: [
      { x: 0.36, y: 0.4 },
      { x: 0.36, y: 1.6 },
    ],
    clear: 1,
    energy: { store: 225, use: 15 },
    drill: { range: cells(14), rock: 6, ore: 18, damagePerBot: 6 },
  },
  /** Three times as fast in bare rock as the small one with twice the bots, and not quite twice as fast in ore. */
  bigDrill: {
    name: 'Drill II',
    about: 'Goes through bare rock three times as fast as a Drill I and reaches farther, for ore under a thick shell. One bot can run it, and each more makes it faster, up to four.',
    group: 'mining',
    family: 'Drills',
    w: 3,
    h: 3,
    bom: { steel: 28, truss: 8, motor: 6 },
    mass: 34,
    integrity: 420,
    floor: 'machine',
    minimumCrew: 1,
    posts: [
      { x: 0.4, y: 0.42 },
      { x: 0.4, y: 2.58 },
      { x: 1.36, y: 0.42 },
      { x: 1.36, y: 2.58 },
    ],
    clear: 2,
    energy: { store: 525, use: 45 },
    drill: { range: cells(21), rock: 2, ore: 10, damagePerBot: 7 },
  },
  fab1: {
    name: 'Fabricator I',
    about: 'Turns ore into steel, wire, coolant, polymer or wafers.',
    group: 'industry',
    w: 2,
    h: 2,
    bom: { steel: 16, wire: 8 },
    mass: 14,
    integrity: 220,
    floor: 'machine',
    posts: [{ x: 1, y: 1.6 }],
    energy: { store: 225, use: 12 },
    fab: { tier: 1 },
  },
  fab2: {
    name: 'Fabricator II',
    about: 'Makes assemblies such as motors and batteries, and everything a Fabricator I can make.',
    group: 'industry',
    w: 3,
    h: 2,
    bom: { steel: 60, wire: 30, polymer: 18, wafer: 18 },
    mass: 22,
    integrity: 300,
    floor: 'machine',
    posts: [
      { x: 0.8, y: 1.6 },
      { x: 2.2, y: 1.6 },
    ],
    energy: { store: 300, use: 18 },
    fab: { tier: 2 },
  },
  fab3: {
    name: 'Fabricator III',
    about: 'Makes power assemblies and radar for heavy rooms, and reactor cores and navigation arrays for the warp drive. It can make everything below that too.',
    group: 'industry',
    w: 4,
    h: 3,
    bom: { steel: 24, truss: 24, control: 20, motor: 16, exchanger: 8 },
    mass: 34,
    integrity: 560,
    floor: 'machine',
    posts: [
      { x: 1, y: 2.55 },
      { x: 2.2, y: 2.55 },
    ],
    energy: { store: 900, use: 80 },
    fab: { tier: 3 },
  },
  /** As it was until 0.15, see `OLD_ROOMS`. */
  oldFab3: {
    name: 'Fabricator III',
    about: 'Makes radar, reactor cores and navigation arrays for the warp drive, and everything below that.',
    group: 'industry',
    w: 3,
    h: 3,
    bom: { steel: 12, truss: 12, control: 12, motor: 8 },
    mass: 34,
    integrity: 420,
    floor: 'machine',
    posts: [
      { x: 0.6, y: 2.4 },
      { x: 2.4, y: 2.4 },
    ],
    energy: { store: 500, use: 25 },
    fab: { tier: 3 },
  },
  storage: {
    name: 'Storage room',
    about: 'Keeps goods in 12 stacks of up to 20. You can limit it to certain goods.',
    group: 'storage',
    w: 3,
    h: 2,
    bom: { steel: 12 },
    mass: 8,
    integrity: 200,
    floor: 'room',
    storage: { slots: 12, size: 20 },
  },
  // Two direct light cannon hits disable an exposed light gun before destroying it.
  cannon: {
    name: 'Light cannon',
    about: 'Turns all the way round. Each shot uses 1 steel. Interceptors can stop it.',
    group: 'combat',
    family: 'Cannons',
    size: 'Light',
    w: 2,
    h: 1,
    bom: { steel: 16, motor: 4 },
    mass: 9,
    get integrity() { return weaponIntegrity(112, 160); },
    floor: 'machine',
    posts: [{ x: 0.4, y: 0.5 }],
    clear: 1,
    energy: { store: 200, use: 0 },
    weapon: {
      kind: 'projectile',
      range: cells(55),
      arc: ALL_ROUND,
      damage: 40,
      reload: 2,
      steel: 1,
      energy: 5,
      speed: cells(45),
      bin: 20,
    },
  },
  heavyCannon: {
    name: 'Heavy cannon',
    about: 'Hits much harder, but cannot aim behind itself. Each shot uses 3 steel. Interceptors can stop it.',
    group: 'combat',
    family: 'Cannons',
    size: 'Heavy',
    w: 3,
    h: 2,
    bom: { steel: 40, truss: 4, motor: 6, radar: 4, powerAssembly: 2 },
    mass: 28,
    get integrity() { return weaponIntegrity(340, 450); },
    floor: 'machine',
    posts: [
      { x: 0.4, y: 0.4 },
      { x: 0.4, y: 1.6 },
    ],
    clear: 1,
    energy: { store: 200, use: 0 },
    weapon: {
      kind: 'projectile',
      range: cells(55),
      arc: sweep(225),
      damage: 180,
      reload: 4,
      steel: 3,
      energy: 15,
      speed: cells(36),
      bin: 30,
    },
  },
  beam: {
    name: 'Light beam',
    about: 'A lasting ray that runs on energy alone. Nothing can stop it but shields. Fires forwards and to the sides.',
    group: 'combat',
    family: 'Beams',
    size: 'Light',
    w: 2,
    h: 1,
    bom: { steel: 8, control: 4, battery: 4 },
    mass: 8,
    get integrity() { return weaponIntegrity(105, 140); },
    floor: 'machine',
    posts: [{ x: 0.4, y: 0.5 }],
    clear: 1,
    energy: { store: 400, use: 0 },
    weapon: { kind: 'beam', range: cells(50), arc: sweep(160), damage: 24, reload: 1.5, steel: 0, energy: 25 },
  },
  heavyBeam: {
    name: 'Heavy beam',
    about: 'A strong and hungry ray: it burns a packet of energy in less than three seconds. Fires forwards and to the sides.',
    group: 'combat',
    family: 'Beams',
    size: 'Heavy',
    w: 3,
    h: 2,
    bom: { steel: 16, battery: 14, radar: 4, powerAssembly: 4 },
    mass: 24,
    get integrity() { return weaponIntegrity(280, 370); },
    floor: 'machine',
    posts: [
      { x: 0.4, y: 0.4 },
      { x: 0.4, y: 1.6 },
    ],
    clear: 1,
    energy: { store: 1200, use: 0 },
    weapon: { kind: 'beam', range: cells(50), arc: sweep(160), damage: 120, reload: 3, steel: 0, energy: 110 },
  },
  interceptor: {
    name: 'Interceptor',
    about: 'Uses 1 steel to stop an incoming cannon shot. No use against beams.',
    group: 'combat',
    w: 1,
    h: 1,
    bom: { steel: 8, motor: 2, control: 2 },
    mass: 5,
    get integrity() { return weaponIntegrity(90, 120); },
    floor: 'machine',
    posts: [{ x: 0.5, y: 0.5 }],
    energy: { store: 200, use: 0 },
    weapon: {
      kind: 'interceptor',
      range: cells(47),
      arc: ALL_ROUND,
      damage: 0,
      reload: 2.5,
      steel: 1,
      energy: 5,
      bin: 20,
    },
  },
  shield: {
    name: 'Light shield',
    about: 'Spends stored energy to stop shots that come from the side it faces. Against a cannon it uses about all that one reactor makes.',
    group: 'combat',
    family: 'Shields',
    size: 'Light',
    w: 1,
    h: 1,
    bom: { steel: 6, coolant: 4, battery: 4 },
    mass: 6,
    integrity: 110,
    floor: 'machine',
    posts: [{ x: 0.5, y: 0.5 }],
    energy: { store: 600, use: 0 },
    shield: { radius: cells(6), arc: sweep(180), energyPerDamage: 4.5 },
  },
  heavyShield: {
    name: 'Heavy shield',
    about: 'Reaches twice as far and stores three times as much, but covers less to the sides. Point it at the enemy.',
    group: 'combat',
    family: 'Shields',
    size: 'Heavy',
    w: 2,
    h: 2,
    bom: { steel: 18, coolant: 4, battery: 12, exchanger: 4, powerAssembly: 2 },
    mass: 20,
    integrity: 280,
    floor: 'machine',
    posts: [{ x: 0.4, y: 1 }],
    energy: { store: 1800, use: 0 },
    shield: { radius: cells(12), arc: sweep(120), energyPerDamage: 4.5 },
  },
  warpCore: {
    name: 'Warp energy core',
    about: 'One of the three warp drive rooms. All three running at once on one ship win the match.',
    group: 'project',
    w: 3,
    h: 3,
    bom: {},
    mass: 60,
    integrity: 700,
    floor: 'machine',
    posts: [
      { x: 0.5, y: 1.5 },
      { x: 2.5, y: 1.5 },
    ],
    energy: { store: 375, use: 10 },
  },
  manifold: {
    name: 'Hyperspace manifold',
    about: 'One of the three warp drive rooms. All three running at once on one ship win the match.',
    group: 'project',
    w: 4,
    h: 2,
    bom: {},
    mass: 60,
    integrity: 700,
    floor: 'machine',
    posts: [
      { x: 0.8, y: 1.6 },
      { x: 3.2, y: 1.6 },
    ],
    energy: { store: 375, use: 10 },
  },
  warpGnc: {
    name: 'Warp GNC',
    about:
      'Guidance, navigation and control. One of the three warp drive rooms. All three running at once on one ship win the match.',
    group: 'project',
    w: 3,
    h: 2,
    bom: {},
    mass: 50,
    integrity: 600,
    floor: 'machine',
    posts: [
      { x: 0.7, y: 1.5 },
      { x: 2.3, y: 1.5 },
    ],
    energy: { store: 375, use: 10 },
  },

  // Mostly for colony matches, see `COLONY_MODULES`. New ones go to the end, because saved matches know a room by its place here.
  cabin: {
    name: 'Cabin',
    about: 'Two people live here. Each has a bed and a locker with an emergency suit that lasts 30 seconds. Nobody comes aboard without a free bed.',
    group: 'living',
    w: 2,
    h: 2,
    bom: { steel: 12, polymer: 8, wire: 4 },
    mass: 10,
    integrity: 180,
    floor: 'room',
    berths: 2,
  },
  cafeteria: {
    name: 'Cafeteria',
    about: 'Five people eat at the counter at once. A meal takes 2 food and 1 water, which bots bring to the counter.',
    group: 'living',
    w: 3,
    h: 2,
    bom: { steel: 12, polymer: 6, wire: 4 },
    mass: 12,
    integrity: 220,
    floor: 'room',
    bins: { food: 10, water: 5 },
    service: {
      kind: 'meal',
      seconds: 20,
      uses: { food: 2, water: 1 },
      places: grid([0.4, 0.95, 1.5, 2.05, 2.6], [1.02]),
      queue: grid([0.4, 0.95, 1.5, 2.05, 2.6], [1.72]),
    },
  },
  bathroom: {
    name: 'Bathroom',
    about: 'For one person at a time. Two visits take 1 water.',
    group: 'living',
    w: 2,
    h: 1,
    bom: { steel: 6, polymer: 4, wire: 2 },
    mass: 5,
    integrity: 100,
    floor: 'room',
    bins: { water: 1 },
    service: { kind: 'wash', seconds: 10, uses: { water: 0.5 }, places: [{ x: 1.5, y: 0.5 }], queue: [{ x: 0.5, y: 0.5 }] },
  },
  recHall: {
    name: 'Rec hall',
    about: 'Tennis, basketball and weights for four people. It lifts the mood on a long trip, and it is very heavy.',
    group: 'living',
    w: 8,
    h: 4,
    bom: { steel: 64, truss: 16, polymer: 12, wire: 8, motor: 4 },
    mass: 120,
    integrity: 900,
    floor: 'room',
    service: {
      kind: 'play',
      seconds: 20,
      uses: {},
      // Two at the net, one at the hoop, one at the weights.
      places: [
        { x: 1, y: 1.4 },
        { x: 3.6, y: 1.4 },
        { x: 5.4, y: 1.5 },
        { x: 7.1, y: 1.4 },
      ],
      queue: grid([1, 2.4, 4.6, 6.6], [3.5]),
    },
  },
  oxygen: {
    name: 'Oxygen generator',
    about: 'Air for 2 people, out of water and energy. All air of a ship is one reserve that lasts half a minute.',
    group: 'living',
    family: 'Oxygen',
    size: 'Small',
    w: 2,
    h: 2,
    bom: { steel: 8, wire: 6, wafer: 2 },
    mass: 8,
    integrity: 180,
    floor: 'room',
    energy: { store: 225, use: 20 },
    bins: { water: 1 },
    air: { people: 2, water: 0.2, use: 10 },
  },
  bigOxygen: {
    name: 'Advanced oxygen generator',
    short: 'Advanced oxygen',
    about: 'Air for 16 people, with less water and half the energy for each. Engineered cultures are built into it and never run out.',
    group: 'living',
    family: 'Oxygen',
    size: 'Large',
    w: 3,
    h: 2,
    bom: { steel: 16, wire: 8, control: 4, exchanger: 4, cultures: 6 },
    mass: 18,
    integrity: 280,
    floor: 'room',
    energy: { store: 600, use: 80 },
    bins: { water: 2 },
    air: { people: 16, water: 0.15, use: 5 },
  },
  greenhouse: {
    name: 'Greenhouse',
    about: 'Grows 4 food a minute out of 2 water. Bots bring the water and harvest.',
    group: 'living',
    w: 3,
    h: 2,
    bom: { steel: 12, wire: 6, polymer: 8, control: 2, cultures: 3 },
    mass: 14,
    integrity: 200,
    floor: 'room',
    energy: { store: 225, use: 16 },
    bins: { water: 1 },
    shelf: { food: 2 },
    farm: { food: 4, water: 2 },
  },
  smallStorage: {
    name: 'Small storage room',
    short: 'Small storage',
    about: 'Keeps goods in 8 stacks of up to 20. You can limit it to certain goods.',
    group: 'storage',
    size: 'Small',
    w: 2,
    h: 2,
    bom: { steel: 8 },
    mass: 6,
    integrity: 150,
    floor: 'room',
    storage: { slots: 8, size: 20 },
  },
  largeStorage: {
    name: 'Large storage room',
    short: 'Large storage',
    about: 'Keeps goods in 16 stacks of up to 20. You can limit it to certain goods.',
    group: 'storage',
    size: 'Large',
    w: 4,
    h: 2,
    bom: { steel: 16 },
    mass: 11,
    integrity: 260,
    floor: 'room',
    storage: { slots: 16, size: 20 },
  },
  denseStorage: {
    name: 'High-density storage',
    short: 'Dense storage',
    about: 'Keeps 40 stacks on five levels. One lift serves them all, so bots wait for it. It needs energy.',
    group: 'storage',
    w: 4,
    h: 2,
    bom: { steel: 24, motor: 1, control: 1, wire: 4 },
    mass: 22,
    integrity: 320,
    floor: 'room',
    energy: { store: 225, use: 0 },
    storage: { slots: 40, size: 20, lift: { levels: 5, first: 1, each: 0.25, energy: 6 } },
  },
  smallBattery: {
    name: 'Battery room',
    about: 'Stores energy from reactors. Bots choose the shortest available trip to supply a module. Keep the room near busy modules.',
    group: 'power',
    family: 'Batteries',
    size: 'Small',
    w: 2,
    h: 2,
    bom: { steel: 8, battery: 4 },
    mass: 10,
    integrity: 180,
    floor: 'room',
    battery: { store: 1500 },
  },
  latticeBattery: {
    name: 'Advanced battery room',
    short: 'Advanced battery',
    about: 'Keeps twice as much energy in the same space. A quantum energy lattice is built into it.',
    group: 'power',
    family: 'Batteries',
    size: 'Large',
    w: 2,
    h: 2,
    bom: { steel: 8, battery: 8, lattice: 4 },
    mass: 14,
    integrity: 220,
    floor: 'room',
    battery: { store: 3000 },
  },
  // Append only. Saved fleet reports refer to the earlier rooms by index.
  smallBotBay: {
    name: 'Small Bot Bay',
    about: 'Home for 4 bots. They come with the room and return here between jobs.',
    group: 'bots',
    w: 2,
    h: 2,
    bom: { steel: 10, polymer: 2, wire: 3, motor: 2, control: 2 },
    mass: 7,
    integrity: 150,
    floor: 'room',
    bots: 4,
  },
  automationCore: {
    name: 'Automation Core',
    about: 'Runs two automation jobs while powered. Shares the ship’s bots and fabricators. Needs no operator.',
    group: 'command',
    w: 2,
    h: 2,
    bom: { steel: 8, wire: 4, wafer: 2, control: 2, niu: 1 },
    mass: 10,
    integrity: 180,
    floor: 'machine',
    energy: { store: 150, use: 4 },
  },
} satisfies Record<string, ModuleDef>;

export type ModuleType = keyof typeof catalogue;
export const MODULES: Readonly<Record<ModuleType, ModuleDef>> = catalogue;
export const MODULE_TYPES = Object.keys(catalogue) as ModuleType[];
/**
 * Rooms that got another size. A match from before keeps the ones it has, planned ones too, at their old size and under a
 * name of their own. They work, can be moved, repaired and built again after a hit, but nobody can order a new one.
 * To add one: give it its former values under a new name in the catalogue, and name it here with the last `RULES_VERSION`
 * that knew it at its old size. Saved matches are put right as they are opened, see `keepSizes`.
 */
export const OLD_ROOMS: Readonly<Partial<Record<ModuleType, { now: ModuleType; until: number }>>> = {
  oldFab3: { now: 'fab3', until: 24 },
  // Until 0.21 there was only this one. It never had another name, so there is no version whose saves have to be put right.
  storage: { now: 'smallStorage', until: -1 },
};
export const isOld = (type: ModuleType) => !!OLD_ROOMS[type];
/** The same room as it is built today. */
export const nowadays = (type: ModuleType): ModuleType => OLD_ROOMS[type]?.now ?? type;
/** Everything that can be ordered. */
export const BUILDABLE: readonly ModuleType[] = MODULE_TYPES.filter((t) => !isOld(t));
export const isModuleType = (value: unknown): value is ModuleType =>
  typeof value === 'string' && Object.hasOwn(catalogue, value);

/** Rooms that only a colony match knows. `buildableIn` says what can be ordered in a match. */
export const COLONY_MODULES: readonly ModuleType[] = [
  'cabin',
  'cafeteria',
  'bathroom',
  'recHall',
  'oxygen',
  'bigOxygen',
  'greenhouse',
  'smallBattery',
  'latticeBattery',
];

/** Builders paint these along a drag instead of placing them one by one. */
export const PAINTED: readonly ModuleType[] = ['corridor', 'plating', 'wedge'];

export const PROJECT = ['warpCore', 'manifold', 'warpGnc'] as const;
export type ProjectModule = (typeof PROJECT)[number];
export const isProject = (type: ModuleType): type is ProjectModule =>
  (PROJECT as readonly ModuleType[]).includes(type);

/**
 * Where things stand inside a room, at rotation 0, for drawing and for bots.
 * Storage stacks line both long walls and leave the aisle free. Bunks do the same.
 */
export const SLOT_SPOTS: readonly Spot[] = grid([0.25, 0.75, 1.25, 1.75, 2.25, 2.75], [0.35, 1.65]);
const along = (n: number) => Array.from({ length: n }, (_, i) => 0.25 + i / 2);
const SPOTS_OF: Partial<Record<ModuleType, readonly Spot[]>> = {
  smallStorage: grid(along(4), [0.35, 1.65]),
  largeStorage: grid(along(8), [0.35, 1.65]),
  // The stacks of all levels stand above each other, eight to a level.
  denseStorage: grid([0.25, 0.75, 1.25, 1.75], [0.35, 1.65]),
};
/** Where the stacks of a storage room stand. Those above the lowest level stand at the same places again. */
export const slotSpots = (type: ModuleType): readonly Spot[] => SPOTS_OF[type] ?? SLOT_SPOTS;
/** On which level of a room a stack lies, from 0. */
export const levelOf = (type: ModuleType, slot: number) => Math.floor(slot / slotSpots(type).length);
/** Where bots wait for the lift, first the one that rides. It goes up at the end of the room, beside the shelves. */
export const LIFT_SPOTS: readonly Spot[] = [{ x: 3, y: 1 }, { x: 2.3, y: 1 }, { x: 1.7, y: 1 }, { x: 1.1, y: 1 }, { x: 0.5, y: 1 }];
/** The beds in a cabin and the lockers with the suits, the same number for the same person. */
export const BED_SPOTS: readonly Spot[] = [{ x: 0.5, y: 0.45 }, { x: 0.5, y: 1.55 }];
export const LOCKER_SPOTS: readonly Spot[] = [{ x: 1.6, y: 0.4 }, { x: 1.6, y: 1.6 }];
/** Middles of the cells in a battery room. They line two walls, and each shows an equal share of what it can keep. */
export const CELL_SPOTS: readonly Spot[] = grid([0.28, 0.64, 1, 1.36, 1.72], [0.36, 1.64]);
const SMALL_BUNKS = grid([0.5, 1.5], [0.4, 1.6]);
export const BUNK_SPOTS: readonly Spot[] = grid([0.3, 0.9, 1.5, 2.1, 2.7], [0.4, 1.6]);
export const bunkSpots = (type: ModuleType) => type === 'smallBotBay' ? SMALL_BUNKS : BUNK_SPOTS;
