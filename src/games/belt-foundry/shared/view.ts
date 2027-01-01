import type { AutomationEndpoint } from './automation';
import type { OrderKind, Priority, SaleLevel, Side, Stance } from './commands';
import type { ColonyView, LifeView, LivingView } from './colony';
import type { FabGood, Good, Stock, Tier, TradeVolume } from './goods';
import type { Cell, Handling, Placed } from './layout';
import type { GameMode } from './mode';
import type { ModuleType, ProjectModule } from './modules';
import type { ProjectSpec } from './project';
import type { MatchReport } from './report';
import type { Status } from './status';
import type { BotId, ModuleId, OrderId, PileId, RockId, Rot, Seat, ShipId, Tick } from './units';

/**
 * Everything one seat may know. The host builds it field by field for that seat
 * and sends nothing else. Other players' cargo, account breakdown, orders
 * and unseen ships stay private. Only Colony shares cash totals as scores.
 * Treat it as read-only. Unchanged parts keep their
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
  /** The short solo lesson: no rivals, and the drill is still to be built. */
  practice: boolean;
  mode: GameMode;
  /** Public seat identity only. Ships and cargo still follow normal fog rules. */
  pirateSeat?: Seat;
  /** The clock, the colony and the people. Only in a colony match. */
  colony?: ColonyView;
  map: MapView;
  /** The shared bills for the three megaproject modules. */
  project: ProjectSpec;
  corps: Record<Seat, CorpView>;
  /** Neutral factories beside the stations. Everybody knows them, and nobody can reach them with a ship or a shot. */
  factories?: Record<number, FactoryView>;
  me: OwnCorpView;
  /** Your ships and stations, and rival ones inside your sight right now. */
  ships: Record<ShipId, ShipView>;
  /** Where rivals were last seen. Removed once you look and they are gone. */
  contacts: Record<ShipId, ContactView>;
  /** Asteroids and wrecks you have discovered. */
  rocks: Record<RockId, RockView>;
  /** Loose goods floating inside your sight right now. */
  piles: Record<PileId, PileView>;
  /** All of your bots, wherever they are. */
  bots: Record<BotId, BotView>;
  /** Rival bots aboard or near ships in sight. What they carry and why stays private. */
  others: Record<BotId, OtherBotView>;
  market: Record<Good, BookView>;
  /** Last 15 game minutes, or the match so far. Missing means incomplete
   * history or an older host. Within a recorded interval, missing goods are zero. */
  volumes?: TradeVolume;
  news: Record<number, ContractView>;
  /**
   * Freighters that carry bought goods from one station to the other, by the numbers of the stations. They belong to
   * nobody, everybody sees them, and nothing can hit, stop or hold them. One that has not left yet is still loading.
   */
  freighters?: Record<number, { from: number; to: number; left: Tick; due: Tick }>;
  /** Shots in flight and beams from the last second that you could see. */
  shots: Record<number, ShotView>;
  /** Bolts from the quasar in your sight. See `boltAt`. They end at its reach, or before at something. */
  bolts?: Record<number, { heading: number; fired: Tick; end?: { x: number; y: number; tick: Tick; on: 'rock' | 'ship' | 'shield' } }>;
  /** What happened to modules in the last three seconds, by rising number. */
  events: Record<number, EventView>;
  /** Your last 40 notices, by rising number. */
  feed: Record<number, Notice>;
  result: ResultView | null;
  /** Everybody's numbers, only once the match is over. Missing from hosts that do not know it yet. */
  report?: MatchReport;
}

/** A place name at a broad field centre. No survey figures or claims about what is left. */
export type MapRegion = Readonly<Cell & { name: string }>;

