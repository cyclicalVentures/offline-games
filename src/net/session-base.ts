import type { Player, SessionGame } from '../games/contract';
import { applyBatch } from '../play/turn-batch';
import type { WireMode } from '../modem/params';
import { type Clock, type FrameReading, type Link, Notifier, realClock } from './link';
import { ConnectionQuality } from './connection-quality';
import { decodePacket, encodeName, encodePacket, type LogEntry, type Packet, SLOT_SYSTEM, T } from './packet';

export interface SessionOptions {
  gameId: number;
  name: string;
  clock?: Clock;
  lobbyChoice?:number;
  /** Logs protocol events (for the debug drawer). */
  debug?: (msg: string) => void;
}

export const SYS_REVEAL = 2;
export const SYS_NAME = 3;
const SYS_START = 1;
const dec = new TextDecoder();

export function encodeStart(players: Player[], config: Uint8Array): Uint8Array {
  const parts: number[] = [SYS_START, players.length];
  for (const p of players) {
    const n = encodeName(p.name);
    parts.push(p.slot, n.length, ...n);
  }
  parts.push(config.length, ...config);
  return Uint8Array.from(parts);
}

function decodeStart(d: Uint8Array): { players: Player[]; config: Uint8Array } {
  let i = 1;
  const n = d[i++];
  const players: Player[] = [];
  for (let k = 0; k < n; k++) {
    const slot = d[i++];
    const len = d[i++];
    players.push({ slot, name: dec.decode(d.subarray(i, i + len)) });
    i += len;
  }
  const clen = d[i++];
  return { players, config: d.slice(i, i + clen) };
}

/** Channel a client transmits on. */
export function channelForSlot(slot: number, numChannels: number): number {
  return numChannels === 1 ? 0 : 1 + ((slot - 1) % (numChannels - 1));
}

export class ChannelOccupied extends Error {
  constructor() { super('The carrier is occupied.'); }
}

export abstract class SessionBase {
  readonly link: Link;
  readonly game: SessionGame;
  readonly gameId: number;
  readonly clock: Clock;
  readonly name: string;
  readonly lobbyChoice?:number;
  sessionId = 0;
  slot = -1;
  players: Player[] = [];
  log: LogEntry[] = [];
  /** Human-readable status for the UI. */
  status = '';
  transmitting = false;
  onChange: (() => void) | null = null;
  protected notifier: Notifier;
  protected readonly quality = new ConnectionQuality();
  protected debug: (m: string) => void;
  protected closed = false;
  private lastReception = 0;
  private turnaroundUntil = 0;
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(link: Link, game: SessionGame, o: SessionOptions) {
    this.link = link;
    this.game = game;
    this.gameId = o.gameId;
    this.name = o.name;
    this.lobbyChoice=o.lobbyChoice;
    this.clock = o.clock ?? realClock;
    this.debug = o.debug ?? (() => undefined);
    this.notifier = new Notifier(this.clock);
    link.onFrame = (f, ch, mode = 'legacy', reading) => {
      const p = decodePacket(f);
      if (p && !this.closed) {
        this.lastReception = this.clock.now();
        this.turnaroundUntil = this.lastReception + (link.medium === 'wifi' ? 0 : 380);
        this.onPacket(p, ch, mode, reading);
      }
    };
  }

  close() {
    this.closed = true;
    this.link.onFrame = null;
    this.onChange = null;
    this.notifier.notify();
  }

  get started(): boolean {
    return this.log.length > 0;
  }

  protected setStatus(s: string) {
    if (s !== this.status) {
      this.status = s;
      this.changed();
    }
  }

  protected changed() {
    this.onChange?.();
  }

  protected abstract onPacket(p: Packet, channel: number, mode: WireMode, reading?: FrameReading): void;

