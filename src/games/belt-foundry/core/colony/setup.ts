import { CELL, TREASURY, TURN, cosine, headingTo, sine, wrapHeading, type MatchMinutes } from '../../shared';
import { bag } from '../bag';
import { newAccount } from '../market';
import { below, type Streams } from '../random';
import { DEPOT } from '../rules';
import type { Account, State, Station } from '../state';
import { newClock } from './clock';
import { newPeople } from './people';
import { startTown } from './town';

/** Chance in a colony match has streams of its own. So nothing here moves the map, the market or a rival. */
export const COLONY_STREAMS = ['people', 'moods', 'town', 'raiders'] as const;

/**
 * Distance from the middle of the belt to the colony, and the limit for flight.
 * The three exchange routes differ in length. Older pairs were each 3,012 cells from the colony.
 * A match keeps both numbers in its world, so a match that began with the longer way goes on with that.
 */
export const OUT = { colony: 3000 * CELL, reach: 3800 * CELL };

/** Align the colony with one seeded vertex. The other routes then skirt
 * the central hazard at 120 degrees. Keep the bisector for older pairs. */
export function colonyPlace(stations: readonly Station[], streams: Streams): Station {
  const [a, b] = stations;
  const vertex = stations.length === 3 && stations[below(streams, 'town', 3)];
  // Project the actual rounded vertex. Quantising its heading again
  // would introduce a lateral offset at the distant colony.
  if (vertex) {
    const scale = OUT.colony / Math.sqrt(vertex.x ** 2 + vertex.y ** 2);
    return { x: Math.round(vertex.x * scale), y: Math.round(vertex.y * scale), radius: DEPOT.radius, safe: 80 * CELL, colony: true };
  }
  const out = wrapHeading(headingTo(b.x - a.x, b.y - a.y) + TURN / 4 + (below(streams, 'town', 2) * TURN) / 2);
  return { x: Math.round(cosine(out) * OUT.colony), y: Math.round(sine(out) * OUT.colony), radius: DEPOT.radius, safe: 80 * CELL, colony: true };
}

/** Every account has a place for goods at every station. At the colony only its own is ever used. */
export function withColony(traders: Account[]): Account[] {
  for (const { stock, held } of traders) {
    stock.push(bag());
    held.push(bag());
  }
  return traders;
}

/** Before the start is counted, so that what the colony begins with is a part of what the match begins with. */
export function startColony(state: State, minutes: MatchMinutes) {
  const station = state.world.stations.length - 1;
  const account: Account = { ...newAccount('colony', TREASURY, Number.MAX_SAFE_INTEGER, state.world.stations.map(() => bag())), name: 'The colony' };
  const index = state.accounts.push(account) - 1;
  state.colony = { station, clock: newClock(minutes), people: newPeople(state, station), town: startTown(state, account, index) };
}
