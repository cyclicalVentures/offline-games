import type { OrderKind, Preset, Priority, Side, Stance, Task } from './commands';
import type { Good, MadeGood, Stock } from './goods';
import type { Cell, Motion } from './layout';
import type { ModuleType, ProjectModule } from './modules';
import type { ProjectSpec } from './project';
import type { DepositId, ModuleId, OrderId, Rot, Seat, ShipId, Tick, WorkerId } from './units';

/**
 * Everything one seat may know. The host builds it field by field for that seat
 * and sends nothing else, so a guest never holds another player's cargo, cash,
 * orders or unseen ships. Treat it as read-only. Unchanged parts keep their
 * object identity between updates.
 *
 * Money is in cents, positions and ranges in world units (1000 to a hull cell),
 * headings in 1/65536 turns and times in ticks (10 a second).
 */
export interface View {
  contract: number;
  match: string;
  seat: Seat;
  tick: Tick;
  map: MapView;
  /** The shared bills for the three project modules. */
  project: ProjectSpec;
  corps: Record<Seat, CorpView>;
  me: OwnCorpView;
  /** Your ships, and rival ships inside your sight right now. */
  ships: Record<ShipId, ShipView>;
  /** Where rivals were last seen. Removed once you look and they are gone. */
  contacts: Record<ShipId, ContactView>;
  deposits: Record<DepositId, DepositView>;
  market: Record<Good, BookView>;
  news: Record<number, ContractView>;
  /** Shots in flight and beams from the last second that you could see. */
  shots: Record<number, ShotView>;
  /** Your last 40 notices, by rising number. */
  feed: Record<number, Notice>;
  result: ResultView | null;
}

export interface MapView {
  /** Distance from the middle to the edge of the belt. */
  radius: number;
  depot: {
    x: number;
    y: number;
    radius: number;
    /** Robots cross from an airlock to the depot's edge within this distance. */
    reach: number;
    /** No fighting inside this distance from the middle. */
    safe: number;
  };
  /** Each owner's protected zone. No fighting into or out of it. */
  zones: Record<Seat, { x: number; y: number; radius: number }>;
  fog: {
    /** Width of one square tile. Tile (0, 0) starts at (-radius, -radius). */
    tile: number;
    /** One string per row. '1' marks a tile you have seen. */
    seen: string[];
  };
}

export interface CorpView {
  name: string;
  human: boolean;
  /** Parts installed towards each project module on this corporation's best hull. Public. */
  project: Record<ProjectModule, { installed: number; needed: number; online: boolean }>;
  conceded: boolean;
  offersDraw: boolean;
  /**
   * Until this tick nobody can fire at its ships, nor they at anyone. Lasts
   * while none of them has a working command module, and a minute longer.
   */
  truce: Tick | null;
}

export interface OwnCorpView {
  /** Everything you own, including what open orders hold. */
  cash: number;
  /** Held for open buy orders. */
  cashHeld: number;
  depot: {
    stock: Stock;
    /** The part of `stock` promised to open sell orders and robots on their way. */
    held: Stock;
    /** Space kept for open buy orders and robots bringing cargo. */
    incoming: number;
    capacity: number;
    /** Null once fully expanded. */
    expansion: { cost: Stock; adds: number } | null;
  };
  /** Open orders, and the last 20 that closed. */
  orders: Record<OrderId, OrderView>;
  /** Your last 40 trades, by rising number. */
  fills: Record<number, FillView>;
  /** Robots that are not on one of your hulls. */
  outside: Record<WorkerId, WorkerView>;
}

export interface ShipBase {
  owner: Seat;
  name: string;
  /**
   * Counts how often this ship has come into view. A pose sample with another
   * number belongs to an earlier sighting.
   */
  sighting: number;
  /** World pose at tick `at`, up to a second old while it moves. Draw from `session.poses`. */
  x: number;
  y: number;
  heading: number;
  at: Tick;
  /** The hull point, in world units from cell (0, 0), that sits at `x`, `y`. */
  pivot: Cell;
  /** Distance from the pivot to the farthest corner. */
  radius: number;
  /** Docked ships you can see. */
  docked: ShipId[];
}
export type ShipView = OwnShipView | RivalShipView;

export interface RivalShipView extends ShipBase {
  own: false;
  modules: Record<ModuleId, RivalModuleView>;
}
export interface RivalModuleView {
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  built: boolean;
  /** Damage left before it breaks, from 0 to 100. */
  health: number;
}

