import type { Seat, Tick } from '../../shared';

/** One decision of a rival: what it could do, what each was worth to it, and what it chose. */
export interface Thought {
  seat: Seat;
  tick: Tick;
  about: 'plan' | 'errand' | 'deal' | 'trade' | 'fight';
  options: { name: string; score: number }[];
  /** Null when it chose to change nothing. */
  choice: string | null;
}

/**
 * Lets tests and tools listen to what rivals weigh. Nobody listens in the app.
 * Decisions never depend on it and matches never store it.
 */
export const trace: { listen: ((thought: Thought) => void) | null } = { listen: null };
