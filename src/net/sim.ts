/**
 * In-memory "air" for testing the session layer without audio: frames take
 * realistic airtime, overlapping frames on the same channel collide, a
 * transmitting device is deaf, and frames can be randomly lost.
 */
import { Link } from './link';

interface Tx {
  from: SimLink;
  channel: number;
  start: number;
  end: number;
  frame: Uint8Array;
  collided: boolean;
}

export interface SimOptions {
  numChannels?: number;
  lossRate?: number;
  /** ms of airtime per byte, plus fixed overhead (defaults approximate the real modem). */
  msPerByte?: number;
  overheadMs?: number;
  rand?: () => number;
}

export class SimAir {
  readonly links: SimLink[] = [];
  readonly numChannels: number;
  lossRate: number;
  readonly msPerByte: number;
  readonly overheadMs: number;
  private active: Tx[] = [];
  private rand: () => number;
  /** Stats */
  sent = 0;
  collisions = 0;
  lost = 0;
  constructor(o: SimOptions = {}) {
    this.numChannels = o.numChannels ?? 4;
    this.lossRate = o.lossRate ?? 0;
    this.msPerByte = o.msPerByte ?? 27;
    this.overheadMs = o.overheadMs ?? 520;
    this.rand = o.rand ?? Math.random;
  }
  createLink(name = `n${this.links.length}`): SimLink {
    const l = new SimLink(this, name);
    this.links.push(l);
    return l;
  }
  airtime(bytes: number) {
    return this.overheadMs + bytes * this.msPerByte;
  }
  busy(channel: number, except: SimLink): boolean {
    const now = Date.now();
    // carrier sense only works after ~150 ms of a frame (detection latency)
    return this.active.some((t) => t.channel === channel && t.from !== except && now >= t.start + 150 && now < t.end);
  }
  transmit(from: SimLink, frame: Uint8Array, channel: number): Promise<void> {
    const start = Date.now();
    const dur = this.airtime(frame.length);
    const tx: Tx = { from, channel, start, end: start + dur, frame, collided: false };
    for (const t of this.active) {
      if (t.channel === channel && t.end > start) {
        t.collided = true;
        tx.collided = true;
      }
    }
    this.active.push(tx);
    this.sent++;
    return new Promise((resolve) => {
      setTimeout(() => {
        this.active = this.active.filter((t) => t !== tx);
        if (tx.collided) this.collisions++;
        for (const l of this.links) {
          if (l === from || !l.listening.has(channel) || tx.collided) continue;
          // receiver was transmitting at any point during this frame -> deaf
          if (l.txUntil > tx.start || l.transmitting) continue;
          if (this.rand() < this.lossRate) {
            this.lost++;
            continue;
          }
          const copy = tx.frame.slice();
          // small decode latency
          setTimeout(() => l.onFrame?.(copy, channel), 30);
        }
        resolve();
      }, dur);
    });
  }
}

export class SimLink implements Link {
  readonly mtu = 255;
  onFrame: ((frame: Uint8Array, channel: number) => void) | null = null;
  listening = new Set<number>();
  transmitting = false;
  txUntil = 0;
  log: string[] = [];
  constructor(
    private readonly air: SimAir,
    readonly name: string,
  ) {}
  get numChannels() {
    return this.air.numChannels;
  }
  async send(frame: Uint8Array, channel: number, onStart?: (durationMs: number) => void): Promise<void> {
    if (this.transmitting) throw new Error(`${this.name}: already transmitting`);
    this.transmitting = true;
    try {
      const playing = this.air.transmit(this, frame, channel);
      onStart?.(this.airtimeMs(frame.length));
      await playing;
    } finally {
      this.transmitting = false;
      this.txUntil = Date.now();
    }
  }
  listen(channels: number[]) {
    this.listening = new Set(channels);
  }
  isBusy(channel: number): boolean {
    return this.air.busy(channel, this);
  }
  airtimeMs(bytes: number): number {
    return this.air.airtime(bytes);
  }
}
