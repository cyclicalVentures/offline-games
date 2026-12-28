import type { EventView } from '../shared';
import { partCentre } from './hull';
import type { Happening, Hull, Part, State } from './state';

/** How long something that happened stays known. Long enough for a phone that is a few views behind. */
const KEPT = 30;

// Outside the simulation and its saves. Used only by the opted-in authority.
const health = new WeakMap<State, (...row: number[]) => void>();
export function observeHealth(state: State, watch?: (...row: number[]) => void) {
  if (watch) health.set(state, watch);
  else health.delete(state);
}
export function observedHealth(state: State, hull: Hull, part: Part, old: number, at: {x:number; y:number}, by?: number) {
  health.get(state)?.(by ?? -1,hull.owner,hull.id,part.id,old,part.hp,at.x,at.y,+(part.hp === 0));
}

/**
 * Writes down what happened to a module, so that nobody who draws the match has
 * to guess why one came or went. It never changes what happens in the match.
 */
export function record(
  state: State,
  what: EventView['what'],
  hull: Hull,
  { id, type, x, y, rot }: Pick<Part, 'id' | 'type' | 'x' | 'y' | 'rot'>,
  more: Pick<Happening, 'was' | 'n' | 'rock'> = {},
) {
  // Matches saved by an earlier build have no such list yet.
  const log = (state.events ??= { next: 1, list: [] });
  const at = partCentre(hull, { type, x, y, rot });
  log.list.push({
    id: log.next++,
    tick: state.tick,
    what,
    owner: hull.owner,
    hull: hull.id,
    part: id,
    type,
    x,
    y,
    rot,
    at: { x: Math.round(at.x), y: Math.round(at.y) },
    ...more,
  });
}
/** Call every tick. */
export function forget(state: State) {
  const { events } = state;
  if (events?.list.length && events.list[0].tick < state.tick - KEPT)
    events.list = events.list.filter((e) => e.tick >= state.tick - KEPT);
}
