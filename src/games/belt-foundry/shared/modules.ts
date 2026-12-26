import type { Stock, Tier } from './goods';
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
] as const;
export type ModuleGroup = (typeof GROUPS)[number];
export type Family = 'Cannons' | 'Beams' | 'Shields' | 'Thrusters' | 'Drills' | 'Reactors';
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
  /** Where its operators stand. It works only while a bot stands on every one of them, but for a drill, see there. */
  posts?: readonly Spot[];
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
  /** Each slot holds one good. */
  storage?: { slots: number; size: number };
  fab?: { tier: Tier };
  /** It works with one bot already, and quicker with each more. With half of its crew it is half as fast and takes half the energy. */
  drill?: {
    /** World units from its front edge. */
    range: number;
    /** Ticks that a full crew takes to clear one cell of rock, and to break one ore chunk loose. */
    rock: number;
    ore: number;
  };
  /** Push away from the nozzle, and what it can angle to either side. In mass units times cells a second squared. */
  thrust?: { main: number; side: number };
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

/** Whether a gun shines without a break instead of firing shots. */
export const isBeam = (t: ModuleType) => MODULES[t].weapon?.kind === 'beam';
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
    about: 'A bot flies the ship from here. Its flywheels turn the ship on the spot. Every ship needs one.',
    group: 'command',
    w: 2,
    h: 2,
    bom: { steel: 12, wire: 6, wafer: 4 },
    mass: 12,
    integrity: 220,
    floor: 'room',
    posts: [{ x: 1.4, y: 1 }],
    energy: { store: 225, use: 3 },
    gyro: 600,
    sight: cells(150),
    idleSight: cells(80),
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
    bom: { steel: 16, polymer: 12, wire: 6 },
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
    about: 'Keeps energy close to the modules that need it. Bots fill it from the reactors and take from it first. It makes none itself.',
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
   * more, uses more energy, needs more free cells behind it and pushes less to the side.
   */
  thruster: {
    name: 'Small thruster',
    about: 'Pushes the ship away from its nozzle and a little to the side. The cheapest push, and the best for fine moves. Nothing of the ship may be right behind the nozzle. Point some in every direction to handle better.',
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
    thrust: { main: 130, side: 50 },
  },
  mediumThruster: {
    name: 'Medium thruster',
    about: 'Pushes harder for its size than a small one, but less to the side. Bots have to bring it almost a packet of energy each second at full push.',
    group: 'propulsion',
    family: 'Thrusters',
    size: 'Medium',
    w: 3,
    h: 2,
    bom: { steel: 32, wire: 20, motor: 4 },
    mass: 26,
    integrity: 360,
    clear: 3,
    energy: { store: 1125, use: 100 },
    thrust: { main: 600, side: 140 },
  },
  largeThruster: {
    name: 'Large thruster',
    about: 'The most push for the room it takes, for big ships that go straight ahead. It hardly pushes to the side, and at full push it uses more energy than three reactors make.',
    group: 'propulsion',
    family: 'Thrusters',
    size: 'Large',
    w: 4,
    h: 3,
    bom: { steel: 64, wire: 24, truss: 12, motor: 8, exchanger: 4, powerAssembly: 4 },
    mass: 64,
    integrity: 700,
    clear: 4,
    energy: { store: 2700, use: 280 },
    thrust: { main: 1560, side: 240 },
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
    posts: [
      { x: 0.36, y: 0.4 },
      { x: 0.36, y: 1.6 },
    ],
    clear: 1,
    energy: { store: 225, use: 15 },
    drill: { range: cells(14), rock: 6, ore: 18 },
  },
  /** Three times as fast in bare rock as the small one with twice the bots, and not quite twice as fast in ore. */
  bigDrill: {
    name: 'Drill II',
    about: 'Goes through bare rock three times as fast as a Drill I and reaches farther, for ore under a thick shell. One bot can run it, and each more makes it faster, up to four.',
    group: 'mining',
    family: 'Drills',
    w: 3,
    h: 3,
    bom: { steel: 28, truss: 6, motor: 6, powerAssembly: 2 },
    mass: 34,
    integrity: 420,
    floor: 'machine',
    posts: [
      { x: 0.4, y: 0.42 },
      { x: 0.4, y: 2.58 },
      { x: 1.36, y: 0.42 },
      { x: 1.36, y: 2.58 },
    ],
    clear: 2,
    energy: { store: 525, use: 45 },
    drill: { range: cells(21), rock: 2, ore: 10 },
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
    energy: { store: 1125, use: 110 },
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
  // The heavy ones keep the ratios to the light ones that they had in the 0.6 catalogue.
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
    integrity: 160,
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
    integrity: 450,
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
    integrity: 140,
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
    integrity: 370,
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
    integrity: 120,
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
    about: 'Spends stored energy to stop shots that come from the side it faces. It takes two reactors to keep one going against a cannon.',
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
    energy: { store: 800, use: 0 },
    shield: { radius: cells(6), arc: sweep(180), energyPerDamage: 6 },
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
    energy: { store: 2400, use: 0 },
    shield: { radius: cells(12), arc: sweep(120), energyPerDamage: 6 },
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
};
export const isOld = (type: ModuleType) => !!OLD_ROOMS[type];
/** The same room as it is built today. */
export const nowadays = (type: ModuleType): ModuleType => OLD_ROOMS[type]?.now ?? type;
/** Everything that can be ordered. */
export const BUILDABLE: readonly ModuleType[] = MODULE_TYPES.filter((t) => !isOld(t));
export const isModuleType = (value: unknown): value is ModuleType =>
  typeof value === 'string' && Object.hasOwn(catalogue, value);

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
/** Middles of the cells in a battery room. They line two walls, and each shows an equal share of what it can keep. */
export const CELL_SPOTS: readonly Spot[] = grid([0.28, 0.64, 1, 1.36, 1.72], [0.36, 1.64]);
export const BUNK_SPOTS: readonly Spot[] = grid([0.3, 0.9, 1.5, 2.1, 2.7], [0.4, 1.6]);