export interface MapView {
  /** Public field names and broad centres, including unexplored space. */
  regions?: readonly MapRegion[];
  /** Distance from the middle to the edge of the belt. */
  radius: number;
  /** How far out ships can fly. Missing where that is the edge of the belt. */
  reach?: number;
  /** Fixed round stations with one market. Goods lie at one of them. */
  stations: {
    x: number;
    y: number;
    radius: number;
    /** No fighting inside this distance from its middle. */
    safe: number;
    /** It is the colony, far outside the belt. It has no market, no storage for others and no freighters, see `ColonyView`. */
    colony?: true;
  }[];
  /** The middle of the belt shoots bolts in random directions, as far as `reach`. Everybody knows that. Not in older matches. */
  quasar?: { x: number; y: number; radius: number; reach: number };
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
  /**
   * Progress on each megaproject module on this corporation's best ship.
   * Public. `running` means built, staffed and powered right now.
   */
  project: Record<ProjectModule, {
    installed: number; needed: number; built: boolean; running: boolean;
    /** Only on your own project, when placed. Excludes assigned and available parts. */
    left?: Stock;
    incoming?: Stock;
  }>;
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
  /** When a new ship comes to your start, because you have none left that flies. Null otherwise. */
  relief: Tick | null;
  /**
   * Every unit that is free to use, wherever it is, each counted once: in storage
   * rooms, finished in fabricators, in the hands of bots that store or move it,
   * and in the depot account. Not what is loaded in machines, built into modules,
   * promised to a sell order or on its way into a machine or a building site.
   */
  owned: Stock;
  /** Owner only. Same loose goods as the end report, including held goods and paid freight.
   * A bid override is needed only if the public ladder would miss fills or cross our own order. */
  liquidation?: {
    total: Stock;
    bids: Partial<Record<Good, { levels: Level[]; ownBid: number | null }>>;
    /** Eligible asks by pickup station. Equal prices prefer that station before price/time continues. */
    asks: Partial<Record<Good, { levels: Level[]; ownAsk: number | null }[]>>;
    orderLimit: boolean;
  };
  depot: {
    /** What lies at each station of the map, and the part of it promised to open sell orders and bots on their way. */
    stations: { stock: Stock; held: Stock }[];
    /** Space kept for open buy orders, goods on a freighter and bots bringing cargo. */
    incoming: number;
    /** For the goods at all stations together. */
    capacity: number;
    /** Null once fully expanded. */
    expansion: { cost: Stock; adds: number } | null;
  };
  /** Open orders, and the last 20 that closed. */
  orders: Record<OrderId, OrderView>;
  /** Paid deliveries belong only to this seat, including after an order scrolls out of history. */
  purchases?: Record<OrderId, PurchaseView>;
  /**
   * What you bought at the other station and a freighter brings to the one you chose. It is yours and paid for, and in none
   * of the other lists until it is there. From then on it lies in the depot, and stays here for a minute as `ready`.
   */
  freight?: Record<number, { good: Good; qty: number; to: number; due: Tick; ready?: true }>;
  /** Your last 40 trades, by rising number. */
  fills: Record<number, FillView>;
  /** Unfinished transfers between two of your ships, or a ship and the depot. */
  transfers: Record<number, TransferView>;
  /** Latest successful manual deliveries of this seat, oldest first. */
  completedTransfers?: CompletedTransfer[];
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
  /** The hull point, in world units from the corner of cell (0, 0), that sits at `x`, `y`. Never changes. */
  pivot: Cell;
  /** Distance from the pivot to the farthest corner. */
  radius: number;
  /** Nobody steers it: no working command module. Drills can take it apart once it is abandoned. */
  derelict: boolean;
}
export type ShipView = OwnShipView | RivalShipView;

export interface RivalShipView extends ShipBase {
  own: false;
  modules: Record<ModuleId, RivalModuleView>;
}
/** Visual state of a physical wheel. Torque is its signed fraction of full
 * hull torque. Angles are local radians on the simulation clock. */
export interface Rotor {
  at: Tick;
  torque: number;
  speed: number;
  angle: number;
  /** Travel on the last three ticks, newest first, for the pose buffer. */
  travel: [number, number, number];
}

export interface RivalModuleView {
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  /** From 1 to 100. Draw cracks below 75, 50 and 25. Under 30 it stops working. */
  health: number;
  /** Running right now, as anyone can tell by looking at it. */
  running: boolean;
  /** Only on thrusters, see `OwnModuleView.burn`. */
  burn?: [push: number, swing: number];
  rotor?: Rotor;
  /** Only on guns, see `OwnModuleView.aim`. */
  aim?: number;
}

