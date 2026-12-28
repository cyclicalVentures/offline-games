import type { Neighbour } from '../shared';
import type { Clock } from './clock';
import type { Store } from './store';

/** The other phone, as its own key proved it. */
export interface Partner {
  /** Never changes for one installation. */
  id: string;
  name: string;
  /** The match it has open, or empty. */
  match: string;
}

/** The road to the other phone. It can drop and come back without pairing again. */
export interface Line {
  readonly partner: Partner;
  /** Messages get through right now. */
  readonly up: boolean;
  /** The other phone has its page hidden and will come back. */
  readonly away: boolean;
  /** Only pairing again helps. */
  readonly lost: boolean;
  /** Words for the player once it is lost. */
  readonly problem: string;
  /** Rises whenever messages may have gone missing. Both ends then start over. */
  readonly route: number;
  /** A second lane for positions is open. */
  readonly fast: boolean;
  /** Bytes still waiting to leave. */
  readonly backlog: number;
  /** Read only the currently connected game peer when host diagnostics are on. */
  gameStats?(): Promise<RTCStatsReport | undefined>;
  /** Arrives complete and in order, or the route changes. */
  send(message: Uint8Array): void;
  /** May be lost or overtaken. */
  sendFast(message: Uint8Array): void;
  /** `fast` tells which lane it came over. */
  receive: (message: Uint8Array, fast: boolean) => void;
  changed: () => void;
  /** Lets waiting messages leave first. */
  close(): Promise<void>;
}

export interface PairRequest {
  host: boolean;
  name: string;
  match: string;
  /** Throws with words for the player when this is the wrong phone. */
  check(partner: Partner): void;
  signal: AbortSignal;
}

/** How phones that already have a live link find each other at the same match. */
export interface Meeting {
  host: boolean;
  name: string;
  match: string;
  /** Throws with words for the player when this phone does not belong at the table. */
  check(partner: Partner): void;
  /** Somebody opened the same match. Nobody had to tap anything for it. */
  got(line: Line): void;
  /** Phones with a live link that are not at the table, and what went wrong with one of them last. */
  nearby(phones: Neighbour[], problem: string): void;
}

/** Whether the player is looking. Phones may stop a hidden page at any moment. */
export interface Page {
  readonly hidden: boolean;
  watch(change: () => void): () => void;
}

/** Everything a session needs from the phone it runs on. Tests bring their own. */
export interface Device {
  store: Store;
  clock: Clock;
  page: Page;
  /** Shows the pairing screen. Null when the phone it found comes through `meet`. */
  pair(request: PairRequest): Promise<Line | null>;
  /** Looks for linked phones that open the same match, until the returned function is called. */
  meet(meeting: Meeting): () => void;
  /** Brings these phones back whenever their link is gone, until the returned function is called. */
  keep?(host: boolean, phones: () => readonly { id: string; name: string }[]): () => void;
}
