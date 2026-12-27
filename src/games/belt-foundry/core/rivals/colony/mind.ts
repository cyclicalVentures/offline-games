import type { Stock } from '../../../shared';
import { newMind, type Mind } from '../survey';
import type { Act } from './plan';

/** What a colony rival is doing, and what it found out while doing that. Plain JSON, like all of the state. */
export interface Job {
  act: Act;
  since: number;
  /** Flying there, at work there. */
  stage: 'way' | 'work';
}
export interface Venture {
  /** How it decides: it looks ahead, or takes what pays best at once. The second is there to compare with. */
  brain: 'ahead' | 'simple';
  job: Job | null;
  /** Cents a second that its plans bring on average, and when it last thought. */
  pace: number;
  thought: number;
  /** Rooms it has decided on, by the name of the step, and what each of the others was worth when it last looked. */
  chosen: string[];
  yard: Record<string, number>;
  /** Which one it looks at next. */
  look: number;
  /** Units a second it dug at its last rocks. */
  digs: number;
  /** What was in the rock and aboard when it began there. */
  began: { tick: number; units: number };
  /** Goods that wait at a station for a buyer who has promised to come. */
  saved: Stock;
}
export interface ColonyMind extends Mind {
  colony: Venture;
}
export const newColonyMind = (brain: Venture['brain'] = 'ahead'): ColonyMind => ({
  ...newMind(),
  colony: { brain, job: null, pace: 0, thought: -1e9, chosen: [], yard: {}, look: 0, digs: 0, began: { tick: 0, units: 0 }, saved: {} },
});
export const isColonyMind = (mind: unknown): mind is ColonyMind => typeof mind === 'object' && mind !== null && 'colony' in mind;