export interface ProductionView {
  job?: number;
  id: number;
  good: FabGood;
  kind: 'make' | 'maintain';
  qty: number;
  made: number;
  aboard: number;
  paused: boolean;
  batches: Stock;
  missing: Stock;
  /** Uncovered inputs for one more output batch, if the host could forecast. */
  nextMissing?: Stock;
  machines: ModuleId[];
  status: 'done' | 'paused' | 'stocked' | 'building' | 'setup' | 'working' | 'hauling' | 'waiting' |
    'tier' | 'manual' | 'off' | 'route' | 'power' | 'crew' | 'storage' | 'inputs';
}

/** The one job that makes what the committed rooms of a ship lack. It is there until they stand or it is cancelled. */
export interface ConstructionJobView {
  /** Batches finished for it. */
  made: number;
  paused: boolean;
  status: ProductionView['status'];
  /** At work for it now, also aboard other own ships beside this one. */
  machines: { ship: ShipId; module: ModuleId }[];
  /** Batches that are left to make. */
  batches: Stock;
  /** What it lacks and no fabricator can make. It never buys or mines any. */
  missing: Stock;
}

export interface OwnShipView extends ShipBase {
  /** A reachable emergency bot hatch. No passengers. */
  emergency?: { module: ModuleId; ready: Tick };
  /** This company's original starter freighter, even if renamed. */
  courier?: true;
  own: true;
  /** Finite, in order. Empty when holding position. */
  route: WaypointView[];
  activity: ShipActivity;
  /** Last incoming hostile shot, only during the engagement. No attacker or position. */
  attackedAt?: Tick;
  /** How it handles with its current cargo, working thrusters and damage. */
  handling: Handling;
  /** Too fast or spinning too quickly to lay a separate foundation. */
  launchBlocked?: true;
  /** At rest for the helm and activity indicator. */
  still: boolean;
  stance: Stance;
  target: ShipId | null;
  /** The attack order, the plan it interrupted and how it ended. Not there without any of them. */
  combat?: import('./combat').CombatView;
  /** Bots bring in loose goods floating near this ship. */
  collect: boolean;
  privateStock?: true;
  production?: ProductionView[];
  automation?: import('./automation').AutomationView;
  /** Host forecast for the committed plan, including intermediate ingredients. */
  materials?: {
    needed: Stock;
    aboard: Stock;
    nearby: Stock;
    depot: Stock;
    incoming: Stock;
    missing: Stock;
    batches: Stock;
    machine?: { ship: ShipId; module: ModuleId; tier: Tier };
    queue?: { made: number; paused: boolean; waiting: boolean };
  };
  construction?: ConstructionJobView;
  /** What its bots can reach through an airlock right now. */
  /** `station` is the number of the one that its bots can cross to. */
  near: { ships: ShipId[]; station: number | null; wrecks?: RockId[] };
  /** The wreck that one of its bots is on the way to. */
  claim?: RockId;
  /** Installed modules, whole or damaged. */
  modules: Record<ModuleId, OwnModuleView>;
  /** Planned modules that still wait for materials. They become modules at once when those arrive. */
  ghosts: Record<ModuleId, GhostView>;
  cargo: CargoView;
  energy: EnergyView;
  /** Owner-only counts for this hull. Excludes all cargo transfers. */
  flow?: ShipFlow;
  /** Bots that live here, how many of them rest, and how many posts are staffed out of those wanted. */
  crew: { bots: number; resting: number; staffed: number; posts: number };
  /** Only on a ship with a berth. */
  life?: LifeView;
  /** Free inputs in direct reach of this ship, including unlocked production output. */
  buildStock?: Stock;
  /** Refitting can reuse this plan's allocation, but not the share forecast for other work. */
  planSupply?: BuildSupply;
  /** Materials its ghosts and damaged modules still need, beyond what is free on board. */
  shortfall: Stock;
}

export type ShipActivity =
  | 'holding'
  | 'moving'
  | 'mining'
  /** Has a target. Its guns fire as soon as it is in range. */
  | 'fighting'
  /** A new ship that still lacks something it needs to work. */
  | 'foundation'
  | 'noCommand'
  /** Nobody at the controls yet. */
  | 'noPilot'
  | 'noThrust'
  | 'noSteering'
  /** Command or every thruster is out of energy. Bots are bringing more, if there is any. */
  | 'noEnergy';

