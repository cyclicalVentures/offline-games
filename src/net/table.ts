/** Small diagnostic frames on one shared carrier. Game sessions can use the same Link with FDMA. */
import { BitReader, BitWriter } from './bits';
import type { Link } from './link';

export type Role = 'host' | 'crew';
export type Check = 'idle' | 'waiting' | 'confirmed' | 'timeout';
export type EntryKind = 'system' | 'sent' | 'received' | 'error';
export const MAX_NAME_BYTES = 16;
export const MAX_TEXT_BYTES = 120;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const SIGNATURE = 0x73;
export enum Signal { Join = 1, Welcome, Receipt, RollCall, Text }
export interface TableFrame { type: Signal; from: number; to: number; token: number; body: string }
export const displayId = (id: number) => id.toString(16).padStart(4, '0').toUpperCase();
export const randomId = () => 1 + Math.floor(Math.random() * 65535);

export function encodeTableFrame(frame: TableFrame): Uint8Array {
  const body = encoder.encode(frame.body);
  return new BitWriter().write(SIGNATURE, 8).write(frame.type, 8).write(frame.from, 16)
    .write(frame.to, 16).write(frame.token, 16).writeBytes(body).finish();
}

function parse(bytes: Uint8Array): TableFrame | null {
  if (bytes.length < 8 || bytes[0] !== SIGNATURE) return null;
  const reader = new BitReader(bytes.subarray(1));
  const type = reader.read(8);
  const from = reader.read(16);
  const to = reader.read(16);
  const token = reader.read(16);
  if (!from || !token || type < Signal.Join || type > Signal.Text) return null;
  const bodyBytes = bytes.subarray(8);
  const limit = type === Signal.Text ? MAX_TEXT_BYTES : (type === Signal.Join || type === Signal.Welcome) ? MAX_NAME_BYTES : 0;
  if (bodyBytes.length > limit || (limit > 0 && !bodyBytes.length)) return null;
  try { return { type, from, to, token, body: decoder.decode(bodyBytes) }; }
  catch { return null; }
}

type Changed = (kind?: EntryKind, text?: string) => void;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export type WaitStage = 'queued' | 'turnaround' | 'busy' | 'backoff' | 'audio';
export interface TransmissionTiming {
  signal: Signal;
  attempt: number;
  stage: WaitStage | 'playing' | 'sent' | 'failed' | 'cancelled';
  requestedAt: number;
  stageSince: number;
  startedAt: number | null;
  airtimeMs: number;
  waits: Record<WaitStage, number>;
}

// Reserve time for the other station's 200 ms echo blanking, or its pending protocol reply.
function textGuardMs(type: Signal): number {
  if (type === Signal.RollCall) return 3450; // A fresh crew call can wait up to 3250 ms.
  if (type === Signal.Join || type === Signal.Welcome) return 750;
  if (type === Signal.Text) return 700; // Allow the sender's output tail and microphone turnaround.
  return 380;
}

/**
 * A crew call contains a fresh token. Only its addressed welcome confirms the
 * host to that crew. The host lists the crew after receiving the token back.
 * This also lets the host retry a lost final receipt without duplicating a peer.
 */
export class Table {
  readonly peers = new Map<number, string>();
  hostId: number | null;
  lastPeer: number | null = null;
  check: Check = 'idle';
  sent = 0;
  received = 0;
  messageTiming: TransmissionTiming | null = null;
  controlTiming: TransmissionTiming | null = null;
  private closed = false;
  private sequence = randomId();
  private checkToken = 0;
  private calledHost = 0;
  private controlQueue = Promise.resolve();
  private textQueue = Promise.resolve();
  private pendingControl = 0;
  private playing = false;
  private listenUntil = 0;
  private textGuardUntil = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private offers = new Map<number, { token: number; name: string; timer?: ReturnType<typeof setTimeout> }>();

  constructor(private link: Link, readonly role: Role, readonly id: number, readonly name: string, private changed: Changed) {
    this.hostId = role === 'host' ? id : null;
    link.listen([0]);
    link.onFrame = bytes => {
      const frame = parse(bytes);
      if (frame && frame.from !== id && !this.closed) {
        this.reserveTextWindow(frame.type);
        this.receive(frame);
      }
    };
  }

  close() {
    this.closed = true;
    this.link.onFrame = null;
    clearTimeout(this.retryTimer);
    for (const offer of this.offers.values()) clearTimeout(offer.timer);
    this.offers.clear();
  }