export interface OwnShipView extends ShipBase {
  own: true;
  /** Finite, in order. Empty when holding position. */
  route: WaypointView[];
  activity: ShipActivity;
  /** How it handles with its current cargo, working thrusters and damage. */
  motion: Motion;
  mass: number;
  depotInReach: boolean;
  /** The deposit its mining arms work on. */
  mining: DepositId | null;
  stance: Stance;
  target: ShipId | null;
  preset: Preset;
  /** Current priority of each kind of work, after any change you made. */
  priorities: Record<Task, Priority>;
  modules: Record<ModuleId, OwnModuleView>;
  cargo: CargoView;
  energy: EnergyView;
  robots: { total: number; idle: number };
  workers: Record<WorkerId, WorkerView>;
  /** Jobs in progress and requests waiting for a free robot, most urgent first. At most 40. */
  work: WorkView[];
  transfers: Record<number, TransferView>;
  rules: Partial<Record<Good, { min: number | null; max: number | null }>>;
  /** Units of parts that planned and damaged modules still lack. */
  shortage: Stock;
}

export type ShipActivity =
  | 'holding'
  | 'moving'
  | 'mining'
  | 'docking'
  | 'docked'
  /** Has a target. Its guns fire as soon as it is in range. */
  | 'fighting'
  /** Waiting for robots to come home before parting. */
  | 'undocking'
  /** A new hull that cannot fly yet. */
  | 'underConstruction'
  | 'noCommand'
  | 'noThrust'
  /** Thrusters are out of energy. The crew is bringing more. */
  | 'noEnergy';

export interface WaypointView {
  kind: 'move' | 'mine' | 'depot' | 'dock' | 'follow' | 'attack';
  x: number;
  y: number;
  heading: number;
  /** The deposit or ship it refers to. */
  target: number | null;
  /** For an attack: the module it goes for. */
  module?: ModuleId;
  /** Rough travel time from the previous stop, in ticks. */
  eta: number;
}

export interface CargoView {
  capacity: number;
  /** In holds, counting everything on board that can be moved. */
  stock: Stock;
  /** The part of `stock` already promised to a job. */
  held: Stock;
  /** Space kept for robots on their way. */
  incoming: number;
  /** The part of `stock` no robot can walk to. */
  unreachable: Stock;
}

/** Rates are energy per second, measured over the last ten seconds. */
export interface EnergyView {
  output: number;
  delivered: number;
  used: number;
  /** Waiting in reactors and capacitors. */
  stored: number;
  capacity: number;
}

export type ModuleStatus =
  | 'planned'
  | 'building'
  | 'removing'
  | 'broken'
  | 'off'
  | 'idle'
  | 'working'
  | 'retooling'
  | 'noEnergy'
  /** Factory lacks an ingredient, or a gun lacks steel. */
  | 'noInput'
  | 'outputFull'
  /** No walkway leads there from the crew. */
  | 'unreachable'
  | 'noRecipe'
  /** The recipe's stock limit has been met. */
  | 'limitReached'
  /** A mining arm with nothing selected or nothing in range. */
  | 'noTarget';

export interface OwnModuleView {
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  built: boolean;
  health: number;
  on: boolean;
  status: ModuleStatus;
  /** Your override, or null for the ship's default. */
  priority: Priority | null;
  /** Present on modules that draw or make energy. */
  energy?: { stored: number; capacity: number; incoming: number };
  /** What is waiting in its bins or hold. */
  input?: Stock;
  output?: Stock;
  factory?: {
    good: MadeGood | null;
    limit: number | null;
    /** From 0 to 100 through the current batch, or through retooling. */
    progress: number;
    /** Finished units per minute: over the last two minutes, and at full speed. */
    rate: number;
    bestRate: number;
  };
  /** Parts on site and still needed, for planned, damaged or unfinished modules. */
  site?: { delivered: Stock; missing: Stock; progress: number };
}

export type Place = { ship: ShipId; module: ModuleId } | 'depot' | 'space';

export interface WorkerView {
  home: ShipId;
  /** Where it is. Move it from `from` to `to` between ticks `start` and `end`. */
  at:
    | { ship: ShipId; from: Cell; to: Cell; start: Tick; end: Tick }
    /** Outside, in world units. */
    | { space: true; from: Cell; to: Cell; start: Tick; end: Tick }
    | { depot: true };
  carrying: { good: Good; n: number } | { energy: number } | null;
  /** Null while idle. */
  task: Task | null;
  step: WorkStep | null;
  /** Out of reach of every airlock you own, still holding what it carries. */
  stranded: boolean;
}

