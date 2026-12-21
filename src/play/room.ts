import type { Player, SessionGame } from '../games/contract';

/** An application-facing table. Delivery, retries and physical media stay with the implementation. */
export interface GameRoom {
  readonly players: Player[];
  readonly seat: number | null;
  readonly started: boolean;
  readonly status: string;
  start(): void;
  submit(slot: number, data: Uint8Array): Promise<boolean>;
  requestUpdate?(): Promise<void>;
  close(): Promise<void>;
}

export type OpenRoom = (role: 'host' | 'crew', name: string, game: SessionGame,
  options: { gameId: number; maxPlayers: number }, changed: () => void) => Promise<GameRoom>;

export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
