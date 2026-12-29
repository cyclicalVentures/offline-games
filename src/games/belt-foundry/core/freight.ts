import { FREIGHT } from '../shared';
import { KINDS } from './bag';
import { notify } from './notices';
import type { Purchase, State, Trip } from './state';
import { countLanding, countLoading } from './tally';

/**
 * Somebody bought goods that lie at one station and wants to fetch them at another. The next freighter there takes them,
 * and what does not fit goes on the one after that. Room at the other end was set aside with the order. Until they are
 * there they are at no station and aboard no ship, only in `freight`.
 */
export function send(state: State, owner: number, good: number, qty: number, from: number, to: number, price: number, purchase?: Purchase) {
  state.ledger.stations[from].taken[good] += qty;
  loadFreight(state, owner, good, qty, from, to, price, FREIGHT.trip, purchase);
}

/** At the Colony the trade already checked goods out of the station. The
 * paid consignment uses the same hold, landing, visibility and reservation
 * as inter-exchange freight. Only the length of the crossing differs. */
export function loadFreight(state: State, owner: number, good: number, qty: number, from: number, to: number, price: number, duration: number, purchase?: Purchase) {
  while (qty > 0) {
    const trip = nextTrip(state, from, to, duration);
    const n = Math.min(qty, FREIGHT.hold - loaded(trip));
    countLoading(state, trip, owner, good, n, price);
    const load = trip.loads.find((l) => l.owner === owner && l.good === good);
    if (load) load.n += n;
    else trip.loads.push({ owner, good, n });
    purchase?.parcels.push({ order: purchase.order, fill: state.accounts[owner].nextFill, trip: trip.id, due: trip.due, qty: n });
    qty -= n;
  }
}
const loaded = (trip: Trip) => trip.loads.reduce((sum, { n }) => sum + n, 0);
/** Each directed route loads one freighter at a time. */
function nextTrip({ freight, tick }: State, from: number, to: number, duration: number): Trip {
  const same = freight.trips.filter((t) => t.from === from && t.to === to);
  const waiting = same.find((t) => t.left > tick && loaded(t) < FREIGHT.hold);
  if (waiting) return waiting;
  const left = Math.max(tick, same.at(-1)?.left ?? 0) + FREIGHT.load;
  const trip = { id: freight.next++, from, to, left, due: left + duration, loads: [] };
  freight.trips.push(trip);
  return trip;
}

export function runFreight(state: State) {
  const { freight, tick } = state;
  for (const trip of freight.trips) {
    if (trip.landed || trip.due > tick) continue;
    trip.landed = true;
    for (const { owner, good, n } of trip.loads) {
      const account = state.accounts[owner];
      countLanding(state, owner, trip.to, good, n);
      account.incoming -= n;
      account.stock[trip.to][good] += n;
      for (const p of state.corps[owner]?.purchases ?? []) if (p.good === good && p.station === trip.to)
        for (const lot of p.parcels) if (lot.trip === trip.id) delete lot.due;
      state.ledger.stations[trip.to].brought[good] += n;
      notify(state, owner, { code: 'freightIn', urgent: false, good, n, station: trip.to });
    }
  }
  freight.trips = freight.trips.filter((t) => t.due + FREIGHT.shown > tick);
}

/** Units on a freighter or waiting for one, of everybody or of one owner. */
export function* underWay({ freight }: State, owner?: number) {
  for (const { landed, loads, to } of freight.trips)
    if (!landed) for (const load of loads) if (owner === undefined || load.owner === owner) yield { ...load, to };
}

/** What everybody sees of them. */
export const freightersOf = ({ freight }: State) =>
  freight.trips.filter((t) => !t.landed).map(({ id, from, to, left, due }) => [id, { from, to, left, due }] as const);
/** What one owner has on them, or had until a moment ago. The numbers say nothing about the goods of others. */
export const loadsOf = ({ freight }: State, owner: number) =>
  freight.trips.flatMap(({ id, to, due, landed, loads }) =>
    loads.filter((l) => l.owner === owner).map(({ good, n }) => ({ id: id * KINDS + good, good, n, to, due, landed })),
  );