export interface WaypointView {
  kind: 'move' | 'mine' | 'depot' | 'attack';
  x: number;
  y: number;
  heading: number;
  /** The rock or ship it refers to. */
  target: RockId | ShipId | null;
  /** For an attack: the module it goes for. */
  module?: ModuleId;
  /** Rough travel time from the previous stop, in ticks. */
  eta: number;
}

/** Everything in the storage rooms of one ship. */
export interface CargoView {
  stock: Stock;
  /** The part of `stock` already promised to a job. */
  held: Stock;
  /** Goods bots are bringing. */
  incoming: Stock;
  /** Stacks in use, stacks altogether and units to a stack. */
  used: number;
  slots: number;
  size: number;
}

/** Whole units completed or consumed in the actual observation window. */
export interface MaterialFlow {
  ticks: Tick;
  made: Stock;
  used: Stock;
}
export interface ShipFlow extends MaterialFlow {
  /** Ore freed by this ship's drills, before collection. */
  mined: Stock;
}

/** Actual rates per simulated second, over the same window as ship flow. */
export interface EnergyView {
  /** Installed reactor nameplate output, even if switched off. */
  rated?: number;
  /** All module stores. Carried energy is separate, never an expense. */
  buffer?: { stored: number; capacity: number; carried: number };
  /** Only enabled rooms below minimum operating charge. Packet quantities
   * are in energy units and include assignments awaiting pickup. */
  delivery?: { rooms: number; needed: number; assigned: number };
  output: number;
  used: number;
  /** Waiting in reactors. */
  stored: number;
  capacity: number;
  /** Waiting in battery rooms. Absent without one. */
  kept?: { stored: number; capacity: number };
}

export interface OwnModuleView {
  /** Present only on an installed Automation Core. */
  automationPowered?: boolean;
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  /** From 1 to 100. Draw cracks below 75, 50 and 25. Under 30 it stops working. */
  health: number;
  /** Switched on. */
  on: boolean;
  priority: Priority;
  /** What it is doing, and everything that keeps it from working, most important first. */
  status: Status;
  /** Bots standing at its posts, posts, and bots on their way to one. Only on modules with posts. */
  staff?: { have: number; need: number; coming: number };
  /** On modules that use, make or keep energy. `stored` is rounded up to a twentieth, except in a battery room, which only gains and loses whole packets. */
  energy?: { stored: number; capacity: number; incoming: number };
  /** Loaded and ready to use: ingredients, or steel for shots. `want` is what its bin aims to hold. */
  input?: { stock: Stock; want: Stock; incoming: Stock };
  /** Finished goods waiting for a bot. */
  output?: Stock;
  fab?: {
    auto?: boolean;
    work?: { order: number; job?: number; manual: FabGood | null; limit: number | null };
    queue?: { site: ShipId; manual: FabGood | null; limit: number | null; paused: boolean };
    good: FabGood | null;
    /** What it is set up for, or is being set up for. It keeps that without a recipe too. See `changeTime`. */
    set: FabGood | null;
    tier: Tier;
    /** It is being set up for another recipe, and makes nothing before then. */
    changing: { until: Tick } | null;
    /** Stops when the ship has this many. Null for no limit. */
    limit: number | null;
    /** What counts towards the limit now: on board, being carried and being made. */
    have: number;
    batch: Progress | null;
    /** Counts by good across changes of recipe. */
    flow?: MaterialFlow;
    /** Selected recipe's actual units per minute and nominal full speed. */
    rate: number;
    bestRate: number;
  };
  storage?: {
    /** Bots outside cannot deliver into this room at present. */
    blocked?: true;
    /** `slots` long. Place stack `i` at `spotIn(module, slotSpots(type)[i])`, on level `levelOf(type, i)` of a high-density one. */
    stacks: (Stack | null)[];
    /** Units in a full stack. Food and water have smaller ones, see `stackSize`. */
    size: number;
    /** What comes aboard goes here first. */
    first?: true;
    /** The lift is under way until that tick, and so many bots wait for it. */
    lift?: { until: Tick; waiting: number };
    /** Goods it takes. Null for everything. */
    allow: Good[] | null;
    held: Stock;
    incoming: Stock;
  };
  /** Rooms for people in a colony match. What bots bring them is in `input`, and food from a greenhouse in `output`. */
  living?: LivingView;
  /** The cell of a rock it is cutting. */
  drill?: { rock: RockId; x: number; y: number; cut: Progress } | null;
  /**
   * Paid fraction of full thrust (0 to 1) and the actual signed fraction of
   * the installed nozzle’s travel, clockwise positive in the module's local frame.
   */
  burn?: [push: number, swing: number];
  rotor?: Rotor;
  /** On guns: the heading it points at, on the hull (0 is where the hull faces), or absent. */
  aim?: number;
  /** On guns and interceptors after a shot: the tick they can fire again. */
  ready?: Tick;
  /** Materials it lost to damage and still lacks. Bots bring them when there are any. */
  lacks?: Stock;
  /** Replacement parts assigned to bots, separate from cargo and bin deliveries. */
  repairing?: Stock;
  repairSupply?: BuildSupply;
  /** A new place it will move to as soon as that is possible. */
  moveTo?: { x: number; y: number; rot: Rot };
  /** It will be taken apart as soon as that is possible. */
  leaving?: true;
}
export type Stack = [good: Good, n: number];

