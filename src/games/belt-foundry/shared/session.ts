import type { Command, Envelope } from './commands';
import type { PoseBuffer } from './poses';
import type { Receipt } from './receipts';
import type { Seat, Tick } from './units';
import type { View } from './view';

export const SKILLS = ['easy', 'normal', 'hard'] as const;
/** Changes how far ahead rivals plan and how quickly they react. Never what they own or see. */
export type Skill = (typeof SKILLS)[number];
export const MAX_RIVALS = 4;
export const MAX_HUMANS = 2;

export interface MatchOptions {
  /** Null picks a fresh map when the match starts. */
  seed: number | null;
  /** Industrial rivals that can win. Market traders are always present and cannot. */
  rivals: number;
  skill: Skill;
}
export const DEFAULT_OPTIONS: MatchOptions = { seed: null, rivals: 3, skill: 'normal' };

export interface LobbySeat {
  seat: Seat;
  name: string;
  you: boolean;
  host: boolean;
  connected: boolean;
  ready: boolean;
}
export interface LobbyView {
  seats: LobbySeat[];
  options: MatchOptions;
  /** Every human seat is connected and ready. Only the host can start. */
  canStart: boolean;
}

export type LinkState =
  /** Playing alone. */
  | 'none'
  | 'unpaired'
  | 'pairing'
  /** Paired. Checking the seat, the match and the build. */
  | 'syncing'
  | 'connected'
  /** The route dropped and may come back by itself. */
  | 'reconnecting'
  /** Pair again to continue. */
  | 'lost';
export interface LinkView {
  state: LinkState;
  /** Words for the player, or empty. */
  problem: string;
  /** True when positions arrive on their own unordered channel. */
  fastPoses: boolean;
}

export interface PauseView {
  reason: 'asked' | 'away' | 'disconnected' | 'restored' | 'saveFailed';
  /** Seats that must return, or agree to go on when a player asked for the pause. */
  waitingFor: Seat[];
  /** Milliseconds until play continues, or null while still waiting. */
  resumesIn: number | null;
}

export type SessionPhase = 'lobby' | 'playing' | 'over' | 'closed';
export type SessionChange = 'lobby' | 'link' | 'pause' | 'view' | 'receipt' | 'saved' | 'closed';

/** One player's seat at a match. The same for a host, a guest and solo play. */
export interface BeltSession {
  readonly mode: 'solo' | 'host' | 'guest';
  readonly match: string;
  readonly phase: SessionPhase;
  readonly seat: Seat | null;
  readonly lobby: LobbyView;
  readonly link: LinkView;
  /** Time stands still for everyone while this is set. */
  readonly pause: PauseView | null;
  /** Null until the match starts. Replaced, never mutated. */
  readonly view: View | null;
  /** Smooth ship positions for drawing at display rate. */
  readonly poses: PoseBuffer;
  /** Commands the host has not confirmed yet, oldest first. They survive a reload. */
  readonly pending: readonly Envelope[];
  /** The last match tick known to be safely stored on the host phone. */
  readonly savedTick: Tick;

  /**
   * Sends one command. Resolves with the host's saved receipt, which may be a
   * refusal. Stays pending through a lost connection and is retried with the
   * same id, so it can never apply twice. Rejects only if the session closes.
   */
  send(command: Command): Promise<Receipt>;
  subscribe(listener: (change: SessionChange) => void): () => void;

  /** Opens the existing Wi-Fi pairing dialog. Used for the first link and after `lost`. */
  pair(): Promise<void>;
  configure(options: Partial<MatchOptions>): void;
  setReady(on: boolean): void;
  start(): Promise<void>;
  askPause(): void;
  /** Agrees to go on. Play continues when everyone has. */
  resume(): void;
  /** Stores the exact current tick. */
  save(): Promise<void>;
  /** Saves a running match, then leaves. */
  close(): Promise<void>;
}

export interface SaveSlot {
  match: string;
  title: string;
  mode: BeltSession['mode'];
  /** Everyone at the table, by seat. */
  names: string[];
  /** Milliseconds since 1970. */
  updated: number;
  tick: Tick;
  phase: SessionPhase;
  /** Set when the slot cannot be opened, with the reason in words. */
  problem: string;
}

export interface OpenOptions {
  mode: BeltSession['mode'];
  name: string;
  /** Resume this match. A guest may leave it out and receive the host's match when pairing. */
  match?: string;
  signal?: AbortSignal;
}
