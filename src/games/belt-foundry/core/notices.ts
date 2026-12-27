import type { Corp, Entry, State } from './state';

const KEEP = 40;
/** Two equal notices this close together are one event. */
const REPEAT = 200;

/**
 * Adds one line to a player's own feed. Troubles that go on for a while pass
 * `quiet`, the time until the same ship may complain about the same thing again.
 */
export function notify(state: State, seat: number, entry: Omit<Entry, 'id' | 'tick'>, quiet = 0) {
  const corp = state.corps[seat];
  if (!corp) return;
  const same = (n: Entry) =>
    n.code === entry.code &&
    n.ship === entry.ship &&
    (quiet > 0 ||
      (n.module === entry.module &&
        n.good === entry.good &&
        n.rock === entry.rock &&
        n.seat === entry.seat &&
        n.n === entry.n));
  if (entry.order) {
    if (!corp.human) return;
    // A single cumulative fill row per order. Give each update a fresh unread number.
    // Keep a stop's trigger separate, even when it executes in this very tick.
    if (entry.code === 'orderPartial' || entry.code === 'orderFilled') {
      const i = corp.notices.findIndex((n) => n.code === 'orderPartial' && n.order?.id === entry.order!.id);
      if (i >= 0) corp.notices.splice(i, 1);
    }
  } else if (corp.notices.some((n) => state.tick - n.tick < (quiet || REPEAT) && same(n))) return;
  append(corp, state.tick, entry);
}

/** The passenger system already groups accepted arrivals. Two equal batches can be real. */
export function announceDelivery(state: State, seat: number, ship: number | undefined, n: number, cash: number, last: number) {
  for (const corp of state.corps) {
    if (corp.seat !== seat && !corp.human) continue;
    // The public line carries no ship, route, fare or passenger identity. Only
    // the delivering company's copy doubles as its existing private receipt.
    append(corp, last, {
      code: 'delivered', urgent: true, seat, n,
      ...(corp.seat === seat && { ship, price: cash }),
    });
  }
}

function append(corp: Corp, tick: number, entry: Omit<Entry, 'id' | 'tick'>) {
  const line: Entry = { id: corp.nextNotice++, tick, code: entry.code, urgent: entry.urgent };
  // Leave absent fields out, so a saved match stays plain JSON.
  for (const [key, value] of Object.entries(entry))
    if (value !== undefined) (line as unknown as Record<string, unknown>)[key] = value;
  corp.notices.push(line);
  if (corp.notices.length > KEEP) corp.notices.shift();
}
