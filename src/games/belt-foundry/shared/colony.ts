import type { Good, Stock } from './goods';
import type { Cell } from './layout';
import { CREDIT, TICK_RATE, ticks, type ModuleId, type RockId, type Seat, type ShipId, type Tick } from './units';
import type { BotPlace } from './view';

/**
 * Everything about a colony match that the host, the screens and the rivals share: the numbers people live by, and the shape
 * of what a seat sees. Only `mode: 'colony'` has any of it. Balance numbers are here once and are read from here.
 *
 * All sums in the simulation are whole numbers. Needs, health and happiness count in `POINT`s, air in ticks of one
 * person's breath, water that is left in an opened barrel in `BARREL`s, and money in cents.
 */

// --- Units ---

/** One of the 100 points of a need, of health or of happiness. Something that changes by `n` a minute changes by `n * PER_MINUTE` a tick. */
export const POINT = 60_000;
export const FULL = 100 * POINT;
export const PER_MINUTE = POINT / (60 * TICK_RATE);
/** Shares of one barrel of water. A tenth of a barrel a minute is ten of them a tick. */
export const BARREL = 60_000;

// --- People ---

export const NEEDS = ['oxygen', 'hunger', 'thirst', 'hygiene', 'recreation'] as const;
export type PersonNeed = (typeof NEEDS)[number];
/** The first four kill in the end. Without recreation people only quarrel. */
export const VITAL: readonly PersonNeed[] = ['oxygen', 'hunger', 'thirst', 'hygiene'];

/** A day of these people. They all eat at the same time of it. */
export const DAY = ticks(120);

/**
 * Seeds for balance. `drain` is what a need loses in a minute, `visit` what one visit gives back, `harm` the health that is lost in a
 * minute once a need is at nothing.
 */
export const LIFE = {
  start: { health: 100, happiness: 70, needs: { oxygen: 100, hunger: 80, thirst: 80, hygiene: 80, recreation: 70 } as Record<PersonNeed, number> },
  /** A meal, a drink and a wash last a day of 2 minutes, with a little to spare. */
  drain: { oxygen: 300, hunger: 35, thirst: 35, hygiene: 35, recreation: 10 } as Record<PersonNeed, number>,
  visit: { oxygen: 0, hunger: 85, thirst: 85, hygiene: 85, recreation: 15 } as Record<PersonNeed, number>,
  /** Points of oxygen that come back in a minute of good air. */
  breath: 600,
  harm: { oxygen: 300, hunger: 5, thirst: 10, hygiene: 2, recreation: 0 } as Record<PersonNeed, number>,
  /** Health that comes back in a minute to somebody who lacks nothing, and what it takes on top of a usual meal. */
  heal: { rate: 5, extra: { food: 1, water: 1 } as Stock },
  /** Happiness in a minute: what somebody gains who lacks nothing, and what each need below `low` takes. */
  mood: { content: 5, lacking: 6, low: 20 },
  /** They go and look for something once a need is below this, whatever the time of day. */
  seek: { hunger: 25, thirst: 25, hygiene: 35, recreation: 75 } as Record<Exclude<PersonNeed, 'oxygen'>, number>,
  /** Seconds between two quarrels, the share of them that hurts somebody, and how much. */
  quarrel: { wait: 45, hurts: 0.2, harm: 6 },
  /** Everybody eats in the first seconds of a day, unless they just did. Nobody plays more often than this in a day. */
  wave: 45,
  plays: 2,
  /** Seconds that somebody waits at an empty counter before they look for something else. */
  patience: 20,
  /** Seconds that they must save to leave a line for another room of the same kind. */
  switch: 8,
  /** Health that somebody loses in a room that is shot away. */
  blast: 35,
  /** Seconds of air in a suit. */
  suit: 30,
  /** Seconds that a full reserve of air lasts for as many people as the generators are made for. */
  reserve: 30,
} as const;

/** Two arrival streams across the belt, regardless of the number of exchanges. */
export const RECRUITS = {
  every: 70,
  streams: 2,
  size: [1, 6] as const,
  /** With this many waiting there, nobody new comes until some have left. Nobody who waits ever goes away. */
  most: 60,
} as const;
/** Fraction of one arrival stream served by each waiting room. */
export const arrivalsPerExchange = (count: number) => Math.min(1, RECRUITS.streams / count);

