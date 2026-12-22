import type { LogEntry } from './packet';
import type { SaveStore } from '../play/room';

export interface HostCheckpoint {
  gameState?: unknown;
  session: number; hostId: number; gameId: number;
  clients: { slot: number; name: string; playerId: number; acked?: number }[];
  log: (Omit<LogEntry, 'data'> & { data: number[] })[];
  sealed: [number, number[]][];
  receipts: { slot: number; turn: number; pseq: number; data: number[] }[];
}
export class HostSave {
  private last = '';
  private key: string;
  private active = true;
  constructor(private store: SaveStore | undefined, gameId: number) { this.key = 'host.checkpoint.' + gameId; }
  read(): HostCheckpoint {
    const raw = this.store?.getItem(this.key);
    if (!raw) throw new Error('This phone has no saved hosted match.');
    return JSON.parse(raw);
  }
  write(checkpoint: HostCheckpoint, force = false): boolean {
    if (!this.active || !this.store) return false;
    try {
      const raw = JSON.stringify(checkpoint);
      if (force || raw !== this.last) { this.store.setItem(this.key, raw); this.last = raw; }
      return true;
    } catch { return false; }
  }
  discard() {
    this.active = false;
    try { this.store?.removeItem(this.key); } catch { /* Storage can be unavailable. */ }
  }
}