  private nextToken() {
    this.sequence = this.sequence % 65535 + 1;
    return this.sequence;
  }

  private reserveTextWindow(type: Signal) {
    this.textGuardUntil = Math.max(this.textGuardUntil, Date.now() + textGuardMs(type));
  }

  private mark(timing: TransmissionTiming, stage: TransmissionTiming['stage']) {
    if (timing.stage === stage) return;
    const now = performance.now();
    const previous = timing.stage;
    if (previous !== 'playing' && previous !== 'sent' && previous !== 'failed' && previous !== 'cancelled')
      timing.waits[previous] += now - timing.stageSince;
    timing.stage = stage;
    timing.stageSince = now;
    if (stage === 'playing') timing.startedAt = now;
    if (!this.closed && (this.messageTiming === timing || this.controlTiming === timing)) this.changed();
  }

  /** Listen before transmitting. Responses get shorter backoffs than fresh calls. */
  private send(type: Signal, to: number, token: number, body = '', current = () => true, attempt = 1): Promise<boolean> {
    const text = type === Signal.Text;
    const frame = encodeTableFrame({ type, from: this.id, to, token, body });
    const requestedAt = performance.now();
    const timing: TransmissionTiming = {
      signal: type, attempt, stage: 'queued', requestedAt, stageSince: requestedAt, startedAt: null,
      airtimeMs: this.link.airtimeMs(frame.length),
      waits: { queued: 0, turnaround: 0, busy: 0, backoff: 0, audio: 0 },
    };
    if (text) this.messageTiming = timing;
    else {
      this.controlTiming = timing;
      this.pendingControl++;
    }
    this.changed();

    const sendWhenClear = async () => {
      if (this.closed || !current()) return false;
      const response = type === Signal.Welcome || type === Signal.Receipt;
      const backoff = (afterBusy = false) => {
        if (text) return afterBusy ? 650 + Math.random() * 220 : 80 + Math.random() * 200;
        return response ? 380 + Math.random() * 80 : 950 + Math.random() * (2300 * attempt);
      };
      let delay = backoff();
      let clearSince = Date.now();
      const deadline = clearSince + 22_000;
      for (;;) {
        if (this.closed || !current()) return false;
        const now = Date.now();
        const guard = text ? Math.max(this.listenUntil, this.textGuardUntil) : this.listenUntil;
        if (this.playing || (text && this.pendingControl > 0)) {
          if (text) clearSince = now;
          this.mark(timing, 'queued');
        } else if (this.link.isBusy(0)) {
          clearSince = now;
          delay = backoff(true);
          this.mark(timing, 'busy');
        } else if (now < guard) {
          // Phones hearing the same frame share a guard. Stagger their starts after it ends.
          if (text && timing.stage === 'busy') delay = backoff();
          if (text) clearSince = now;
          this.mark(timing, 'turnaround');
        } else if (now - clearSince < delay) {
          this.mark(timing, 'backoff');
        } else {
          break;
        }
        if (now >= deadline) throw new Error('Channel busy. Wait a moment and try again.');
        await sleep(text ? 20 : 70);
      }
      this.playing = true;
      try {
        this.mark(timing, 'audio');
        await this.link.send(frame, 0, durationMs => {
          timing.airtimeMs = durationMs;
          this.mark(timing, 'playing');
        });
      } finally {
        this.playing = false;
      }
      if (this.closed) return false;
      if (!text) this.reserveTextWindow(type);
      // A different crew may already be queued. Keep the half-duplex host in
      // receive mode long enough for this crew's receipt before welcoming it.
      if (type === Signal.Welcome) this.listenUntil = Date.now() + 750 + this.link.airtimeMs(8);
      this.sent++;
      this.mark(timing, 'sent');
      this.changed();
      return true;
    };
    // Local control replies may pass a text still waiting for air. Actual playback is exclusive.
    const job = (text ? this.textQueue : this.controlQueue).then(sendWhenClear).then(sent => {
      if (!sent) this.mark(timing, 'cancelled');
      return sent;
    }).catch((error: unknown) => {
      this.mark(timing, 'failed');
      if (!this.closed) this.changed('error', error instanceof Error ? error.message : 'Transmission failed.');
      return false;
    });
    if (text) this.textQueue = job.then(() => {});
    else this.controlQueue = job.then(() => { this.pendingControl--; });
    return job;
  }

