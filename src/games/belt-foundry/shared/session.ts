import type { Command, Envelope } from './commands';
import type { GameMode, MatchMinutes } from './mode';
import type { PoseBuffer } from './poses';
import type { Receipt } from './receipts';
import type { Seat, Tick } from './units';
import type { View } from './view';

export const RIVAL_NAMES = ['Solar Forge', 'Deepfield', 'Arc Freight', 'Kestrel Works'] as const;
export const MAX_RIVALS = RIVAL_NAMES.length;
/** The host chooses one raid schedule for the belt, even with zero rivals. */
export const PIRATE_LEVELS = ['easy', 'standard', 'hard'] as const;
export type PirateDifficulty = (typeof PIRATE_LEVELS)[number];
/** In match minutes. The limit applies only to raids, never to the game. */
export const PIRATE_SCHEDULE = {
  easy: { first: 8, every: 12, waves: 4 },
  standard: { first: 6, every: 8, waves: 6 },
  hard: { first: 5, every: 7, waves: 7 },
} as const;
export const isPirateLevel = (v: unknown): v is PirateDifficulty => PIRATE_LEVELS.some(level => level === v);
export const pirateLevelOf = (v: unknown): PirateDifficulty => isPirateLevel(v) ? v : 'standard';
export const DIFFICULTIES = ['relaxed', 'standard'] as const;
export type RivalDifficulty = (typeof DIFFICULTIES)[number];
export const isDifficulty = (value: unknown): value is RivalDifficulty => DIFFICULTIES.some((level) => level === value);
export const difficultyOf = (value: unknown): RivalDifficulty => isDifficulty(value) ? value : 'standard';
/** By rival number, independent of how many human seats have joined. */
export const rivalLevels = (levels: unknown): RivalDifficulty[] =>
  RIVAL_NAMES.map((_, i) => difficultyOf(Array.isArray(levels) ? levels[i] : undefined));
/** The phone that hosts and up to three others. */
export const MAX_HUMANS = 4;

export interface MatchOptions {
  /** Null picks a fresh map when the match starts. */
  seed: number | null;
  /** Industrial rivals that can win. Market traders are always present and cannot. */
  rivals: number;
  /** An absent entry uses the original Standard controller. */
  difficulties?: readonly RivalDifficulty[];
  /** Absent in lessons and matches started before selectable raids. */
  pirates?: PirateDifficulty;
  /** The short solo lesson for the chosen mode, without rivals. */
  practice: boolean;
  /** Which game it is. The host chooses, and everybody who joins plays that one. */
  mode: GameMode;
  /** How long a colony match lasts. The warp race has no clock. */
  minutes: MatchMinutes;
}
export const DEFAULT_OPTIONS: MatchOptions = { seed: null, rivals: 3, pirates: 'standard', practice: false, mode: 'warp', minutes: 40 };

/** Where the phone of a seat is right now, as far as the host knows. */
export type Presence =
  | 'here'
  /** It said that its player switched to something else. */
  | 'away'
  /** The connection is being set up or repaired. */
  | 'joining'
  /** No connection. It has to come back by itself or pair again. */
  | 'gone';
export interface LobbySeat {
  seat: Seat;
  name: string;
  you: boolean;
  host: boolean;
  connected: boolean;
  ready: boolean;
  presence: Presence;
}
export interface LobbyView {
  /** Disclosure only. Guests never receive any recording payload. */
  recording?: boolean;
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
  /** Phones with a live link to this one that have not opened this match yet. */
  nearby: readonly Neighbour[];
}
export interface Neighbour {
  name: string;
  /** This phone joined the other one, so everybody else is connected to that one and not to us. */
  centre: boolean;
}

export interface PauseView {
  /** `host`: the host stopped the match and goes on when they like. `asked`: a guest did, and everyone has to agree. */
  reason: 'host' | 'asked' | 'away' | 'disconnected' | 'restored' | 'saveFailed';
  /** Seats that must return, or say that play may go on. */
  waitingFor: Seat[];
  /** Milliseconds until play continues, or null while still waiting. */
  resumesIn: number | null;
}

export type SessionPhase = 'lobby' | 'playing' | 'over' | 'closed';
export type SessionChange = 'lobby' | 'link' | 'pause' | 'view' | 'receipt' | 'saved' | 'closed';

/** One player's seat at a match. The same for a host, a guest and solo play. */
export interface BeltSession {
  /** Local host only. Never sent as a table message or seat view. */
  readonly debugStatus?: 'off' | 'recording' | 'failed' | 'full';
  readonly debugWriter?: string;
  recordDebug?(on: boolean): void;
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
  /** Smooth positions of ships and rocks for drawing at display rate. */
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

  /**
   * Opens the pairing screen for one more phone. Phones that are already
   * connected to this one through the lobby come to the table by themselves.
   */
  pair(): Promise<void>;
  configure(options: Partial<MatchOptions>): void;
  setReady(on: boolean): void;
  start(): Promise<void>;
  /** Stops the match for everyone at once. */
  askPause(): void;
  /** Agrees to go on. Play continues after a short countdown when nobody is missing any more. */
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
  /** Optional local presentation details. Older phone slots may have none. */
  game?: GameMode;
  practice?: boolean;
  seat?: Seat;
  ends?: Tick;
  /** Everyone at the table, by seat. */
  names: string[];
  /** Milliseconds since 1970. */
  updated: number;
  tick: Tick;
  phase: SessionPhase;
  /** Set when the slot cannot be opened, with the reason in words. */
  problem: string;
  /** What to know before opening it, or empty. */
  note: string;
}

export interface OpenOptions {
  mode: BeltSession['mode'];
  name: string;
  /** Resume this match. A guest may leave it out and receive the host's match when pairing. */
  match?: string;
  signal?: AbortSignal;
}
