import { MAX_BLUEPRINT } from './commands';
import { inspect, type Placed } from './layout';
import { TICK_RATE } from './units';

export const TRIP_CELLS = 1000;
export const TRIP_LIMIT = 20 * 60 * TICK_RATE;
export type TripIssue = 'command' | 'power' | 'bots' | 'propulsion' | 'steering' | 'layout';
export type TripRequest = { modules: Placed[]; prices: number };
export type TripResult = { ticks: number } | { issue: TripIssue | 'timeout' | 'stopped' | 'unavailable' };

/** Check the installed design, even when a ghost part is hovering over the grid. */
export function tripIssue(modules: readonly Placed[]): TripIssue | undefined {
  if (modules.length > MAX_BLUEPRINT) return 'layout';
  const report = inspect(modules);
  if (report.issues.some(i => i.code === 'noCommand')) return 'command';
  if (!report.output) return 'power';
  if (!report.bots) return 'bots';
  if (!report.mobile) return 'propulsion';
  if (!report.buildable) return 'layout';
  if (!report.handling.turn) return 'steering';
}
