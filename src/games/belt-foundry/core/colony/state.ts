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
  /** Next group by arrival stream. Three exchanges share two streams. */
  groups: Tick[];
  /** New three-exchange maps rotate cohorts between berths. Old maps keep a line per station. */
  nextExchange?: number;
  tallies: PeopleTally[];
  /** When somebody on a hull last quarrelled, by hull. */
  quarrels: Record<number, Tick>;
  /** What is told in one line once the last of a group is through, by what it is and the hull. */
  news: Record<string, News>;
}
export interface News {
  code: 'boarded' | 'delivered' | 'turnedBack' | 'rescued' | 'personDied';
  seat: number;
  hull: number | null;
  n: number;
  cash: number;
  last: Tick;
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
  /** To the own bed from outside: for the first time, out of a wreck or from outside, or back from the colony. */
  | { do: 'board'; from: 'exchange' | 'rescue' | 'colony'; station: number }
  /** Back into the exchange, because the ship or the bed is gone. */
  | { do: 'back'; station: number }
  /** Into the colony, for at least this base fare. */
  | { do: 'leave'; least: number | null }
  /** To a room: on the way, in its queue, or at one of its places. */
  | { do: 'visit'; part: number; step: 'way' | 'queue' | 'place'; spot: number; since: Tick }
  /** Takes a meal or a drink straight out of a storage room and has it there. `got` is what they took. */
  | { do: 'snack'; part: number; good: number; got: { food: number; water: number } | null }
  | { do: 'rest' }
  | { do: 'suit' };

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
  /** Ticks of air in the suit in the own locker, while it hangs there. */
  tank: number;
  /** Health that the extra portions they had can still give back. */
  mend: number;
  /** A room whose counter stayed empty, and until when they do not go there again. */
  shun?: { part: number; until: Tick };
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
  /** Of a room for air: for how many people it made some in this tick. */
  making?: number;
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