  checkLink(): Promise<boolean> {
    if (this.closed || this.check === 'waiting') return Promise.resolve(false);
    return this.beginCheck(this.nextToken(), this.role === 'crew' ? this.hostId ?? 0 : 0);
  }

  private beginCheck(token: number, target: number): Promise<boolean> {
    clearTimeout(this.retryTimer);
    this.checkToken = token;
    this.calledHost = target;
    this.check = 'waiting';
    this.changed();
    const waiting = () => this.checkToken === token && this.check === 'waiting' && !this.closed;
    const attempt = async (number: number): Promise<boolean> => {
      const host = this.role === 'host';
      const sent = await this.send(host ? Signal.RollCall : Signal.Join, target, token, host ? '' : this.name, waiting, number);
      if (!waiting()) return sent;
      this.retryTimer = setTimeout(() => {
        if (!waiting()) return;
        if (number < (host ? 3 : 5)) void attempt(number + 1);
        else {
          this.check = 'timeout';
          this.changed('system', 'No reply. Check the other phones’ carrier and move them closer.');
        }
      }, (host ? 13_000 : 5500) + Math.random() * 2000);
      return sent;
    };
    return attempt(1);
  }

  async sendText(text: string): Promise<boolean> {
    const body = text.trim();
    if (!body || encoder.encode(body).length > MAX_TEXT_BYTES) {
      this.changed('error', `Use a message of 1–${MAX_TEXT_BYTES} UTF-8 bytes.`);
      return false;
    }
    if (!this.hostId || !this.peers.size) {
      this.changed('error', 'Complete a link check with another phone first.');
      return false;
    }
    const sent = await this.send(Signal.Text, this.hostId, this.nextToken(), body);
    if (sent) this.changed('sent', body);
    return sent;
  }

  private confirmed(id: number, name: string, token: number) {
    const fresh = !this.peers.has(id);
    const rechecked = this.role === 'host' || this.check === 'waiting';
    this.peers.set(id, name);
    this.lastPeer = id;
    if (this.check !== 'waiting' || this.checkToken === token) {
      this.check = 'confirmed';
      clearTimeout(this.retryTimer);
    }
    if (fresh) this.changed('received', `Two-way link with ${name}.`);
    else if (rechecked) this.changed('received', `Link rechecked with ${name}.`);
    else this.changed();
  }

  private receive(f: TableFrame) {
    const { type, from, to, token, body } = f;
    if (type === Signal.Text) {
      if (to !== this.hostId || (this.role === 'host' && !this.peers.has(from))) return;
      this.received++;
      this.changed('received', `${this.peers.get(from) ?? displayId(from)} · ${body}`);
      return;
    }
    if (this.role === 'host') {
      if (type === Signal.Join && (to === 0 || to === this.id)) {
        this.received++;
        this.offer(from, body, token);
      } else if (type === Signal.Receipt && to === this.id) {
        const offer = this.offers.get(from);
        if (!offer || offer.token !== token) return;
        this.received++;
        clearTimeout(offer.timer);
        this.offers.delete(from);
        this.confirmed(from, offer.name, token);
      }
    } else if (type === Signal.RollCall && to === 0 && (!this.hostId || from === this.hostId)) {
      this.received++;
      if (this.checkToken !== token || this.calledHost !== from || this.check === 'timeout') void this.beginCheck(token, from);
    } else if (type === Signal.Welcome && to === this.id && token === this.checkToken &&
        (!this.calledHost || this.calledHost === from) && (!this.hostId || this.hostId === from) &&
        (this.check === 'waiting' || this.check === 'confirmed')) {
      this.received++;
      this.hostId = from;
      this.confirmed(from, body, token);
      void this.send(Signal.Receipt, from, token);
    } else return;
    this.changed();
  }

  private offer(to: number, name: string, token: number) {
    const previous = this.offers.get(to);
    if (previous?.token === token) return;
    clearTimeout(previous?.timer);
    const offer = { token, name, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    this.offers.set(to, offer);
    const pending = () => this.offers.get(to) === offer;
    const welcome = async (attempt: number) => {
      await this.send(Signal.Welcome, to, token, this.name, pending, attempt);
      if (this.closed || !pending()) return;
      offer.timer = setTimeout(() => {
        if (!pending()) return;
        if (attempt < 3) void welcome(attempt + 1);
        else this.offers.delete(to);
      }, 3600 + Math.random() * 1200);
    };
    void welcome(1);
  }
}
