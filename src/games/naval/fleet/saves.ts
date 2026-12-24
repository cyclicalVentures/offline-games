import type { SaveStore } from '../../../play/room';
import type { HostCheckpoint } from '../../../net/host-checkpoint';
import type { GuestCheckpoint } from '../../../net/guest-checkpoint';
import { SLOT_SYSTEM } from '../../../net/packet';
import { SYS_REVEAL } from '../../../net/session-base';
import { FLEET_RULES, type State } from './model';
import { FLEET_GAME_ID, formerLastRound } from './orders';

export const localKey = 'last-light.fleet.local.' + FLEET_RULES;
export const hostedKey = 'last-light.fleet.hosted.' + FLEET_GAME_ID + '.' + FLEET_RULES;
const hostKey = 'host.checkpoint.' + FLEET_GAME_ID;
function previousKey(key: string) {
  if (key === hostedKey) return 'last-light.fleet.hosted.51.18';
  if (key === hostKey) return 'host.checkpoint.51';
  if (key === localKey || key.startsWith(localKey + '.'))
    return 'last-light.fleet.local.18' + key.slice(localKey.length);
}

// Only previously awarded voyage results need a replay marker. Never infer
// completion from the number of orders played so far. Keep the original
// START fingerprint, roster, sealed orders and deterministic state hash.
function markResults(state: State, reveals: number[][], offset: number) {
  const rounds = state.previous.map((v) => v.rounds);
  if (state.done) rounds.push(state.round);
  let turn = 0;
  for (const count of rounds) {
    turn += count;
    if (count !== formerLastRound[state.length]) continue;
    const reveal = reveals[turn - 1];
    if (reveal?.[offset] !== turn) throw Error('Missing voyage result.');
    reveal.splice(offset, 0, 0);
  }
}

function upgrade(key: string, raw: string) {
  if (key === localKey) {
    const save = JSON.parse(raw);
    if (save.config[0] !== 18) throw Error('Unexpected fleet rules.');
    markResults(save.gameState, save.reveals, 0);
    return JSON.stringify(save);
  }
  if (key === hostKey || key === localKey + '.guest') {
    const save: HostCheckpoint | GuestCheckpoint = JSON.parse(raw);
    if (save.gameId !== 51) throw Error('Unexpected fleet game.');
    save.gameId = FLEET_GAME_ID;
    // Guests only have a hash. A guest missing a historic result gets the
    // annotated log from its original host through the existing replay path.
    if (key === hostKey) {
      if (!('gameState' in save)) throw Error('Missing saved fleet.');
      const reveals = save.log.filter((e) => e.slot === SLOT_SYSTEM && e.data[0] === SYS_REVEAL);
      markResults(
        save.gameState as State,
        reveals.map((e) => e.data),
        1,
      );
    }
    return JSON.stringify(save);
  }
  return raw;
}

// Read through to v18 without modifying the last usable copy. Once a slot
// has been replaced or explicitly cleared, it must never reappear on reload.
export function fleetSaves(store?: SaveStore): SaveStore | undefined {
  if (!store) return;
  return {
    getItem(key) {
      const value = store.getItem(key);
      if (value !== null) return value || null;
      const old = previousKey(key);
      const raw = old && store.getItem(old);
      return raw ? upgrade(key, raw) : null;
    },
    setItem: (key, value) => store.setItem(key, value),
    removeItem(key) {
      const old = previousKey(key);
      if (old && store.getItem(old) !== null) store.setItem(key, '');
      else store.removeItem(key);
    },
  };
}
