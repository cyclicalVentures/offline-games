import type { Good, Handling, Stock, Tier } from '../../../shared';
import type { Depth } from './depth';
import type { Need } from './forecast';

/**
 * Everything a colony rival plans with, as plain numbers. `read.ts` fills it from the view of its own seat, so nothing in
 * here is hidden from a player in the same place. The planner reads this and nothing else, so it can be tried on made up
 * facts, and a change of the view only touches `read.ts`.
 *
 * Money is in cents, distances in world units and times in seconds.
 */

/** Units at a price, the best price first. */
export type Ladder = readonly (readonly [price: number, qty: number])[];

export interface Place {
  x: number;
  y: number;
  /** How far from its middle a ship comes to lie. */
  reach: number;
}
/** A rock or a wreck, with what is in it as far as anybody can tell. */
export interface Lode extends Place {
  id: number;
  ores: Stock;
  /** Share of all its cells that hold something. Bare rock takes time as well. */
  rich: number;
  /** What a place is worth next to a quiet one, from 0 to 1: bolts and armed ships make it less. */
  calm: number;
}
/** Somebody who will buy a number of units at a fixed price, from one moment to another. */
export interface Deal {
  good: Good;
  qty: number;
  price: number;
  opens: number;
  closes: number;
}
export interface Craft {
  x: number;
  y: number;
  /** With what it carries now. */
  handling: Handling;
  /** The same with somebody in every bed. Air for people takes energy that its engines lack then, and nobody aboard takes none. */
  laden: Handling;
  /** Units it carries, and places for more stacks. */
  load: number;
  slots: number;
  /** All the places it has. */
  size: number;
  /** Units its drills cut a second in a rich rock, and units its bots carry over a gap in a second. */
  cuts: number;
  carries: number;
  /** Its fabricators. */
  fabs: readonly Tier[];
  /** Beds, and what looks after people. All nothing on a ship without cabins. */
  care: Care;
}
/** What a ship offers to people, all of it for as long as there are goods and energy. */
export interface Care {
  replay35?: boolean;
  /** It reckons with what drills really brought in when whole ships were tried out. The rivals that play today do not. */
  measured?: boolean;
  beds: number;
  /** People that its generators can give air to, and barrels a minute that takes for each of them. */
  air: number;
  airWater: number;
  seats: number;
  stalls: number;
  /** People that can be in a hall at the same time. */
  halls: number;
}
export const NO_CARE: Care = { beds: 0, air: 0, airWater: 0, seats: 0, stalls: 0, halls: 0 };

/** People on board, as one group. */
export interface Party {
  n: number;
  /** Averages from 0 to 100, and the needs in the order of `NEEDS`. */
  health: number;
  happiness: number;
  needs: readonly number[];
}
export interface ColonyFacts extends Place {
  replay35?: boolean;
  /** Food and water there, for a look at what is left when a ship arrives. Without it, only what it buys right now counts. */
  needs?: readonly Need[];
  /** What it buys and sells right now, by good. */
  bids: Partial<Record<Good, Ladder>>;
  asks: Partial<Record<Good, Ladder>>;
  /** Cents for the next people who arrive, before health and happiness count. Falls with everybody who does. */
  fares: Ladder;
  /**
   * People that it wants more of every second and whom nobody else brings, and the cents by which it offers more for each of
   * them. While nobody comes, fares go up.
   */
  grows: number;
  climbs: number;
  /** Seconds until it takes people. Nobody is paid for before that. */
  opens: number;
  /** People who come aboard or go ashore in a second. */
  walks: number;
}
export interface Facts {
  /** Seconds until the end. */
  left: number;
  /** Cents that no order holds. */
  cash: number;
  ship: Craft;
  /** Free goods aboard, with everything that is finished in its machines. */
  aboard: Stock;
  stations: readonly (Place & {
    /** Its own free goods there, people who wait, and how many more of them come in a second and find no other ship first. */
    lying: Stock;
    waiting: number;
    comes: number;
  })[];
  lodes: readonly Lode[];
  /** The book of the exchange, the same at every station. */
  bids: Readonly<Record<Good, Ladder>>;
  asks: Readonly<Record<Good, Ladder>>;
  /** What the books usually take and offer, for a rival that reckons with that. Without it, the ones of now count for the whole match. */
  depth?: Depth;
  promises: readonly Deal[];
  colony: ColonyFacts | null;
  /** Whether it can get goods for the colony at the exchanges, as far as it knows. */
  buys: boolean;
  party: Party;
  /** People who are left in a wreck, by its number. Whoever has a free bed can fetch them. */
  lost: readonly (Place & { id: number; party: Party })[];
  /** What it is not to sell: parts for the next room, what they are made of, and steel for the guns. */
  keeps: Stock;
  /** Parts for the next rooms that it still has to make or buy. */
  lacks: Stock;
}

/** Seconds to leave a rock, dock, unload and sell. A planned room has to pay before then. */
export const WIND_DOWN = 180;
