import type { Stock } from '../../../shared';
import { newMind, type Mind } from '../survey';
import type { Act } from './plan';

/** What a colony rival is doing, and what it found out while doing that. Plain JSON, like all of the state. */
export interface Job {
  act: Act;
  since: number;
  /** Flying there, at work there, and last of all: loading for the way back at the colony, or waiting for people it has called aboard. */
  stage: 'way' | 'work' | 'back';
}
export interface Venture {
  /** How it decides: it looks ahead, or takes what pays best at once. The second is there to compare with. */
  brain: 'ahead' | 'simple';
  /** It may leave orders in the book, see `offers.ts`. An experiment, and no match uses it unless a test asks for it. */
  rests?: true;
  /** Cents that every second costs in which the rooms that it has decided on have to wait. Only with `rests`. */
  adds?: number;
  job: Job | null;
  /** Cents a second that its ship earns if it goes on like this, and when it last thought. */
  pace: number;
  thought: number;
  /** Observed proceeds at the exchanges, by minute, from the most recent ten minutes. */
  sold?: { fill: number; minutes: { minute: number; cash: number }[]; /** Minutes in which it carried people and could not dig. */ away?: number[] };
  /** Cents a second that it really earned with its drills and machines over the last ten minutes. Nothing before minute 5, and in older saves. */
  earned?: number;
  /** Rooms it has decided on, by the name of the step, and what each of the others is worth, as far as it has looked at them this time. */
  chosen: string[];
  yard: Record<string, number>;
  /** Next candidate in the fixed list. It compares one pair of ships per look. */
  look: number;
  /** Where it has them built, when it decided on them, and which ones it has given up until some tick. Goods for the colony are in there too. */
  site: number;
  since: number;
  /** How many of them did not stand yet when it looked last. */
  open: number;
  /** When it last had no room under way, so rooms have been built for as long as since then. */
  fits: number;
  later: Record<string, number>;
  /** No people before this tick, because none could come aboard. */
  shy: number;
  /** Goods that wait at a station for a buyer who has promised to come. */
  saved: Stock;
}
/** The name under which it writes down that it could not get goods for the colony. */
export const CARGO = 'cargo';
/** And that it flew to an exchange and did not get alongside. */
export const VISIT = 'visit';
export interface ColonyMind extends Mind {
  colony: Venture;
}
export const newColonyMind = (brain: Venture['brain'] = 'ahead', rests = false): ColonyMind => ({
  ...newMind(),
  colony: { brain, ...(rests && { rests }), job: null, pace: 300, thought: -1e9, chosen: [], yard: {}, look: 0, site: 0, since: 0, open: 0, fits: 0, later: {}, shy: 0, saved: {} },
});
export const isColonyMind = (mind: unknown): mind is ColonyMind => typeof mind === 'object' && mind !== null && 'colony' in mind;
