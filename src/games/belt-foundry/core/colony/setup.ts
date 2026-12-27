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
 * From the middle of the belt to the colony, and how far out ships can fly. A light ship with strong engines, enough power and
 * bots to carry it gets there in less than two minutes, and a loaded liner with small thrusters in nine to ten.
 */
export const COLONY_FAR = 6000 * CELL;
export const REACH = 6800 * CELL;

/** Straight out from the middle between the two exchanges, so that it is as far from one as from the other. */
export function colonyPlace([a, b]: readonly Station[], streams: Streams): Station {
  const out = wrapHeading(headingTo(b.x - a.x, b.y - a.y) + TURN / 4 + (below(streams, 'town', 2) * TURN) / 2);
  return { x: Math.round(cosine(out) * COLONY_FAR), y: Math.round(sine(out) * COLONY_FAR), radius: DEPOT.radius, safe: 80 * CELL, colony: true };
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
