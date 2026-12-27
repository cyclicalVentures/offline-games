import type { Stock } from '../../../shared';
import { newMind, type Mind } from '../survey';
import type { Act, Outlook } from './plan';

/** What a colony rival is doing, and what it found out while doing that. Plain JSON, like all of the state. */
export interface Job {
  act: Act;
  since: number;
  /** Flying there, at work there, and last of all: loading for the way back at the colony, or waiting for people it has called aboard. */
  stage: 'way' | 'work' | 'back';
}
/** A ship that it thinks through: with some more rooms and what those cost, or as it is. */
export interface Trial {
  names: string[] | null;
  cash: number;
  price: number;
  outlook: Outlook;
}
export interface Venture {
  /** How it decides: it looks ahead, or takes what pays best at once. The second is there to compare with. */
  brain: 'ahead' | 'simple';
  job: Job | null;
  /** Cents a second that its ship earns if it goes on like this, and when it last thought. */
  pace: number;
  thought: number;
  /** Rooms it has decided on, by the name of the step, and what each of the others is worth, as far as it has looked at them this time. */
  chosen: string[];
  yard: Record<string, number>;
  /** Which one it looks at, and how far it has come with that. It thinks of one for some looks, for all at once takes too long. */
  look: number;
  trial: Trial | null;
  /** Cents a second that its ship earns as it is, from the beginning of this round of looks at rooms. */
  now: number;
  /** Where it has them built, when it decided on them, and which ones it has given up until some tick. */
  site: number;
  since: number;
  later: Record<string, number>;
  /** No people before this tick, because none could come aboard. */
  shy: number;
  /** Goods that wait at a station for a buyer who has promised to come. */
  saved: Stock;
}
export interface ColonyMind extends Mind {
  colony: Venture;
}
export const newColonyMind = (brain: Venture['brain'] = 'ahead'): ColonyMind => ({
  ...newMind(),
  colony: { brain, job: null, pace: 300, thought: -1e9, chosen: [], yard: {}, look: 0, trial: null, now: 0, site: 0, since: 0, later: {}, shy: 0, saved: {} },
});
export const isColonyMind = (mind: unknown): mind is ColonyMind => typeof mind === 'object' && mind !== null && 'colony' in mind;
