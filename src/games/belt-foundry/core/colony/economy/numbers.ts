import { COLONY_RECIPES, CREDIT, EXPORTS as EACH, FARE_OPEN_MINUTE, HOME_BOM, SETTLER, TICK_RATE, bomOf, ticks, type Good, type Stock } from '../../../shared';
import { REFERENCE, indexOf } from '../../bag';

/**
 * Every number of the colony's economy that can be tuned and that no screen has to know, in one place. Money is in whole
 * cents, time in ticks and goods in whole units, like everywhere else on the host. What comes in fractions is counted in
 * persons times ticks, so that nothing is ever rounded away.
 */

export const MINUTE = 60 * TICK_RATE;
export const FOOD = indexOf.food;
export const WATER = indexOf.water;
export const CULTURES = indexOf.cultures;
export const LATTICE = indexOf.lattice;

export type Bill = readonly (readonly [good: number, n: number])[];
export const bill = (stock: Stock): Bill => (Object.entries(stock) as [Good, number][]).map(([good, n]) => [indexOf[good], n]);

/** Units in a minute for one person. */
export const NEEDS = { food: SETTLER.food, water: SETTLER.water };
/** The strength of people in full health. */
export const WHOLE = 10_000;
/** What strength wins in a minute with enough of everything, and loses without any food or water. */
export const STRENGTH = { heals: 500, hungry: 500, thirsty: 1000 };

export const HOME = bill(HOME_BOM);
export const FARM = {
  bill: bill(bomOf('greenhouse')),
  /** Units of food in a minute, and of water for them, as in a greenhouse aboard a ship. */
  food: 4,
  water: 2,
};
/** How long the colony's own bots take for one, and how many they work on at once. */
export const BUILDING = { home: ticks(10), farm: ticks(45), homes: 3, farms: 1 };

export interface Export {
  good: number;
  inputs: Bill;
  /** Persons times ticks for one unit. */
  work: number;
  /** It begins no more while this many lie unsold. */
  most: number;
}
export const EXPORTS: readonly Export[] = [
  { good: CULTURES, inputs: bill(COLONY_RECIPES.cultures), work: (10 * MINUTE) / EACH.cultures, most: 40 },
  { good: LATTICE, inputs: bill(COLONY_RECIPES.lattice), work: (10 * MINUTE) / EACH.lattice, most: 24 },
];
/** Everything it needs from outside. */
export const IMPORTS: readonly number[] = (['food', 'water', 'steel', 'wire', 'polymer', 'truss', 'control', 'carbon', 'wafer', 'stellium'] as const).map((g) => indexOf[g]);
/** What each good usually costs at an exchange, in cents. */
export const usual = (good: number) => REFERENCE[good];

/** What the colony has on the first tick, besides its money. It gets no more than that but by trade and by its own work. */
export const OPENING = {
  /** Somebody lives there from the beginning. Nobody was paid for them, and they count for no company. */
  people: 1,
  homes: 16,
  farms: 4,
  /** Water for 20 people and the farms that feed them for as long as the colony wants to have some in store, about 18 minutes. */
  stock: { food: 120, water: 350, steel: 100, wire: 50, polymer: 40, truss: 12, control: 8, cultures: 12 } as Stock,
};

export const FARE = {
  /** Minutes in which it wants to make up for what it is short of. */
  catchUp: 7,
  /** People a minute that it wants at most. */
  most: 8,
  /** From this minute on it takes people. */
  opens: FARE_OPEN_MINUTE,
  /** Cents for a person in full health at which three come in a minute, before it has learned anything, and how far that can go. */
  level: 120 * CREDIT,
  range: [40 * CREDIT, 220 * CREDIT] as const,
  /** Share of that for each rate, in people a minute. In between it is a straight line. */
  curve: [[0, 0.15], [1, 0.45], [3, 1], [5, 1.6], [8, 2.3]] as const,
  /** What one more settler is worth to the colony for its own sake, in credits. */
  wish: 420,
  /** Of the people on their way to it, the share it counts on. */
  trust: 0.5,
  /** It never offers more for one than would leave this share of its money for all who are still to come, those of the next minutes too. */
  afford: { share: 0.7, minutes: 10 },
  /** Part of the fare for somebody who has to wait for a bed. */
  noBed: 0.4,
  /**
   * When its plan sees no use for one more person, for example because food is short, it still pays this part of the fare. It
   * takes whoever is alive as long as it has the money. Whoever wants more says so and stays aboard.
   */
  least: 0.35,
  /**
   * While its own people go hungry it does not call for more: it pays the whole fare as long as they are at this part of their strength
   * or above, and only `least` of it from the lower one down.
   */
  care: { from: 0.5, whole: 0.9, least: 0.1 },
};
/**
 * Water that is left for people and farms before any of it goes into cultures: for so many minutes, and never less than `least`. With
 * eight minutes it never made any once 50 people lived there, and without cultures there are no more farms.
 */
export const KEEP = { minutes: 3, least: 40 };

/** How it plans. All steps together are 15 minutes. */
export const PLAN = {
  every: ticks(30),
  /** Minutes of each step. */
  steps: [1, 2, 3, 4, 5] as const,
  /** Work the solver may do before it gives up and the last good plan stays. */
  pivots: 900,
  /** How long a plan is good for when no newer one could be made. */
  stale: ticks(150),
  /** Minutes of food and water for which it always keeps the money back, whatever else it could buy. */
  reserve: 8,
  /** Prices for each good, best first. */
  tiers: 5,
  /** Units of one good that it thinks about at once. */
  far: 400,
};