  protected applyEntry(e: LogEntry) {
    if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_START) {
      const s = decodeStart(e.data);
      this.players = s.players;
      this.game.start(s.players, s.config);
    } else if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_REVEAL) {
      applyBatch(this.game, e.data.subarray(1), this.players.length);
    } else if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_NAME) {
      const slot = e.data[1], name = dec.decode(e.data.subarray(2));
      if (!this.players[slot] || !name) throw new Error('Invalid player name update.');
      this.players[slot].name = name;
      this.game.renamePlayer?.(slot, name);
    } else if (this.game.apply) {
      this.game.apply(e.slot, e.data);
    } else {
      throw new Error('Unexpected individual input in a simultaneous match.');
    }
    this.log.push(e);
  }

  /** Wait until none of the channels are busy, then a short random backoff. */
  protected async carrierSense(channel: number, channels: number[]) {
    const start = this.clock.now();
    const lanes = new Set([...channels, channel]);
    const occupiedSince = new Map<number, number>();
    const acquisitionMs = 1350; // The 63-symbol 75-baud preamble alone lasts 840 ms.
    const busy = () => {
      const now = this.clock.now();
      let occupied = false;
      for (const ch of lanes) {
        if (!this.link.isBusy(ch)) {
          occupiedSince.delete(ch);
          continue;
        }
        const since = occupiedSince.get(ch) ?? now;
        occupiedSince.set(ch, since);
        if (ch === channel || now - since <= acquisitionMs || !this.link.receiving || this.link.receiving(ch))
          occupied = true;
      }
      return occupied;
    };
    const deadline = Math.max(30_000, this.airtime(this.link.mtu, 'bpsk-75') + acquisitionMs);
    while (!this.closed) {
      if (this.clock.now() < this.turnaroundUntil) await this.clock.sleep(this.turnaroundUntil - this.clock.now());
      while (!this.closed && busy()) {
        const elapsed = this.clock.now() - start;
        const since = occupiedSince.get(channel);
        if (since !== undefined && this.clock.now() - since > acquisitionMs && this.link.receiving && !this.link.receiving(channel))
          throw new ChannelOccupied();
        if (elapsed > deadline) throw new ChannelOccupied();
        await this.clock.sleep(65);
      }
      await this.clock.sleep(40 + Math.random() * 120);
      if (!busy() && this.clock.now() >= this.turnaroundUntil) return;
    }
  }

  /** Silence expires quickly. A reply already on air gets time to finish. */
  protected async waitForFeedback(done: () => boolean, quietMs: number, budgetMs: number, channels: number[]) {
    const start = this.clock.now(), end = start + budgetMs;
    let heard = start;
    while (!this.closed && !done()) {
      const now = this.clock.now();
      if (channels.some(ch => this.link.isBusy(ch))) heard = now;
      heard = Math.max(heard, this.lastReception);
      const remaining = Math.min(end, heard + quietMs) - now;
      if (remaining <= 0) return;
      await this.notifier.wait(Math.min(remaining, 120));
    }
  }

  /** Serialised transmit with carrier sense. */
  protected send(p: Packet, channel: number, sense: number[], mode: WireMode = 'legacy', earliest = 0, permitted = () => true, onAir?: () => void): Promise<boolean> {
    const job = this.txChain.then(async () => {
      if (this.closed) return false;
      const delay = earliest - this.clock.now();
      if (delay > 0) await this.clock.sleep(delay);
      if (this.link.supportsChannel?.(channel) === false) throw new ChannelOccupied();
      await this.carrierSense(channel, sense);
      if (this.closed || !permitted()) return false;
      const bytes = encodePacket(p);
      this.transmitting = true;
      this.changed();
      this.debug(`TX ch${channel} ${T[p.type]} ${bytes.length}B ${mode}`);
      try {
        let announced = false;
        const mark = () => { if (!announced) { announced = true; onAir?.(); } };
        await this.link.send(bytes, channel, onAir ? mark : undefined, mode);
        if (onAir) mark();
        return true;
      } catch (error) {
        if (!this.closed) throw error;
        return false;
      } finally {
        this.transmitting = false;
        this.changed();
      }
    });
    this.txChain = job.catch(() => undefined);
    return job;
  }

  protected airtime(bytes: number, mode?: WireMode) {
    return this.link.airtimeMs(bytes, mode);
  }
}