// --- The colony ---

export const FARE_OPEN_MINUTE = 10;
/** Three more residents each minute once the colony starts offering fares. */
export const wantedBy = (tick: Tick) => Math.max(0, 3 * (tick / (60 * TICK_RATE) - FARE_OPEN_MINUTE));
/** What each settler takes in a minute. */
export const SETTLER = { food: 1, water: 0.5 } as const;
/** Built for each new settler's home. */
export const HOME_BOM: Stock = { steel: 4, wire: 2, polymer: 1, truss: 1 };
/** The most that ten healthy settlers with a home make in a minute, when the goods for it are there. See `COLONY_RECIPES`. */
export const EXPORTS = { cultures: 2, lattice: 1, niu: 4 } as const;

/** What the colony pays for somebody who gets off alive, in cents: `base` for full health, and half as much again for full happiness. */
export const fareOf = (base: number, health: number, happiness: number) =>
  Math.floor((base * (2 * Math.max(0, health) + Math.max(0, happiness))) / (2 * FULL));

/** Money a colony match has on top of what the companies, traders and factories begin with. All of it is there from the start. */
export const TREASURY = 50_000 * CREDIT;

// --- What a seat sees ---

export type PersonId = number;
/** What somebody does right now. It is what the drawing shows, and never made up. */
export type Doing =
  | 'idle'
  | 'walk'
  /** Waits in the queue of a room. */
  | 'queue'
  | 'eat'
  | 'wash'
  | 'play'
  | 'rest'
  | 'chat'
  | 'argue'
  /** Puts on the suit from the locker at the own bed. */
  | 'suitUp'
  /** Outside, between a ship and a station, a wreck or another ship. */
  | 'cross';
/** Something to show in a speech bubble, most urgent first. */
export type Complaint = 'choking' | 'starving' | 'parched' | 'filthy' | 'bored' | 'hungry' | 'thirsty' | 'dirty' | 'hurt';

/** In a wreck: `at` in world units in the wreck's own frame, so that `toWorld(wreck, wreck.pivot, at)` is the place. */
export type PersonPlace = BotPlace | { rock: RockId; at: Cell };
/** Somebody aboard one of your ships, or on the way to or from it. Whole points from 0 to 100. */
export interface PersonView {
  /** Decides the name and the looks, see `personName`. The same for everybody in the match. */
  looks: number;
  ship: ShipId | null;
  /** The bed, and which of the two it is. Null while nobody has given them one. */
  berth: { ship: ShipId; module: ModuleId; bed: number } | null;
  place: PersonPlace;
  /** `boarding` and `leaving`: on the way between a station and the ship, or through it. `stranded`: in a wreck or outside. */
  state: 'boarding' | 'aboard' | 'leaving' | 'stranded';
  doing: Doing;
  /** The room this is about, and which of its places. */
  at?: { module: ModuleId; spot: number };
  /** From when to when. `until` is null while nobody can tell. */
  since: Tick;
  until: Tick | null;
  /** In the order of `NEEDS`. */
  needs: [oxygen: number, hunger: number, thirst: number, hygiene: number, recreation: number];
  health: number;
  happiness: number;
  /** Has a suit on, with air until that tick. */
  suit?: Tick;
  says?: Complaint;
}
/** People of others in sight, for drawing. How they feel stays private. */
export interface StrangerView {
  looks: number;
  owner: Seat | null;
  place: PersonPlace;
  doing: Doing;
  at?: { module: ModuleId; spot: number };
  suit?: true;
}

/** Only on a ship with a berth. Estimates from what is aboard and what is used now. They promise nothing. */
export interface LifeView {
  berths: number;
  /** Beds that belong to somebody, also to those on their way. */
  taken: number;
  people: number;
  /** Averages of those aboard, in whole points. Null without any. */
  health: number | null;
  happiness: number | null;
  /** People the working generators have air for, and the reserve in seconds for those aboard now. */
  air: { people: number; reserve: number; capacity: number };
  /** Whole minutes that the food and the water aboard last. Null when nobody uses any. */
  food: number | null;
  water: number | null;
  /** Beds at which somebody could come aboard now: whole, free, and with a way in from an airlock. */
  free: number;
  /** The wreck that it flies to for the people in it. */
  rescue?: RockId;
}
/** On a room with a `service`, `air`, `farm` or berths. */
export interface LivingView {
  /** Who uses it, by place, and who waits, first come first. */
  users?: (PersonId | null)[];
  queue?: PersonId[];
  /** Seconds until somebody who came now would have a turn. */
  wait?: number;
  /** Beds: whose they are. */
  beds?: (PersonId | null)[];
  /** What of its water is in an opened barrel, from 0 to 1. */
  opened?: number;
  /** Air it makes for so many people right now. */
  making?: number;
}

