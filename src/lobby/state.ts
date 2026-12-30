/** A seat may need a fresh snapshot after its transport has already recovered. */
export type LinkState = 'none' | 'unpaired' | 'pairing' | 'syncing' | 'connected' | 'reconnecting' | 'lost';
export interface Presence {
  up: boolean;
  synced?: boolean;
}

export function linkState(
  pairing: boolean,
  seats: (Presence | null)[],
  problem = '',
): LinkState {
  if (pairing) return 'pairing';
  if (!seats.length) return problem ? 'lost' : 'unpaired';
  if (seats.some((s) => !s)) return 'lost';
  if (seats.some((s) => !s?.up)) return 'reconnecting';
  return seats.some((s) => s?.synced === false) ? 'syncing' : 'connected';
}

export function linkStatus(state: LinkState, count = 0) {
  switch (state) {
    case 'pairing': return 'Pairing…';
    case 'reconnecting': return 'Reconnecting over Wi-Fi…';
    case 'syncing': return 'Checking seat…';
    case 'connected': return count ? count + (count === 1 ? ' phone paired' : ' phones paired') : 'Connected';
    case 'lost': return 'Connection lost. Pair again.';
    case 'unpaired': return 'Pair a phone to connect over Wi-Fi.';
    default: return '';
  }
}

export interface WifiView {
  readonly state: LinkState;
  readonly full: boolean;
  seatState(slot: number): LinkState;
}
