import type {
  ActView,
  AutomationPlan,
  CompletedTransfer,
  EarlierTrades,
  Cell,
  EventView,
  GameMode,
  ModuleType,
  Notice,
  OrderKind,
  SaleLevel,
  Placed,
  Priority,
  ProjectSpec,
  ResultView,
  RivalDifficulty,
  PirateDifficulty,
  Rot,
  Side,
  Stance,
  StartingMap,
  Task,
  Tick,
  Tier,
  Unfilled,
} from '../shared';
import type { Bag } from './bag';
import type { Air, ColonyState, Rooming } from './colony/state';
import type { Talk } from './hearsay';
import type { Streams } from './random';
import type { Tally } from './tally';
import type { FlowMeter } from './throughput';
import type { VolumeLedger } from './volume';

/** Only Authority.restore can step a schema 15 state, to finish the journal
 * written before shared pickups and production queues were introduced. */
export const replaying34 = (state: State) => state.schema === 15;

/** Synchronous journal replay only. A restored live match uses the current crew. */
const previousCrew = new WeakSet<State>();
export const replaying42 = (state: State) => previousCrew.has(state);
export function withCrew42<T>(state: State, play: () => T): T {
  if (previousCrew.has(state)) return play();
  previousCrew.add(state);
  try {
    return play();
  } finally {
    previousCrew.delete(state);
  }
}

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
  practice: boolean;
  /** Which game it is, for good. */
  mode: GameMode;
  /** Absence preserves pre-raid Warp and the original steel-only Colony schedule. */
  pirates?: PirateDifficulty;
  /** Only in a colony match: the clock, everybody who is no bot, and what the colony remembers. */
  colony?: ColonyState;
  streams: Streams;
  project: ProjectSpec;
  world: World;
  /** Host only until the result. Live views can learn discovered place names. */
  startingMap?: StartingMap;
  corps: Corp[];
  /** Corporations by seat, then the market's own traders. */
  accounts: Account[];
  hulls: Hull[];
  rocks: Rock[];
  piles: Pile[];
  /** Hulls and rocks count from the same counter. */
  nextBody: number;
  nextModule: number;
  nextBot: number;
  /** Each exchange owns a consecutive range of bot IDs. A borrowed worker joins
   * the cargo owner's physical bot list until back at this depot empty. */
  depotCrews?: { first: number; nextSeat: number; last: Record<number, number> }[];
  nextPile: number;
  /** Rich rocks still to drift in. Never sent to anyone. */
  arrivals: Arrival[];
  books: Book[];
  volumes?: VolumeLedger;
  /** Time priority for the next order on any book. */
  sequence: number;
  contracts: Contract[];
  /** Only used with more than one station. */
  freight: { next: number; trips: Trip[] };
  shots: Shot[];
  /** Only with a quasar. */
  bolts?: Bolt[];
  /** What happened to modules lately. For drawing only. */
  events?: { next: number; list: Happening[] };
  nextShot: number;
  /** Neutral factories beside the stations. Matches from before there were any have none. */
  firms?: Firm[];
  ledger: Ledger;
  result: ResultView | null;
}

export interface Station {
  x: number;
  y: number;
  radius: number;
  /** No fighting inside this distance from its middle. */
  safe: number;
  /** The colony. It is the last one, and no exchange: no orders, no freighters and no goods of companies. See `exchanges`. */
  colony?: true;
}
/** It stands still, is solid as far as `radius`, and its bolts go as far as `reach`. */
export interface Quasar {
  x: number;
  y: number;
  radius: number;
  reach: number;
}
/** Flies out from the middle of the quasar, at the same speed as every other. */
export interface Bolt {
  id: number;
  heading: number;
  fired: Tick;
  /** What shields have left of it. */
  damage: number;
  /** Where and when it ended before its time. */
  end?: { x: number; y: number; tick: Tick; hull?: number; part?: number; shield?: number; rock?: number };
}
export interface World {
  radius: number;
  /** How far out ships can fly, where that is further than the edge of the belt. Rocks and fog stay inside it. */
  reach?: number;
  /** Where goods are traded. Cash and storage space count for all of them together, goods lie at one of them. */
  stations: Station[];
  /** The middle of the belt shoots, in newer matches. */
  quasar?: Quasar;
  /** Bare rock around stellium that drifts in, in cells. */
  shell?: number;
  /** By seat. */
  zones: { x: number; y: number; radius: number }[];
}

