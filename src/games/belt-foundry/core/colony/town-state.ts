import type { PriceTier, Tick } from '../../shared';
import type { Dealings } from './state';

/**
 * What the colony remembers from one tick to the next. This file and `town.ts` belong to the economy lane, which can add
 * whatever it needs, as long as it is plain JSON.
 */
export interface Town {
  /** The place of the colony's own account among all of them. Its cash is the treasury, and its goods lie at its station. */
  account: number;
  /** Beds in finished homes. */
  homes: number;
  farms: number;
  /** Everybody who settled. */
  people: number;
  /** How strong they are on average, up to `WHOLE`. It falls while food or water is short. */
  strength: number;
  /** What was used and grown but is no whole unit yet, in persons, or farms, times ticks. */
  owed: { food: number; water: number; grown: number; farmWater: number };
  /** Units that people asked for since they last felt better or worse, and those of them that were not there. */
  felt: { food: [asked: number, missed: number]; water: [asked: number, missed: number] };
  sites: Site[];
  /** Work done on the unit in hand, by place in `EXPORTS`. Null while there is none. Its inputs are used up already. */
  work: (number | null)[];
  /** Units made so far, until the last whole minute, and in that minute, by place in `EXPORTS`, with electronics last. */
  made: number[];
  before: number[];
  lately: number[];
  /** Only new Colony games have an electronics line. Progress is in worker ticks.
   * Carriers remember the landed cost of their single paid unit, including in transit. */
  electronics?: {
    job: { good: number; done: number; cost: number } | null;
    costs: Record<number, number>;
    carriers: { owner: number; paid: number }[];
    sent: number;
  };
  plan: Plan | null;
  learned: Learned;
  minutes: Minute[];
  now: Minute;
  /** By seat, and what it paid each of them for people. */
  dealings: Dealings[];
  fares: number[];
  /** Food and water, by good. Older saves have none, and then it begins like a new match, with the store that is there. */
  supply?: Record<number, Scarce>;
}
/** What it remembers about a good that people cannot do without. */
export interface Scarce {
  /** How much further above the usual price it goes than when somebody comes in time, in thousandths. */
  urgent: number;
  /** Minutes in which too little was there and nobody brought any. */
  quiet: number;
  /** Units that companies have brought so far. */
  had: number;
  /** What it costs at the exchanges, in cents, evened out over some minutes. */
  base: number;
}

/** Something the colony's own bots are building. The materials are in it. */
export interface Site {
  what: 'homes' | 'farm';
  done: Tick;
}
/** What the colony would pay or ask for one good, worked out at some tick from the stock it had then. */
export interface Offer {
  good: number;
  side: 'buy' | 'sell';
  /** Units that lay in the colony at that moment. What came or went since moves it along the tiers. */
  at: number;
  /** What the good cost at the exchanges. */
  base: number;
  tiers: PriceTier[];
}
export interface Plan {
  tick: Tick;
  offers: Offer[];
  /** What to build until the next plan, and what to make, by place in `EXPORTS`. */
  homes: number;
  farms: number;
  makes: boolean[];
  /** The most it would pay for one more person in full health, in cents. */
  person: number;
  /** People who were aboard ships, less those who arrived since. */
  coming: number;
  /** What one more cent is worth to it, in thousandths. More than a thousand when it has little. */
  cash: number;
  /** How often no newer plan could be made since. */
  failed: number;
}
/** What it has learned from what others really did. */
export interface Learned {
  /** By good: how much more or less of it comes, or goes, than usual at the same price. In thousandths. */
  goods: Record<number, number>;
  /** Cents for a person at which three come in a minute. */
  fare: number;
}
/** What happened in one minute. The last ones are kept to learn from. */
export interface Minute {
  /** Cents offered for a person at the end of it. */
  fare: number;
  people: number;
  /** Units that were traded, by good. */
  units: Record<number, number>;
  /** The price at the end of it, in thousandths of what the good cost at the exchanges. */
  parts: Record<number, number>;
}
