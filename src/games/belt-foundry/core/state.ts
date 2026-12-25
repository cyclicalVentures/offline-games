import type {
  Cell,
  ModuleType,
  NoticeCode,
  OrderKind,
  Preset,
  Priority,
  ProjectSpec,
  ResultView,
  Rot,
  Side,
  Skill,
  Stance,
  Task,
  Tick,
} from '../shared';
import type { Bag } from './bag';
import type { Streams } from './random';

/**
 * The whole match, as plain JSON. Nothing that affects the future lives
 * anywhere else, so a saved state continues exactly like the original.
 * This object stays on the host. Other phones only ever get a seat's view.
 */
export interface State {
  schema: number;
  match: string;
  seed: number;
  tick: Tick;
  skill: Skill;
  streams: Streams;
  project: ProjectSpec;
  world: World;
  corps: Corp[];
  /** Corporations by seat, then the market's own traders. */
  accounts: Account[];
  hulls: Hull[];
  links: Link[];
  /** Goes up with every change to a hull's parts or a link. */
  topology: number;
  deposits: Deposit[];
  nextDeposit: number;
  /** Drifting rocks still to come. Never sent to anyone. */
  arrivals: Arrival[];
  books: Book[];
  /** Time priority for the next order on any book. */
  sequence: number;
  contracts: Contract[];
  shots: Shot[];
  nextShot: number;
  ledger: Ledger;
  result: ResultView | null;
}

export interface World {
  radius: number;
  depot: { x: number; y: number; radius: number; reach: number; safe: number };
  /** By seat. */
  zones: { x: number; y: number; radius: number }[];
}

export interface Corp {
  seat: number;
  name: string;
  human: boolean;
  conceded: boolean;
  offersDraw: boolean;
  /** Nobody can fire at its ships before this tick, nor they at anyone. */
  truce: Tick;
  /** It took its last working command module apart itself, so it gets no truce for that. */
  exposed: boolean;
  nextHull: number;
  nextWorker: number;
  nextTransfer: number;
  workers: Worker[];
  /** When each request still waiting for a robot first appeared. */
  waits: Record<string, Tick>;
  /** One string per row of fog tiles. */
  fog: string[];
  finds: Find[];
  nextFind: number;
  contacts: Contact[];
  nextContact: number;
  notices: Entry[];
  nextNotice: number;
  bot: unknown;
}