/** Cents, and units at that price. */
export type PriceTier = [price: number, qty: number];
/** What the colony buys (`bids`) and sells (`asks`) right now, best price first. It can change until a bot or a person really gets there. */
export interface ColonyQuotes {
  bids: Partial<Record<Good, PriceTier[]>>;
  asks: Partial<Record<Good, PriceTier[]>>;
  /** The base fare for the next people, and for how many of them. */
  fares: PriceTier[];
  /** When it worked these out, and when it does so again. */
  made: Tick;
  next: Tick;
}
/** Everybody sees the same. */
export interface TownView {
  /** Living settlers, how many of them are fed and housed, how many it wants by now, and beds in finished homes. */
  population: number;
  healthy: number;
  wanted: number;
  homes: number;
  cash: number;
  stock: Stock;
  /** Farms that stand, and how many of them work. */
  farms: { built: number; working: number };
  /** What it is building, with what lies there already and what is still missing. */
  works: { what: 'homes' | 'farm'; done: Stock; missing: Stock }[];
  /** Units it made in the last whole minute. */
  makes: Stock;
  /** Goods it needs and has none of. */
  short: Good[];
  quotes: ColonyQuotes;
  /** Who brought how many settlers, by seat. */
  brought: Record<Seat, number>;
}
/** So many of those who wait are drawn. */
export const SHOWN_WAITING = 12;
export interface ColonyView {
  /** Public victory score in cents, including reserved credits. No account breakdown. */
  scores: Record<Seat, number>;
  /** The match ends at `ends`, unless the host makes it longer. `extended` is how often that happened. */
  clock: { ends: Tick; minutes: number; extended: number };
  /** The place of the colony in `map.stations`. */
  station: number;
  town: TownView;
  /** By station: how many people wait there without a bed, and what the first `SHOWN_WAITING` of them look like. At the colony itself nobody does. */
  waiting: { count: number; looks: number[] }[];
  /** Yours. */
  people: Record<PersonId, PersonView>;
  strangers: Record<PersonId, StrangerView>;
}

/** What a company did with people and at the colony, for the results. Cents and units. */
export interface ColonyTally {
  boarded: number;
  delivered: number;
  dead: number;
  /** People it took out of wrecks or from outside. */
  rescued: number;
  fares: number;
  /** Sums of whole points at delivery. Divide by `delivered`. */
  health: number;
  happiness: number;
  /** Goods it sold to the colony and bought there, and the money for them. */
  sold: Stock;
  earned: number;
  bought: Stock;
  paid: number;
}
export interface ColonyReport {
  minutes: number;
  extended: number;
  population: number;
  wanted: number;
  dead: number;
  cash: number;
  companies: Record<Seat, ColonyTally>;
}

const FIRST = ['Ada', 'Bram', 'Cleo', 'Dov', 'Esme', 'Farid', 'Gia', 'Hugo', 'Ines', 'Jun', 'Kaia', 'Leif', 'Mina', 'Nico', 'Oda', 'Pavel', 'Quinn', 'Rosa', 'Sami', 'Tove', 'Uma', 'Vito', 'Wren', 'Xan', 'Yara', 'Zeno'];
const LAST = ['Abara', 'Birk', 'Castell', 'Dray', 'Eklund', 'Foss', 'Greer', 'Hale', 'Ivers', 'Joss', 'Kade', 'Lund', 'Moreau', 'Nash', 'Okoro', 'Pell', 'Rook', 'Sato', 'Thorn', 'Ueda', 'Voss', 'Wick', 'Yoon'];
/** Made-up names. The same `looks` always give the same one. */
export const personName = (looks: number) => `${FIRST[looks % FIRST.length]} ${LAST[Math.floor(looks / FIRST.length) % LAST.length]}`;