/** Work that runs evenly between changes. See `progressAt`. */
export interface Progress {
  /** From 0 to 1 at tick `at`. */
  done: number;
  at: Tick;
  /** Added each tick. 0 while it stands still. */
  pace: number;
}
export const progressAt = ({ done, at, pace }: Progress, tick: number) =>
  Math.max(0, Math.min(1, done + (tick - at) * pace));

/** A share of free goods for this work after deliveries and core reservations.
 * Available is the reachable part of owned. These estimates do not lock goods. */
export interface BuildSupply {
  available: Stock;
  owned: Stock;
}

export interface GhostView {
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  /** Already brought here from another ship or the depot. */
  delivered: Stock;
  /** Bill less delivered. Includes incoming goods and the core reservation. */
  wanting: Stock;
  /** The part of `wanting` bots are carrying here now. */
  incoming: Stock;
  /** Only on rooms that a new ship cannot do without: the part of `wanting` that is set aside for it and not on the way yet. */
  core?: Stock;
  /** Share of uncommitted goods in the construction queue. */
  supply?: BuildSupply;
  /** The owner's current construction order. Recomputed from physical stock and jobs. */
  build?: { rank: number; priority: Priority; status: 'ready' | 'hauling' | 'waiting' | 'short' | 'blocked' };
  /** Owner-only explanation for an uncovered ingredient on a real hull. */
  blocker?: { ship: ShipId; good: Good; reason: 'reserved' | 'sharing' | 'motion' | 'port' | 'range' | 'path' | 'crew' | 'store' };
  /** What holds it up. `support` waits for the module that will connect it. */
  waits: 'materials' | 'support' | 'space' | 'stop';
}

export interface CompletedTransfer {
  id: number;
  from: AutomationEndpoint;
  to: AutomationEndpoint;
  goods: Stock;
}

export interface TransferView {
  /** Owner only. Omitted for routes without a depot team. */
  depotBots?: number;
  /** Part of the count above. A ship left or its storage became unavailable. */
  returningBots?: number;
  /** Manual quantities, including between last handover and job removal. */
  manifest?: Stock;
  automatic?: OrderId;
  /** The station that is one of its ends. */
  station?: number;
  from: ShipId | 'depot';
  to: ShipId | 'depot';
  /** Units left to pick up, units in bots' hands and units delivered. */
  left: Stock;
  carried: Stock;
  moved: number;
  /** Present only until the last delivery becomes a normal order. */
  sale?: { bids?: SaleLevel[]; good: Good; qty: number; ready: number; limit: number | null; stop: number | null; fetching: boolean };
  /** With the colony: the goods change hands for money. `cash` is what was paid so far, in cents. */
  deal?: { side: Side; limit: number | null; cash: number };
  state: 'moving' | 'outOfRange' | 'noStock' | 'noRoom' | 'noBots' | 'noAirlock' | 'noDeal';
}

export type Place = { ship: ShipId; module: ModuleId } | { pile: PileId } | { rock: RockId } | 'depot';

