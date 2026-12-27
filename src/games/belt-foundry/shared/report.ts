import type { ColonyReport } from './colony';
import type { Stock } from './goods';
import type { Placed } from './layout';
import type { Seat, Tick } from './units';

/** Everybody's numbers when a match is over. Money is in cents, goods in units, strength in the points a room has. */
export interface MatchReport {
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