/** A deposit as this corporation knows it. */
export interface Find {
  id: number;
  deposit: number;
  kind: Deposit['kind'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  at: Tick;
  radius: number;
  stock: Bag;
  seen: Tick;
  live: boolean;
  leaves: Tick | null;
}
/** A rival hull as this corporation knows it. */
export interface Contact {
  id: number;
  hull: number;
  /** Goes up each time the hull comes back into sight. */
  sighting: number;
  live: boolean;
  /** False once this corporation has looked where the ship was and found nothing. */
  marked: boolean;
  owner: number;
  name: string;
  x: number;
  y: number;
  heading: number;
  radius: number;
  seen: Tick;
}
export interface Entry {
  id: number;
  tick: Tick;
  code: NoticeCode;
  urgent: boolean;
  /** Ship and deposit numbers as this player knows them. */
  ship?: number;
  module?: number;
  good?: number;
  n?: number;
  price?: number;
  seat?: number;
  deposit?: number;
}

export interface Hull {
  /** `owner * 1000 + n`, where `n` is the number its owner sees. */
  id: number;
  owner: number;
  name: string;
  x: number;
  y: number;
  heading: number;
  /** World units a second. */
  vx: number;
  vy: number;
  pivot: Cell;
  parts: Part[];
  /** Goes up when its parts change. */
  revision: number;
  route: Waypoint[];
  mining: number | null;
  stance: Stance;
  target: { hull: number; part: number | null } | null;
  /** The last rival that fired at this hull. */
  provoked: { hull: number; tick: Tick } | null;
  preset: Preset;
  priorities: Partial<Record<Task, Priority>>;
  rules: { good: number; min: number | null; max: number | null }[];
  transfers: Transfer[];
  /** Set while it waits for its robots before parting or flying off. */
  leaving: Tick | null;
  /** When it last touched another ship. */
  touched: Tick | null;
  /** True until its first complete, working layout. */
  building: boolean;
  /** Ten one-second buckets of energy delivered and used. */
  meter: { delivered: number[]; used: number[] };
}

export interface Waypoint {
  kind: 'move' | 'mine' | 'depot' | 'dock' | 'follow' | 'attack';
  x: number;
  y: number;
  heading: number;
  target: number | null;
  /** For docking: this hull's airlock and the other one's. */
  airlocks?: [number, number];
  /** For an attack: the part to aim at. */
  aim?: number;
  /** While the ship touches others on its way there: since when, and where it was then. */
  held?: { since: Tick; x: number; y: number };
}

export interface Transfer {
  id: number;
  with: number | 'depot';
  load: Bag;
  unload: Bag;
  moved: number;
}

export interface Part {
  id: number;
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  /**
   * Planned parts collect materials, then need work. Parts being removed need
   * work, then robots carry their materials away.
   */
  phase: 'planned' | 'built' | 'removing';
  hp: number;
  /** Materials physically in it, whether delivered so far or left after damage. */
  made: Bag;
  /** Robot work done towards installing, repairing or removing, in ticks. */
  work: number;
  on: boolean;
  priority: Priority | null;
  energy: number;
  /** Ingredients or steel for shots. */
  input: Bag | null;
  /** Finished goods or fresh ore. */
  output: Bag | null;
  hold: Bag | null;
  factory: Factory | null;
  /** Mining progress or weapon cooldown, in ticks. */
  timer: number;
}
export interface Factory {
  good: number | null;
  /** The recipe to change to after this batch, or null for no change. */
  next: { good: number | null } | null;
  limit: number | null;
  /** Ticks left on the running batch, or 0. */
  left: number;
  /** How many batches run together. Large factories take what they have, up to their scale. */
  runs: number;
  retool: number;
  /** Units finished in each of the last twelve ten-second spans. */
  recent: number[];
}

/** Two hulls held together at their airlocks. */
export interface Link {
  a: { hull: number; part: number };
  b: { hull: number; part: number };
}

export interface Worker {
  id: number;
  /** The hull whose quarters it belongs to, and those quarters. 0 when they are gone. */
  home: number;
  bed: number;
  /** The hull it is on, or 0 outside. */
  hull: number;
  /** The walkable cell it stands on or is leaving. */
  cell: number;
  /** The hull and cell it is walking to. Same as above when standing. */
  toHull: number;
  toCell: number;
  /** Which of its cell's five passages it is in. */
  way: number;
  /** Ticks left in this step. */
  step: number;
  /** World position while outside. */
  out: { x: number; y: number } | null;
  /** The airlock it is flying to, or null when it heads for the depot. */
  door: { hull: number; part: number } | null;
  atDepot: boolean;
  good: number | null;
  n: number;
  packet: number;
  job: Job | null;
  /** Leaves with its quarters once its hands are empty. */
  retiring: boolean;
}

export type Spot = { hull: number; part: number } | 'depot';
export interface Job {
  kind: 'goods' | 'energy' | 'labour';
  task: Task;
  /** Null for energy and labour. */
  good: number | null;
  /** Units of the good, or energy. */
  n: number;
  /** Null for labour, and for a load that was already in hand. */
  from: Spot | null;
  to: Spot;
  step: 'toSource' | 'loading' | 'carrying' | 'unloading' | 'working';
  /** Ticks left to load or unload. */
  wait: number;
  priority: number;
  urgent: boolean;
  since: Tick;
  /** The transfer it counts towards, and which side of it. */
  transfer: { id: number; load: boolean } | null;
}

export interface Deposit {
  id: number;
  kind: 'asteroid' | 'wreck' | 'debris';
  x: number;
  y: number;
  /** World units a second. */
  vx: number;
  vy: number;
  radius: number;
  stock: Bag;
  leaves: Tick | null;
}
export interface Arrival {
  tick: Tick;
  good: number;
  n: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  leaves: Tick;
}

export interface Account {
  kind: 'corp' | 'maker' | 'quant' | 'institution';
  cash: number;
  cashHeld: number;
  stock: Bag;
  /** Promised to open sell orders. */
  held: Bag;
  /** Space kept for open buy orders. */
  incoming: number;
  capacity: number;
  level: number;
  nextOrder: number;
  /** The last orders that closed. */
  closed: Order[];
  fills: Fill[];
  nextFill: number;
  /** What a market trader has learned from public trades. */
  memory: unknown;
}
export interface Order {
  id: number;
  owner: number;
  kind: OrderKind;
  side: Side;
  good: number;
  qty: number;
  filled: number;
  limit: number;
  stop: number | null;
  /** Cents still held for a buy. */
  hold: number;
  cash: number;
  placed: Tick;
  sequence: number;
  state: 'waiting' | 'open' | 'filled' | 'cancelled';
}
export interface Fill {
  id: number;
  tick: Tick;
  order: number;
  side: Side;
  good: number;
  qty: number;
  price: number;
}
export interface Book {
  /** Best price first, then earliest. */
  bids: Order[];
  asks: Order[];
  /** Stop orders waiting for a trade, in the order they were placed. */
  stops: Order[];
  last: { price: number; qty: number; tick: Tick } | null;
  volume: number;
  trades: [tick: Tick, price: number, qty: number, side: Side][];
  candles: [start: Tick, open: number, high: number, low: number, close: number, volume: number][];
}
export interface Contract {
  id: number;
  good: number;
  qty: number;
  filled: number;
  price: number;
  spent: number;
  announced: Tick;
  opens: Tick;
  closes: Tick;
  order: number | null;
  state: 'hidden' | 'announced' | 'open' | 'filled' | 'closed';
}

export interface Shot {
  id: number;
  weapon: ModuleType;
  owner: number;
  from: { hull: number; x: number; y: number };
  /** The hull and the part it was aimed at. */
  target: { hull: number; part: number };
  x: number;
  y: number;
  fired: Tick;
  lands: Tick;
  damage: number;
  result: 'flying' | 'hit' | 'shielded' | 'intercepted' | 'missed';
}

/** Everything that ever entered or left the match. The audit checks it against the state. */
export interface Ledger {
  start: Bag;
  arrived: Bag;
  produced: Bag;
  consumed: Bag;
  exported: Bag;
  departed: Bag;
  fired: Bag;
  cashStart: number;
  cashIn: number;
  cashOut: number;
  energyMade: number;
  energyUsed: number;
  energyLost: number;
}