export interface Corp {
  seat: number;
  name: string;
  human: boolean;
  /** Only stored for nonstandard rivals. Older saves retain their original decisions. */
  difficulty?: RivalDifficulty;
  conceded: boolean;
  /** The pirates of a match. They are no company, but have a seat after all of them. */
  raider?: true;
  offersDraw: boolean;
  /** Nobody can fire at its ships before this tick, nor they at anyone. */
  truce: Tick;
  /** It took its last working command module apart itself, so it gets no truce for that. */
  exposed: boolean;
  /** What it did, for the end of the match. Missing in matches from before this was counted. */
  tally?: Tally;
  /** It took the last reactor or the last quarters apart itself, so it gets no new ship for that. Until it has a whole one. */
  stripped?: true;
  /** How many ships it got after losing its last one, and the tick when the next one comes. */
  reliefs: number;
  relief: Tick | null;
  nextTransfer: number;
  transfers: Transfer[];
  completedTransfers?: CompletedTransfer[];
  /** Independent of the bounded market history and the lifetime of a ship. */
  purchases?: Purchase[];
  bots: Bot[];
  /** Fabricators it took apart a moment ago, see `takenApart`. */
  apart?: { tier: Tier; set: number; until?: Tick; gone: Tick }[];
  /** When each request still waiting for a bot first appeared. */
  waits: Record<string, Tick>;
  /** One string per row of fog tiles. */
  fog: string[];
  finds: Find[];
  contacts: Contact[];
  notices: Entry[];
  nextNotice: number;
  /** What a rival remembers. Null for people. */
  mind: unknown;
}