export type WorkStep = 'requested' | 'toSource' | 'loading' | 'carrying' | 'unloading' | 'working';
export interface WorkView {
  task: Task;
  step: WorkStep;
  /** Null for energy and labour. */
  good: Good | null;
  n: number;
  from: Place | null;
  to: Place;
  priority: Priority;
  /** Keeps crew alive or a wreck from getting worse. Goes before every priority. */
  urgent: boolean;
  since: Tick;
  worker: WorkerId | null;
  /** Why a request is still waiting. */
  blocked: 'noRobot' | 'noStock' | 'noRoom' | 'noEnergy' | 'unreachable' | null;
}

export interface TransferView {
  with: ShipId | 'depot';
  /** Units left to carry. */
  load: Stock;
  unload: Stock;
  moved: number;
  state: 'moving' | 'waitingForReach' | 'noStock' | 'noRoom';
}

export interface ContactView {
  owner: Seat;
  name: string;
  x: number;
  y: number;
  heading: number;
  radius: number;
  seen: Tick;
}

export interface DepositView {
  kind: 'asteroid' | 'wreck' | 'debris';
  /** Position at `at`. Drifting rocks move by `vx`, `vy` world units a second. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  at: Tick;
  radius: number;
  /** Units left when last seen. */
  stock: Stock;
  seen: Tick;
  /** Inside your sight right now. */
  live: boolean;
  /** When a drifting rock leaves the belt. */
  leaves: Tick | null;
}

/** Price in cents, then total units at that price. */
export type Level = [price: number, qty: number];
export interface BookView {
  /** Best price first, five levels. Owners are never shown. */
  bids: Level[];
  asks: Level[];
  last: { price: number; qty: number; tick: Tick } | null;
  /** Units traded since the match began. */
  volume: number;
  /** Last 20 trades, oldest first: tick, price, units, side that crossed the spread. */
  trades: [tick: Tick, price: number, qty: number, side: Side][];
  /** One entry per minute that had a trade, oldest first. At most 60. */
  candles: [start: Tick, open: number, high: number, low: number, close: number, volume: number][];
}

export interface OrderView {
  kind: OrderKind;
  side: Side;
  good: Good;
  qty: number;
  filled: number;
  limit: number;
  stop: number | null;
  /** Cents paid or received so far. */
  cash: number;
  placed: Tick;
  /** Waiting means its stop price has not traded yet. */
  state: 'waiting' | 'open' | 'filled' | 'cancelled';
}
export interface FillView {
  tick: Tick;
  order: OrderId;
  side: Side;
  good: Good;
  qty: number;
  price: number;
}

/** A funded buyer from outside the belt. It bids on the same book as everyone else. */
export interface ContractView {
  good: Good;
  qty: number;
  filled: number;
  price: number;
  opens: Tick;
  closes: Tick;
  state: 'announced' | 'open' | 'filled' | 'closed';
}

export interface ShotView {
  weapon: ModuleType;
  from: Cell;
  to: Cell;
  fired: Tick;
  lands: Tick;
  result: 'flying' | 'hit' | 'shielded' | 'intercepted' | 'missed';
}

export type NoticeCode =
  | 'depotFull'
  | 'holdFull'
  | 'depositEmpty'
  | 'noEnergy'
  | 'unreachable'
  | 'missingParts'
  | 'moduleBuilt'
  | 'shipReady'
  | 'arrived'
  /** Other ships are in the way, and yours gave up on that stop. */
  | 'blocked'
  | 'attacked'
  /** The module your ship was told to attack is gone, and so is the order. */
  | 'targetGone'
  | 'moduleLost'
  /** Damage cut a part of this ship off, with `n` modules in it. */
  | 'brokeOff'
  | 'shipLost'
  | 'robotStranded'
  | 'orderFilled'
  | 'orderPartial'
  | 'stopTriggered'
  | 'contractPosted'
  | 'contractFilled'
  | 'rockSighted'
  | 'rivalSighted'
  | 'projectPart'
  | 'rivalProjectPart'
  | 'drawOffered'
  | 'conceded'
  | 'over';
export interface Notice {
  tick: Tick;
  code: NoticeCode;
  /** Needs attention now, on every screen. */
  urgent: boolean;
  ship?: ShipId;
  module?: ModuleId;
  good?: Good;
  n?: number;
  price?: number;
  seat?: Seat;
  deposit?: DepositId;
}

export interface ResultView {
  tick: Tick;
  /** More than one seat when projects came online in the same tick. Empty for a draw. */
  winners: Seat[];
  reason: 'project' | 'draw' | 'conceded';
}

/** Latest position samples. Safe to lose. See `PoseBuffer`. */
export interface PoseFrame {
  /** New for every connection. */
  epoch: number;
  tick: Tick;
  poses: [ship: ShipId, sighting: number, x: number, y: number, heading: number][];
}
