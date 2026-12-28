import { CELL, PRICES, distance, turnBetween, type Placed } from '../shared';
import { TRIP_CELLS, TRIP_LIMIT, tripIssue, type TripResult } from '../shared/empty-trip';
import { goBy } from './bag';
import { runCrew } from './crew';
import { runFlight } from './flight';
import { runIndustry } from './industry';
import { assemble, newMatch } from './match';
import { perform } from './orders';
import { runPhysics } from './physics';
import { FIRST_MAP, REST } from './rules';
import { countPosts } from './staff';

/** Same heading at both ends, so the pivot and centre of mass travel the same distance. */
const END = (TRIP_CELLS / 2) * CELL;

/** One finished draft in an isolated game. Nothing is read from the player's match. */
export function tripLane(modules: readonly Placed[], prices = PRICES) {
  const state = newMatch(
    { match: 'empty-trip', seed: 1, players: [{ name: 'Pilot', human: true }] },
    { ...FIRST_MAP, home: [], fields: [] },
  );
  state.project.prices = prices;
  goBy(state);
  state.hulls = [];
  state.corps[0].bots = [];
  state.world.stations = [];
  state.rocks = [];
  state.arrivals = [];
  const ship = assemble(state, 0, 'Draft', modules);
  Object.assign(ship, { x: -END, y: 0, heading: 0 });
  const order = perform(state, 0, { type: 'move', ship: ship.id, x: END, y: 0, heading: 0, queue: false });
  return { state, ship, order };
}

/** Tick the same flight, movement and onboard systems as step(). No map events, rivals or external supply. */
export function emptyTrip(modules: readonly Placed[], deadline = Infinity, prices = PRICES): TripResult {
  const issue = tripIssue(modules);
  if (issue) return { issue };
  const { state, ship, order } = tripLane(modules, prices);
  if (!order.ok) return { issue: 'stopped' };
  while (state.tick < TRIP_LIMIT) {
    if (!(state.tick % 16) && performance.now() >= deadline) return { issue: 'timeout' };
    state.tick++;
    countPosts(state);
    runFlight(state);
    runPhysics(state);
    runIndustry(state);
    runCrew(state);
    if (ship.route.length) continue;
    if (!state.corps[0].notices.some(n => n.code === 'arrived' && n.ship === ship.id)) return { issue: 'stopped' };
    if (ship.vx || ship.vy || ship.spin) continue;
    // A slow turn or the last bit of coast still counts toward the trip.
    if (distance(ship.x, ship.y, END, 0) > 2 * REST.near || Math.abs(turnBetween(ship.heading, 0)) > REST.turned)
      return { issue: 'stopped' };
    return { ticks: state.tick };
  }
  return { issue: 'timeout' };
}
