import type { WifiView } from '../lobby/state';
import type { Player, SessionGame } from '../games/contract';

export interface PeerConnection {
  slot: number;
  name: string;
  status: 'waiting' | 'heard' | 'pending' | 'retrying' | 'lost';
  signal?: { ageMs: number; modulation: string; baud: number; carrierHz?: number; snrDb?: number };
  attempts: number;
  confirmed: number;
  lastSend?: { kind: 'order' | 'update'; channel: number; carrierHz?: number; modulation: string; baud: number; attempt: number };
  lastData?: { kind: 'order' | 'update'; bytes: number; wireBytes: number; coding: string };
}

export interface GameRoom {
  wifi?: WifiView;
  readonly soundPaused?: boolean;
  readonly catchingUp?: boolean;
  readonly awaitingOrder?: boolean;
  pair?(): Promise<void>;
  resumeSound?(): Promise<void>;
  readonly connections?: PeerConnection[];
  readonly players: Player[];
  readonly seat: number | null;
  readonly started: boolean;
  readonly status: string;
  readonly locked: number[];
  start(config: Uint8Array): void;
  submit(slot: number, data: Uint8Array): Promise<boolean>;
  standIn?(slot: number, data: Uint8Array): boolean;
  save?(): boolean;
  requestUpdate?(): Promise<void>;
  discard?(): void;
  close(): Promise<void>;
}
export interface RoomOptions {
  transport?: 'wifi'|'sound'; gameId: number; maxPlayers: number; lobbyChoice?: number; resume?: boolean; store?: SaveStore; guestKey?: string; signal?: AbortSignal;
}
export type OpenRoom = (role: 'host' | 'crew', name: string, game: SessionGame,
  options: RoomOptions, changed: () => void) => Promise<GameRoom>;
export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