/** What bots do. */
export type Task =
  /** Standing at a post, or on the way there. */
  | 'operate'
  | 'energy'
  /** Ingredients and steel for shots. */
  | 'supply'
  /** Finished goods into storage. */
  | 'store'
  /** Loose goods from space. */
  | 'collect'
  /** Taking over a wreck. */
  | 'claim'
  | 'transfer'
  | 'build'
  | 'repair'
  /** Goods a storage room no longer takes, into another one. */
  | 'sort';

/**
 * Where a bot is. Aboard it follows `path`, one point every `PACE` ticks from
 * `start`, and stands still at the end. Points are in cells on the hull grid.
 * Outside it flies straight. `botAt` in `shared/bots.ts` works all of it out.
 */
export type BotPlace =
  | { ship: ShipId; path: [x: number, y: number][]; start: Tick }
  | { from: Cell; to: Cell; start: Tick; end: Tick }
  | 'depot';

export interface BotView {
  /** A borrowed depot worker has no ship or bunk (-1 in home). */
  depot?: number;
  /** The quarters it lives in. */
  home: { ship: ShipId; module: ModuleId };
  place: BotPlace;
  carrying: { good: Good; n: number } | 'energy' | null;
  /** Null while it rests or walks home. */
  task: Task | null;
  /** `working` at a post, repairing, loading or unloading. `act.do` says which. */
  step: 'toSource' | 'toTarget' | 'working' | 'home' | 'resting';
  /** The good this job is about, also before it has picked it up. */
  good: Good | null;
  from: Place | null;
  to: Place | null;
  /** What it does with its hands right now, or did last. Null before its first job and after a job that failed. */
  act: ActView | null;
}
/**
 * One thing a bot does while it stands still. It goes on at tick `t` when
 * `start <= t` and `end` is null or later than `t`. After that it stays here
 * until the bot does something else, so that a view that came late still tells.
 */
export interface ActView {
  /**
   * `pickUp`: its hands are empty until `end`. `putDown`: they are full until
   * `end`. `repair`: the material went in at `start`, the strength comes at
   * `end`. `operate`: it stands at a post, and `end` is null.
   */
  do: 'pickUp' | 'putDown' | 'repair' | 'operate';
  /** What it handles. Null for work with bare hands. */
  good: Good | 'energy' | null;
  /** Units, or energy. What it means to move while it goes on, what it really moved once it is over. 0 when nothing fitted. */
  n: number;
  at: Place;
  start: Tick;
  end: Tick | null;
}
export interface OtherBotView {
  owner: Seat;
  place: BotPlace;
  /** It carries something. Nobody but its owner knows what. */
  loaded: boolean;
}