/** A rock as this corporation knows it. */
export interface Find {
  rock: number;
  kind: Rock['kind'];
  x: number;
  y: number;
  heading: number;
  pivot: Cell;
  radius: number;
  /** The outline last seen. Null while it is in sight. */
  shape: string[] | null;
  ores: number[];
  sighting: number;
  seen: Tick;
  live: boolean;
  /** Its speed at the last look, while it drifts in sight. */
  drift?: [vx: number, vy: number];
  /**
   * It was drifting when it was last seen or announced. The place is then where it comes to rest if
   * nothing pushes it, worked out from that look alone, and this is when.
   */
  due?: Tick;
}
/** A rival hull as this corporation knows it. */
export interface Contact {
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
export interface Entry extends Omit<Notice, 'good'> {
  id: number;
  good?: number;
}

/** Anything solid that moves. */
export interface Body {
  id: number;
  /** World place of its pivot, and its heading. */
  x: number;
  y: number;
  heading: number;
  /** World units a second at the centre of mass, and heading units a second. */
  vx: number;
  vy: number;
  spin: number;
  /** The last tick its place changed. */
  moved: Tick;
}

export interface AutomationJob {
  id: number;
  plan: AutomationPlan;
  paused?: true;
  active?: true;
  /** An industrial job owns an ordinary physical production order. */
  order?: number;
  movement?: import('./automation-movement').MovementState;
}

/** One for the whole committed plan of a ship, so asking for it again changes nothing. It owns no goods and
 * keeps no amounts: what is left to make is worked out from the plan, the stores and the claims each time. */
export interface ConstructionJob {
  /** Batches finished for it. */
  made: number;
  paused?: true;
  /** Machines that got a recipe by hand since it was asked for. It leaves those alone. */
  without?: number[];
}

export interface ProductionOrder {
  job?: number;
  id: number;
  kind: 'make' | 'maintain';
  good: number;
  qty: number;
  /** Only actual units completed for this order, never ingredients or forecasts. */
  made: number;
  paused?: true;
}

export interface Hull extends Body {
  /** Match tick at which another bot can cross the emergency hatch, either way. */
  commandReady?: Tick;
  /** Issued freighter. A name or a player-built copy cannot create one. */
  courier?: true;
  owner: number;
  name: string;
  /** The hull point at `x`, `y`. Fixed for good. */
  pivot: Cell;
  parts: Part[];
  /** New modules that still lack materials or a place to hold on to. */
  ghosts: Ghost[];
  /** Goes up when its parts change. */
  revision: number;
  /** What its bots had to go by when they last got their jobs. See `looks.ts`. */
  seen?: number;
  route: Waypoint[];
  stance: Stance;
  target: { hull: number; part: number | null } | null;
  combat?: import('./engagement').Combat;
  /** The last rival that fired at this hull. */
  provoked: { hull: number; tick: Tick } | null;
  /** Bots bring in loose goods. */
  collect: boolean;
  /** Opt out of donating to other ships. A manual transfer is always explicit. */
  privateStock?: true;
  /** Production belongs to the original hull when a ship breaks apart. */
  production?: { next: number; orders: ProductionOrder[] };
  automation?: { next: number; jobs: AutomationJob[] };
  /** Makes what the committed rooms of this ship lack. */
  construction?: ConstructionJob;
  /** When it last touched something solid. */
  touched: Tick | null;
  /** True until everything it needs to work is there. */
  foundation: boolean;
  /** Finish the original layout at the site the builder placed within airlock range. */
  launching?: true;
  /** The wreck that one of its bots is to take over. */
  claim?: number;
  /** The wreck it flies to for the people in it. Only in colony matches. */
  rescue?: number;
  /** It was a wreck, and has no helm of its own yet. The tick when somebody of its company was last near it. */
  claimed?: Tick;
  /** Private rolling operational history, independent of flight estimates. */
  meter?: FlowMeter;
  /** Ten one-second buckets of energy used. */
  used: number[];
  /** Air for people, all in one reserve for the whole ship. Not there without a generator. */
  air?: Air;
}

/** Host simulation state only. An initial guess, never a pending thrust command. */
export interface PoseSeed {
  tick: number;
  /** Hull/goal, actuator order and the expected paid state of its jets. */
  key: number[];
  /** Positive for a terminal dual, zero for the four-second input grid. */
  time: number;
  values: number[];
}

export interface Waypoint {
  prediction?: PoseSeed;
  kind: 'move' | 'mine' | 'depot' | 'attack';
  x: number;
  y: number;
  heading: number | null;
  /** The rock or hull it is about. */
  target: number | null;
  /** For an attack: the part to aim at. */
  aim?: number;
  /** A pose for the fight that was on, and no part of a plan. */
  maneuver?: true;
  /** Set by the match before its first tick and not by a player. A flight job takes over from it. */
  opening?: true;
  /** While something is in the way: since when, and where the ship was then. */
  held?: { since: Tick; x: number; y: number };
  /**
   * What it has made up its mind to do on the way to a place: the speed that it wants, and which way it pushes for that. After that
   * it drifts until it brakes. `go` and `end` are how far beside its nose it pushes for the one and for the other, in heading units.
   */
  course?: {
    x: number; y: number; vx: number; vy: number; to: number; go: number; end: number; braking: boolean;
    /** First tick spent holding the brake heading for a known incoming packet. */
    waiting?: Tick;
  };
  /** Nobody said how it should lie there. The autopilot settles that once nothing lies in between any more. */
  free?: true;
  /** The pilot chose the heading before another point was queued. */
  autoHeading?: true;
  /** Last tick a powered manoeuvre had to wait for a thruster delivery. */
  dry?: Tick;
  /** It is on the last stretch, sliding into place. */
  slide?: boolean;
  /** Where the way bends around solid things, the goal last. */
  way?: { x: number; y: number }[];
  /** That way has little room beside it, because there was none with more. */
  tight?: true;
  /** Since when it has been sliding away from something it lay beside. */
  off?: Tick;
  /** For an attack from behind a rock: where to stand instead, seen from the target. */
  spot?: { x: number; y: number };
}

export type Stacks = ([good: number, n: number] | null)[];

export interface Part {
  id: number;
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  hp: number;
  /** Materials physically in it. Less than its bill after damage. */
  made: Bag;
  on: boolean;
  priority: Priority;
  energy: number;
  /** Energy drawn in fractions of a unit, not yet taken from its store. */
  drain: number;
  /** Ingredients or steel for shots. */
  input: Bag | null;
  /** Finished goods. */
  output: Bag | null;
  store: Stacks | null;
  /** Goods a storage room takes. Null for everything. */
  allow: number[] | null;
  /** What comes aboard goes here first. */
  first?: true;
  /** The lift of a high-density storage room is under way until then. */
  lift?: Tick;
  /** Of a room for people. */
  room?: Rooming;
  fab: Fab | null;
  /** Weapon cooldown, in ticks. */
  timer: number;
  /** The cell a drill cuts, and the work done on it: one for each bot and tick. */
  /** Wanted marks the way to the ore of the job that sent the ship here. */
  dig: { rock: number; cell: number; done: number; wanted?: true } | null;
  /** Paid work below one point of hull damage, in 1/TICK_RATE units. */
  drillRemainder?: number;
  /** Fraction of rated thrust paid for on this tick. */
  push: number;
  /** Signed fraction of this nozzle's travel. A cold nozzle is centred. */
  swing: number;
  /** Until when it is worth keeping operators at its posts. */
  busy: Tick;
  /** Where it goes as soon as that is possible. */
  move: { x: number; y: number; rot: Rot } | null;
  /** To be taken apart as soon as that is possible. */
  leaving: boolean;
}
export interface Fab {
  /** An idle machine is available by default. Borrow a manual one only by explicit choice. */
  auto?: boolean;
  /** What a job has it make for now, and the manual recipe that comes back afterwards. Order `BUILD` is the
   * construction job of that ship, which can be another one beside it. */
  work?: { ship: number; order: number; manual: number | null; limit: number | null; paused?: true };
  /** Rebuilding the same room starts a fresh observation window. */
  installed?: Tick;
  /** Only in matches saved before rules 74, until `adoptQueues` has turned it into `work`. */
  queue?: {
    site: number;
    manual: number | null;
    limit: number | null;
    made: number;
    /** Wait for an already running manual batch before changing the setup. */
    waiting?: true;
    paused?: true;
  };
  good: number | null;
  limit: number | null;
  /** What it is set up for, also while it has no recipe. */
  set: number | null;
  /** It is still being set up for that, and makes nothing before then. */
  until?: Tick;
  /** Ticks left on the running batch, or 0. Its ingredients are inside. */
  left: number;
  /** A completed half-tick cycle paid half of the next tick. Only for the same recipe. */
  half?: true;
  /** Those ingredients, when the batch began in an earlier version with another recipe. */
  inside?: Bag;
  /** Units that batch makes, if a batch of today makes another number. */
  yields?: number;
  /** It cannot finish a batch with what is aboard, so its ingredients go to a machine that can. */
  gives?: true;
  /** Units finished in each of the last twelve ten-second spans. */
  recent: number[];
}
export interface Ghost {
  id: number;
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  /** Materials bots have brought. */
  made: Bag;
  /** It was shot away, so bots have to carry every part to it, wherever the ship is. */
  lost: boolean;
  /** Settings of the module it replaces, or that were chosen in advance. */
  priority: Priority;
  fab: { good: number | null; limit: number | null; set?: number | null; until?: Tick; auto?: boolean } | null;
  allow: number[] | null;
  first?: true;
}

/** An asteroid or a wreck: a grid of cells that drills take away one by one. */
export interface Rock extends Body {
  kind: 'asteroid' | 'wreck';
  pivot: Cell;
  /** One string per row, one letter per cell. See `RockView.cells`. */
  rows: string[];
  /** Units in ore cells that hold more or less than one bot's load, by `y * 64 + x`. */
  odd: Record<number, number>;
  revision: number;
  /** It belongs to no start, and slides off protected areas as it does off the edge of the belt. */
  roams?: true;
  /** What is still whole in a wreck with a working airlock. Whoever gets a bot in there first takes it over. */
  ship?: Relic;
}
/** The rooms of a ship that nobody runs any more, at the cells they had in it, with everything in them. */
export interface Relic {
  name: string;
  /** Who ran it last. */
  owner: number;
  /** The cell of the ship at the corner of the wreck's grid. */
  dx: number;
  dy: number;
  /** `made` only holds what found no cell. The rest of the materials is in the cells of the wreck. */
  parts: Part[];
  /** Rooms it had and lost. Whoever takes it over finds them planned, and pays for them. */
  plans: Placed[];
  /** What was left of the air for the people in it. */
  air?: Air;
}
export interface Pile {
  id: number;
  good: number;
  n: number;
  x: number;
  y: number;
  from: Cell;
  start: Tick;
  end: Tick;
}
export interface Arrival {
  tick: Tick;
  good: number;
}

/** A fill may span several freighters. Trip zero is a local execution. */
export interface Parcel {
  order: number;
  fill: number;
  trip: number;
  qty: number;
}
export interface Purchase {
  order: number;
  good: number;
  station: number;
  ship: number | null;
  lost?: true;
  open: boolean;
  paid: number;
  delivered: number;
  /** Only unassigned units, with a due tick until the actual landing. */
  parcels: (Parcel & { due?: Tick })[];
}
/** Moves goods between two of a corporation's hulls, or one and its account. */
export interface Transfer {
  id: number;
  /** The station that is one of its ends. */
  station?: number;
  from: number | 'depot';
  to: number | 'depot';
  left: Bag;
  moved: number;
  /** Accepted manual manifest. Only a complete physical handover earns a receipt. */
  manifest?: CompletedTransfer['goods'];
  /** A checked unload holds storage and depot space even while it waits for a bot. */
  unload?: true;
  /** A pickup of existing depot stock holds the goods and compatible spaces aboard. */
  pickup?: true;
  /** Paid units assigned here but still at the exchange. */
  parcels?: Parcel[];
  /** Orders explicitly assigned to a ship can resume if range or space changes. */
  automatic?: number;
  /** This delivery and any stock already staged at the depot form one future sell order. */
  sale?: { bids?: SaleLevel[]; good: number; qty: number; ready: number; limit: number | null; stop: number | null };
  /** With the colony: its bots trade each load as they hand it over. `cash` is what that came to so far, in cents. */
  deal?: { side: Side; limit: number | null; cash: number };
}

export type Spot = { hull: number; part: number } | { hull: number; ghost: number } | { pile: number } | { rock: number } | { station: number };

/** Where a bot is. It only needs attention once `due` has come. */
export type Position =
  /** Points along the way, in cells. The last one is where it stands. */
  | { on: 'hull'; hull: number; path: [x: number, y: number][]; start: Tick }
  | { on: 'space'; x: number; y: number; from: Cell; to: Cell; start: Tick; end: Tick }
  /** Inside a station. */
  | { on: 'depot'; station: number };

export interface Bot {
  /** Exchange instead of a ship's bunk. Home and bed are -1 for these workers. */
  depot?: number;
  id: number;
  /** The hull and the quarters it lives in. */
  home: number;
  bed: number;
  bunk: number;
  at: Position;
  /** The tick its present step ends. */
  due: Tick;
  good: number | null;
  n: number;
  /** Energy in its hands. */
  packet: number;
  job: Job | null;
  /** What it did with its hands last, or does now. For drawing only. */
  act?: Act;
}
export interface Act {
  do: ActView['do'];
  good: number | null;
  /** Units of the good, or energy when there is no good. */
  n: number;
  at: Spot;
  start: Tick;
  /** Null while it stays at a post. */
  end: Tick | null;
}
export interface Job {
  /** An undeliverable pickup is going back with its original goods. */
  returning?: true;
  /** Paid units already in hand, including after a pickup was stopped. */
  parcels?: Parcel[];
  task: Task;
  /** An automatic pickup outside the ship. Recheck the link before loading. */
  shared?: true;
  /** Null for energy and labour. */
  good: number | null;
  /** Units of the good, or energy. */
  n: number;
  /** Null when there is nothing to fetch. */
  from: Spot | null;
  to: Spot;
  step: 'toSource' | 'loading' | 'toTarget' | 'working';
  /** The post it stands at, for `operate`. */
  post?: number;
  transfer?: number;
  /** Since when there is no way to where it brings something. */
  noWay?: Tick;
}

/**
 * A neutral factory. Its ship, its bots and what they drop are kept here and not with those of the companies, so that
 * nothing that is about the race, sight or fights can come across them. See `firms.ts`.
 */
export interface Firm {
  name: string;
  /** Its account among all of them. It trades like everybody. */
  account: number;
  /** The station it lies at. */
  station: number;
  /** Its bots and transfers. A company of its own, always with the seat 0. */
  corp: Corp;
  hull: Hull;
  piles: Pile[];
  nextPile: number;
  /** What it knows how to make, of all that its fabricators could. */
  makes: number[];
  /** When it last chose another recipe for each of them, by their number. */
  chose: Record<number, number>;
  /** It decides for itself what to buy, carry and sell. Without this somebody else gives the orders, as a test does. */
  decides: boolean;
}

export interface Account {
  /** `colony`: its cash is the treasury, and its goods lie at its own station. It never places an order. */
  kind: 'corp' | 'maker' | 'quant' | 'institution' | 'firm' | 'colony';
  cash: number;
  cashHeld: number;
  /** What lies at each station, in the order of `world.stations`. Only bots, trades, contracts and freighters change it. */
  stock: Bag[];
  /** Promised to open sell orders there. */
  held: Bag[];
  /** Space kept for open buy orders and for what freighters bring. */
  incoming: number;
  /** For the goods at all stations together. */
  capacity: number;
  level: number;
  nextOrder: number;
  /** The last orders that closed. */
  closed: Order[];
  fills: Fill[];
  nextFill: number;
  /** What a market trader has learned from public trades. */
  memory: unknown;
  /** Of a trader or a factory. Not there in a match that began before 0.19.0. */
  name?: string;
  deals?: Deals;
}
/** What a trader or a factory began with, and what it traded since. Shown to everybody once the match is over. */
export interface Deals {
  cash: number;
  goods: Bag;
  bought: Bag;
  sold: Bag;
}
export interface Order {
  soldFrom?: number;
  id: number;
  owner: number;
  kind: OrderKind;
  side: Side;
  good: number;
  /** Where the goods of a sale lie, and where a company fetches what it buys. Traders take what they buy where it lies. */
  station: number;
  qty: number;
  filled: number;
  /** Null takes any price. */
  limit: number | null;
  stop: number | null;
  maxSpend: number | null;
  /** Cents still held for a buy. */
  hold: number;
  cash: number;
  placed: Tick;
  sequence: number;
  state: 'waiting' | 'open' | 'filled' | 'cancelled';
  why: Unfilled | null;
}
export interface Fill {
  id: number;
  tick: Tick;
  order: number;
  side: Side;
  good: number;
  station: number;
  qty: number;
  price: number;
}
export interface Book {
  earlier?: EarlierTrades;
  /** Best price first, then earliest. */
  bids: Order[];
  asks: Order[];
  /** Stop orders waiting for a trade, in the order they were placed. */
  stops: Order[];
  last: { price: number; qty: number; tick: Tick } | null;
  volume: number;
  trades: [tick: Tick, price: number, qty: number, side: Side, station: number][];
  candles: [start: Tick, open: number, high: number, low: number, close: number, volume: number][];
  /** For traders that weigh what they hear, see `hearsay.ts`. Not there in a race, nor in a match that began before they did. */
  talk?: Talk;
}
/** A freighter from one station to the other, from when it begins to load. It belongs to nobody, and nothing can touch it. */
export interface Trip {
  id: number;
  from: number;
  to: number;
  left: Tick;
  due: Tick;
  /** Everything it carried is in the depot. */
  landed?: true;
  loads: { owner: number; good: number; n: number }[];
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
  from: { hull: number; part?: number; x: number; y: number };
  /** The hull and the part it was aimed at. */
  target: { hull: number; part: number };
  x: number;
  y: number;
  fired: Tick;
  lands: Tick;
  damage: number;
  result: 'flying' | 'hit' | 'shielded' | 'intercepted' | 'blocked' | 'missed';
  struck?: { hull: number; part: number };
  /** The rock or wreck that stopped it. */
  rock?: number;
  /** The shield that took some or all of it. */
  shield?: number;
}

/** Something that happened to a module, see `EventView`. */
export interface Happening {
  id: number;
  tick: Tick;
  what: EventView['what'];
  owner: number;
  hull: number;
  part: number;
  type: ModuleType;
  x: number;
  y: number;
  rot: Rot;
  at: Cell;
  was?: { x: number; y: number; rot: Rot };
  n?: number;
  rock?: number;
}

/** Everything that ever entered or left the match. The audit checks it against the state. */
export interface Ledger {
  start: Bag;
  arrived: Bag;
  produced: Bag;
  consumed: Bag;
  exported: Bag;
  fired: Bag;
  cashStart: number;
  cashIn: number;
  cashOut: number;
  energyMade: number;
  energyUsed: number;
  energyLost: number;
  /** What lay at each station when the match began, and what was brought there and taken away since, by bots or freighters. */
  stations: { start: Bag; brought: Bag; taken: Bag }[];
}
