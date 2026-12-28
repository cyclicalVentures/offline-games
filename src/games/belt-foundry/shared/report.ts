import type { ColonyReport } from './colony';
import type { Stock } from './goods';
import type { Placed, Pose } from './layout';
import type { RockId, Seat, Tick } from './units';
import type { MapRegion, MapView, RockView } from './view';

/** The actual grid and units at the opening bell. Wrecks contain salvage.
 * A cell letter identifies a good, but a cell need not contain a full load. */
export type StartingSite = Readonly<Pose & {
  id: RockId;
  kind: RockView['kind'];
  radius: number;
  pivot: Readonly<RockView['pivot']>;
  cells: readonly string[];
  stock: Readonly<Stock>;
}>;

/** Independent of all later sightings, motion, depletion and arrivals. */
export type StartingMap = Readonly<{
  radius: number;
  reach?: number;
  quasar?: Readonly<NonNullable<MapView['quasar']>>;
  stations: readonly Readonly<MapView['stations'][number]>[];
  zones: readonly Readonly<MapView['zones'][Seat]>[];
  players: readonly Readonly<Pose & { seat: Seat; name: string }>[];
  sites: readonly StartingSite[];
  regions: readonly MapRegion[];
}>;

/** Everybody's numbers when a match is over. Money is in cents, goods in units, strength in the points a room has. */
export interface MatchReport {
  /** Missing for older saves and hosts that did not record the start. */
  startingMap?: StartingMap;
  /** What one unit counts for: the last price paid in this match, or the usual price if nobody traded it. */
  prices: Stock;
  companies: Record<Seat, CompanyReport>;
  /** Traders and factories that belong to nobody at the table. Missing in a match that began before 0.19.0. */
  neutral?: NeutralReport[];
  /** Only of a colony match. */
  colony?: ColonyReport;
}
export interface NeutralReport {
  name: string;
  kind: 'maker' | 'quant' | 'firm' | 'colony';
  /** Cents more or less than it began with, and what its goods are worth more or less at the last prices. */
  cash: number;
  goods: number;
  bought: Stock;
  sold: Stock;
}
export interface CompanyReport {
  /** Loose goods at `prices`, and what is built into ships and plans at the same prices, as it stands. Debts do not exist. */
  worth: { cash: number; goods: number; ships: number };
  goods: Stock;
  fleet: FleetShip[];
  /** Ships that were sent because the last one was lost. */
  relief: number;
  /** Null in a match that began before these were counted. That is unknown, not zero. */
  tally: TallyReport | null;
}
export interface FleetShip {
  name: string;
  parts: Placed[];
  /** Strength left, in percent of all its parts. */
  health: number;
  /** How many of the three warp drive rooms stand on it. */
  project: number;
}
export interface LostShip {
  name: string;
  tick: Tick;
  by: Seat | null;
  parts: Placed[];
}
export interface TallyReport {
  /** Brought in from space, ore and loose parts alike. */
  gathered: Stock;
  made: Stock;
  /** Materials from dismantled rooms and deliveries stowed again after removing a plan. Absent on older hosts. */
  returned?: Stock;
  bought: Stock;
  /** Cents for those, and so on for the next ones. */
  paid: Stock;
  sold: Stock;
  earned: Stock;
  /** The part of all trades that was with other companies. */
  peers: { units: number; cash: number };
  /**
   * Bought units that were sold again, what they had cost and what they brought. What lies at a station is sold there, and the units that got there first go first.
   * Goods that a company mined or made itself have no price they were bought at, so they are not in here.
   */
  resold: Stock;
  basis: Stock;
  proceeds: Stock;
  /** What bought units had cost that were built in, used up or lost. */
  used: Stock;
  /** Bought units still there, and what they had cost. */
  open: Stock;
  openCost: Stock;
  dealt: number;
  taken: number;
  destroyed: number;
  lost: number;
  ships: LostShip[];
}