/** Something that happened to a module. Nothing in a view comes or goes without one of these, except by sight. */
export interface EventView {
  tick: Tick;
  /**
   * `removed`: taken apart by its owner. `destroyed`: shot away. `brokeOff`: `n`
   * modules lost touch with the ship, and drift as the wreck `rock`, fell to
   * pieces when there is none, or fly on as a ship. `repaired`: whole again.
   */
  what: 'built' | 'moved' | 'removed' | 'destroyed' | 'brokeOff' | 'repaired';
  ship: ShipId;
  /** Of a piece that broke off, one of its modules. */
  module: ModuleId;
  type: ModuleType;
  /** Its place on the hull, after a move the new one. */
  x: number;
  y: number;
  rot: Rot;
  /** Its middle in the world at that moment, for when the ship is gone. */
  at: Cell;
  /** Where it was before it moved. */
  was?: { x: number; y: number; rot: Rot };
  n?: number;
  rock?: RockId;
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

/** Letters used in `RockView.cells`: '.' for nothing, '#' for solid rock or hull scrap, then one for each good. */
export const ROCK_LETTERS = '.#';
export interface RockView {
  kind: 'asteroid' | 'wreck';
  /** Pose when last seen. While `live`, draw from `session.poses` like a ship. */
  x: number;
  y: number;
  heading: number;
  sighting: number;
  at: Tick;
  /** The point of its own grid, in world units, that sits at `x`, `y`. */
  pivot: Cell;
  radius: number;
  /**
   * One string per row, one letter per cell of 1 by 1 hull cells. '.' is empty
   * and '#' is rock. A letter from 'a' on is an ore chunk of `GOODS[code - 97]`.
   * While the rock is out of sight every solid cell shows as '#'.
   */
  cells: string[];
  /** Goods known to be in it. Stays known when it is out of sight. */
  ores: Good[];
  /** Exact units left. Null while it is out of sight. */
  stock: Stock | null;
  seen: Tick;
  /** Inside your sight right now. */
  live: boolean;
  /**
   * It was drifting when it was last seen or announced. `x`, `y` is where it should come to rest by
   * that, at this tick. Nobody has looked since.
   */
  due?: Tick;
  /** What is still whole in a wreck, while it is in sight. Without it nobody can take the wreck over. */
  ship?: WreckView;
}
export interface WreckView {
  name: string;
  /** Who ran it last. */
  owner: Seat;
  /** Its rooms, in the cells of the wreck. */
  rooms: (Placed & { health: number })[];
  /** Everything that lies in them. */
  cargo: Stock;
}
export const rockGood = (letter: string): number | null =>
  letter === '.' || letter === '#' ? null : letter.charCodeAt(0) - 97;

export interface PileView {
  good: Good;
  n: number;
  /** It drifts from `from` to `x`, `y` between two ticks, then stays. */
  from: Cell;
  x: number;
  y: number;
  start: Tick;
  end: Tick;
}

/** Price in cents, total units at that price from everybody, and for goods on offer the station where they lie. */
export type Level = [price: number, qty: number, station?: number];
/** A small history of the fills that aged out of the live minute chart.
 * Store the last execution and sum of units, only for intervals with fills.
 * Merge neighbouring time buckets when needed. Never pad inactive periods. */
export interface EarlierTrades {
  span: number;
  bars: [start: Tick, close: number, volume: number][];
}

export interface BookView {
  /** Only in the end report of long games. */
  earlier?: EarlierTrades;
  /** The ten best prices, best first. Owners are never shown. */
  bids: Level[];
  asks: Level[];
  /** All units on each side, also beyond those levels. For goods on offer a number for each station. */
  depth: { bids: number[]; asks: number[] };
  last: { price: number; qty: number; tick: Tick } | null;
  /** Units traded since the match began. */
  volume: number;
  /** Last 20 trades, oldest first: tick, price, units, side that crossed the spread, station where the goods lay. */
  trades: [tick: Tick, price: number, qty: number, side: Side, station: number][];
  /** One entry per minute that had a trade, oldest first. At most 60. */
  candles: [start: Tick, open: number, high: number, low: number, close: number, volume: number][];
}

/** Why the rest of an order was cancelled. */
export type Unfilled =
  /** Nobody offers (or wants) any more at any price. */
  | 'noOffers'
  /** The next unit costs more than what is left of the budget. */
  | 'budget'
  /** Other offers are worse than the price limit you set. */
  | 'price'
  /** The next offer is your own. */
  | 'ownOrder'
  /** You cancelled it. */
  | 'cancelled';

export interface PurchaseView {
  good: Good;
  station: number;
  ship: ShipId | null;
  lost?: true;
  paid: number;
  delivered: number;
  loading: number;
  transit: number;
  due?: Tick;
  status: 'Waiting for fill' | 'In transit' | 'Ready for pickup' | 'Waiting for range' | 'Waiting for space' |
    'Waiting for bots' | 'Loading' | 'Complete' | 'Ship lost' | 'Released';
  available: { fill: number; trip: number; qty: number }[];
}
export interface OrderView {
  soldFrom?: number;
  kind: OrderKind;
  side: Side;
  good: Good;
  /** For a sale where the goods lie, for a purchase where you want to fetch them. */
  station: number;
  qty: number;
  filled: number;
  /** Null for a market order, which takes any price. */
  limit: number | null;
  stop: number | null;
  maxSpend: number | null;
  /** Cents paid or received so far. */
  cash: number;
  placed: Tick;
  /** Waiting means its stop price has not traded yet. */
  state: 'waiting' | 'open' | 'filled' | 'cancelled';
  /** Set when it closed with units unfilled. */
  why: Unfilled | null;
}
export interface FillView {
  tick: Tick;
  order: OrderId;
  side: Side;
  good: Good;
  /** The same as in its order. */
  station: number;
  qty: number;
  price: number;
}

/** A funded buyer from outside the belt. It bids on the same book as everyone else and takes goods at any station. */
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
  /** The gun or interceptor it came from, while that ship is in sight. */
  gun?: { ship: ShipId; module: ModuleId };
  from: Cell;
  to: Cell;
  fired: Tick;
  lands: Tick;
  /** `blocked`: rock, a wreck or a protected ship stopped it, and nothing was harmed. */
  result: 'flying' | 'hit' | 'shielded' | 'intercepted' | 'blocked' | 'missed';
  /** The ship and module it really struck, whatever it was aimed at. Missing while that ship is out of sight. */
  ship?: ShipId;
  module?: ModuleId;
  /** The shield module that took all of it (`shielded`) or a part of it (`hit`). */
  shield?: ModuleId;
  /** The rock or wreck that stopped it, while that is in sight. */
  rock?: RockId;
}

