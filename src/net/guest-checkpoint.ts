import type { SaveStore } from '../play/room';
import type { HostCheckpoint } from './host-checkpoint';

/** The public replay and this captain's own unconfirmed order. Other captains'
 * private orders live only in the host's inbox until the round is revealed. */
export interface GuestCheckpoint {
  session: number;
  hostId: number;
  playerId: number;
  slot: number;
  gameId: number;
  log: HostCheckpoint['log'];
  hash: number;
  start?: number;
  pseq: number;
  order: { turn: number; pseq: number; data: number[] } | null;
}

export class GuestSave {
  constructor(private store: SaveStore | undefined, private key: string) {}

  read(): GuestCheckpoint {
    const raw = this.store?.getItem(this.key);
    if (!raw) throw new Error('This phone has no saved guest seat.');
    return JSON.parse(raw);
  }
  write(checkpoint: GuestCheckpoint): boolean {
    if (!this.store) return false;
    try { this.store.setItem(this.key, JSON.stringify(checkpoint)); return true; } catch { return false; }
  }
  discard() {
    try { this.store?.removeItem(this.key); } catch { /* Storage may be unavailable. */ }
  }
}
