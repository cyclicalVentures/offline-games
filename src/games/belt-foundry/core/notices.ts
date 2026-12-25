import type { Entry, State } from './state';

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
        n.deposit === entry.deposit &&
        n.seat === entry.seat &&
        n.n === entry.n));
  if (corp.notices.some((n) => state.tick - n.tick < (quiet || REPEAT) && same(n))) return;
  const line: Entry = { id: corp.nextNotice++, tick: state.tick, code: entry.code, urgent: entry.urgent };
  // Leave absent fields out, so a saved match stays plain JSON.
  for (const [key, value] of Object.entries(entry))
    if (value !== undefined) (line as unknown as Record<string, unknown>)[key] = value;
  corp.notices.push(line);
  if (corp.notices.length > KEEP) corp.notices.shift();
}
