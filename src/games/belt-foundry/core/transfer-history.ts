import { exchanges, units, type AutomationEndpoint } from '../shared';
import { toStock } from './bag';
import type { Corp, State, Transfer } from './state';

// The isolated factory yard has its own workers. Colonies never lend any.
let shipCrewsOnly = false;
export function withShipCrews60<T>(play: () => T): T {
  const before = shipCrewsOnly;
  shipCrewsOnly = true;
  try { return play(); } finally { shipCrewsOnly = before; }
}
export const staffedDepot = (state: State, corp: Corp, station: number | undefined) =>
  !shipCrewsOnly && station !== undefined && station >= 0 && station < exchanges(state.world) && state.accounts[corp.seat].kind === 'corp';

// Up to 28.58 the company queue refused a ninth shipment, including paid pickups.
// Keep those refusals and the old dispatch order only during journal replay.
let limited = false;
export const replaying58 = () => limited;
export const oldQueueFull = (corp: Corp, extra = 1) => limited && corp.transfers.length + extra > 8;
export function withTransfers58<T>(play: () => T): T {
  const previous = limited;
  limited = true;
  try { return play(); } finally { limited = previous; }
}

// An older journal must re-create the original transfers and state hashes.
let old = false;
export const replaying49 = () => old;
export function withTransfers49<T>(play: () => T): T {
  const previous = old;
  old = true;
  try {
    return play();
  } finally {
    old = previous;
  }
}

// Only during synchronous journal replay. Live ticks (even on an upgraded
// match) share the same transfer between both endpoint crews.
let singleCrew = false;
export const replaying52 = () => singleCrew;
export function withTransferCrews52<T>(play: () => T): T {
  const previous = singleCrew;
  singleCrew = true;
  try {
    return play();
  } finally {
    singleCrew = previous;
  }
}

/** Called only for a successful manual transfer, never a market receipt or a shuttle leg. */
export function rememberLoad(corp: Corp, first: number) {
  if (old || !corp.human) return;
  // An explicit bulk unload issues one ID per ship, in order, in this command.
  for (const t of corp.transfers) if (t.id >= first) t.manifest = toStock(t.left);
}

export function finishLoad(corp: Corp, transfer: Transfer) {
  const { manifest, id, station, from, to, moved } = transfer;
  if (!manifest || !moved || moved !== units(manifest)) return;
  const endpoint = (end: Transfer['from']): AutomationEndpoint =>
    end === 'depot' ? { station: station! } : { ship: end };
  const history = corp.completedTransfers ??= [];
  history.push({ id, from: endpoint(from), to: endpoint(to), goods: manifest });
  if (history.length > 8) history.shift();
}