export type NoticeCode =
  | 'depotFull'
  | 'quasarHit'
  | 'storageFull'
  | 'rockEmpty'
  | 'noEnergy'
  | 'unreachable'
  | 'missingParts'
  | 'moduleBuilt'
  | 'shipReady'
  /** A bot got into a wreck first, and it is yours. */
  | 'claimed'
  /** Somebody else got in first, or it is gone or out of reach. */
  | 'claimFailed'
  /** Nobody looked after a wreck you had taken over. */
  | 'abandoned'
  /** You had no ship left that flies, so a new one was sent to your start. */
  | 'relief'
  | 'arrived'
  /** Something solid is in the way, and the ship gave up on that stop. */
  | 'blocked'
  | 'attacked'
  /** The module your ship was told to attack is gone, and so is the order. */
  | 'targetGone'
  | 'moduleLost'
  /** Quarters were destroyed and `n` bots went with them. */
  | 'botsLost'
  /** Damage cut a part of this ship off, with `n` modules in it. */
  | 'brokeOff'
  | 'shipLost'
  | 'transferDone'
  | 'orderFilled'
  | 'orderPartial'
  /** The rest of a waiting order was cancelled when it woke up. */
  | 'orderCut'
  /** A freighter brought `n` units of what you bought. They lie at that station now. */
  | 'freightIn'
  | 'stopTriggered'
  | 'contractPosted'
  | 'contractFilled'
  /** A rich rock has drifted into the belt. */
  | 'rockSighted'
  | 'rivalSighted'
  | 'projectPart'
  // Only in a colony match. `n` counts people, `price` is money in cents.
  | 'boarded'
  | 'delivered'
  /** The colony paid less than you asked for, so they came back aboard. */
  | 'turnedBack'
  | 'personDied'
  | 'rescued'
  /** The air, food or water of a ship runs out. `good` is missing for air. */
  | 'supplyLow'
  /** The colony bought or sold `n` units of `good`. */
  | 'dealDone'
  /** Two passengers had a fight, and one of them was hurt. */
  | 'quarrel'
  | 'minutesLeft'
  | 'extended'
  /** Pirates came into the belt, `n` ships of them. */
  | 'raidersSighted'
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
  /** What that module is, also when it is gone. */
  type?: ModuleType;
  good?: Good;
  n?: number;
  price?: number;
  /** Private to this seat. Fill totals are cumulative for the order. A stop's hit is a trade price, never a fill. */
  order?: { id: OrderId; side: Side; qty: number; cash?: number; hit?: number; cut?: Unfilled };
  seat?: Seat;
  rock?: RockId;
  station?: number;
}

export interface ResultView {
  tick: Tick;
  /** More than one seat when projects came online in the same tick. Empty for a draw. */
  winners: Seat[];
  /** `cash`: the time was up, and they had the most money. */
  reason: 'project' | 'draw' | 'conceded' | 'cash';
}

/** Latest position samples of ships and rocks that move. Safe to lose. See `PoseBuffer`. */
export interface PoseFrame {
  /** New for every connection. */
  epoch: number;
  tick: Tick;
  poses: [body: ShipId | RockId, sighting: number, x: number, y: number, heading: number][];
}

/** A neutral factory. What its fabricators make and which of them run is all of it that changes during a match. */
export interface FactoryView {
  name: string;
  x: number;
  y: number;
  heading: number;
  /** The hull point at `x`, `y`, and the distance from it to the farthest corner. */
  pivot: Cell;
  radius: number;
  makes: Good[];
  modules: Record<ModuleId, RivalModuleView>;
}
