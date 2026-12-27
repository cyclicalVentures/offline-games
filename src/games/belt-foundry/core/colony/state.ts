import type { Doing, PersonNeed, Tick } from '../../shared';
import type { Bag } from '../bag';
import type { Position } from '../state';
import type { Town } from './town-state';

/**
 * What a colony match keeps on top of everything else. Plain JSON like the rest of the state, and only there when
 * `state.mode` is `colony`. Who writes what:
 *
 * - `people`: `people.ts` and the files beside it that it uses. Nobody else moves, feeds or hurts anybody.
 * - `town` and `clock`: `town.ts` and `clock.ts`.
 *
 * The colony's money and goods are not in here. They are those of an account like any other, `accounts[town.account]`, so
 * that the audit finds every cent and every unit.
 */
export interface ColonyState {
  /** Where the colony is in `world.stations`. Always the last one. */
  station: number;
  clock: Clock;
  people: People;
  town: Town;
}
export interface Clock {
  /** The match is over after this tick. */
  ends: Tick;
  minutes: number;
  /** The ticks at which the host made it longer. */
  extended: Tick[];
}

export interface People {
  next: number;
  /** Everybody who ever came, by rising number, also the dead and those who live in the colony. */
  list: Person[];
  /** By exchange: when the next group comes. */
  groups: Tick[];
  tallies: PeopleTally[];
  /** When somebody on a hull last quarrelled, by hull. */
  quarrels: Record<number, Tick>;
}
/** By seat. */
export interface PeopleTally {
  boarded: number;
  delivered: number;
  dead: number;
  rescued: number;
  /** Cents, and sums of whole points at arrival. */
  fares: number;
  health: number;
  happiness: number;
}

/** Where somebody is. The same as for a bot as long as they move. Exactly one of these, always. */
export type Whereabouts =
  | Position
  /** Waits at an exchange. */
  | { on: 'exchange'; station: number }
  /** In a room of a wreck: the cell of the ship that it was. */
  | { on: 'wreck'; rock: number; x: number; y: number }
  | { on: 'colony' }
  | { on: 'dead'; tick: Tick };

/** What somebody has set out to do. Null while they have nothing in mind. */
export type Errand =
  /** To the own bed for the first time, from a station, a wreck or another ship. */
  | { do: 'board'; from: 'exchange' | 'rescue' }
  | { do: 'leave'; least: number | null }
  /** To a room: on the way, in its queue, or at one of its places. */
  | { do: 'visit'; part: number; step: 'way' | 'queue' | 'place'; spot: number; since: Tick }
  | { do: 'rest' }
  | { do: 'suit' }
  | { do: 'chat'; part: number };

export interface Person {
  id: number;
  /** Decides name and looks. */
  looks: number;
  /** Whose passenger. Null while they wait at an exchange, and again once they live in the colony or are dead. */
  owner: number | null;
  at: Whereabouts;
  /** Like a bot's: nothing happens to where they go before this tick. */
  due: Tick;
  /** The own bed on a hull. Its number is also that of the locker. */
  berth: { hull: number; part: number; bed: number } | null;
  errand: Errand | null;
  doing: { what: Doing; since: Tick; until: Tick | null };
  /** In `POINT`s, up to `FULL`. */
  needs: Record<PersonNeed, number>;
  health: number;
  happiness: number;
  /** A suit that is on, with ticks of air left. */
  suit: number | null;
  /** What they did in this day of theirs. */
  day: { number: number; meals: number; washes: number; plays: number };
}

/** On a hull with generators for air: ticks of one person's breath. */
export type Air = number;

/** Rooms for people keep this beside what every part has. */
export interface Rooming {
  /** `BARREL`s that are left of the barrel that is open. It left the goods of the match when it was opened. */
  opened: number;
  /** Who is at which place, and who waits, first come first. */
  users: (number | null)[];
  queue: number[];
  /** Of a farm: what it has grown of the next unit. */
  grown: number;
}
/** Somebody who has set foot in the colony in this tick, alive, and is to be paid for. */
export interface Arrival {
  person: number;
  seat: number;
  /** Out of `FULL`. */
  health: number;
  happiness: number;
  /** The lowest base fare to take, in cents. */
  least: number | null;
}
/** What a company traded with the colony. */
export interface Dealings {
  sold: Bag;
  earned: number;
  bought: Bag;
  paid: number;
}
