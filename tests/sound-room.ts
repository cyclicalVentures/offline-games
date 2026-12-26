/** A room with several phones in it, for testing pairing by sound without a browser.
 * Every phone has a speaker, a microphone, some delay and no hearing while it speaks.
 * By default a message arrives whole or not at all. With `real` the actual modem
 * sends its waveform through echo, noise and the phone's own loud signal.
 * Time is vitest's fake clock, so minutes of pairing take seconds. */
import { createHash } from 'node:crypto';
import { setMaxListeners } from 'node:events';
import { vi } from 'vitest';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS, frameDurationSec, type WireMode } from '../src/modem/params';
import { RateReceiver } from '../src/modem/rate-receiver';
import type { Air } from '../src/transport/wifi/acoustic';
import { makeCode, newId } from '../src/transport/wifi/signaling.js';
import type { PeerSession } from '../src/transport/wifi/peer';
import type { PairCode } from '../src/transport/wifi/signaling';
import { gauss, multipath, reverb, rng } from './channel';

const rate = 48000,
  block = 1024;
interface Sound {
  from: Speaker;
  start: number;
  end: number;
  frame: Uint8Array;
  mode: WireMode;
  wave?: Float32Array;
}
export interface RoomOptions {
  seed?: number;
  /** Chance that a message is lost on its way to one phone. */
  loss?: number;
  hears?: (from: Speaker, to: Speaker) => boolean;
  /** Send real waveforms through the real receiver. */
  real?: { snrDb: number; walls?: boolean };
  /** Clatter that never stops, on top of the messages. */
  din?: boolean;
}
export class Room {
  readonly speakers: Speaker[] = [];
  readonly said: { who: string; at: number; ms: number; mode: WireMode; frame: Uint8Array }[] = [];
  sounds: Sound[] = [];
  readonly random: () => number;
  constructor(readonly options: RoomOptions = {}) {
    this.random = rng(options.seed ?? 1);
  }
  phone(name: string) {
    const phone = new Speaker(this, name);
    this.speakers.push(phone);
    return phone;
  }
}

/** One phone's speaker and microphone. */
export class Speaker implements Air {
  readonly delay: number;
  onFrame: Air['onFrame'] = null;
  open = false;
  private deaf: [number, number] = [-1e9, -1e9];
  private listener?: RateReceiver;
  private timer?: ReturnType<typeof setInterval>;
  private cutShort?: () => void;
  private openedAt = 0;
  private blocks = 0;
  private readonly noise: () => number;
  constructor(
    readonly room: Room,
    readonly name: string,
  ) {
    this.delay = 15 + room.random() * 45;
    this.noise = rng(Math.floor(room.random() * 1e9));
  }
  start() {
    this.open = true;
    this.deaf = [-1e9, -1e9];
    if (!this.room.options.real) return;
    this.listener = new RateReceiver(rate, DEFAULT_PARAMS);
    this.listener.onFrame = (f) => {
      if (f.ok && f.payload && this.open)
        this.onFrame?.(f.payload, 0, f.mode, {
          carrierHz: 18500,
          snrDb: f.snrDb,
          baud: f.baud,
          bytes: f.payload.length,
          coding: f.coding,
        });
    };
    this.openedAt = Date.now();
    this.blocks = 0;
    // The fake clock only knows whole milliseconds, so count samples instead of ticks.
    this.timer = setInterval(() => {
      while (this.openedAt + ((this.blocks + 1) * block * 1000) / rate <= Date.now()) this.hearBlock();
    }, 10);
  }
  stop() {
    this.open = false;
    this.onFrame = null;
    this.cutShort?.();
    clearInterval(this.timer);
    for (const s of this.room.sounds) if (s.from === this && s.end > Date.now()) s.end = Date.now();
  }
  listen() {}
  airtimeMs(bytes: number, mode?: WireMode) {
    return frameDurationSec(bytes, DEFAULT_PARAMS, mode) * 1000;
  }
  private audible(s: Sound) {
    return s.from !== this && (this.room.options.hears?.(s.from, this) ?? true);
  }
  loud() {
    if (this.listener) return this.listener.active.bandPower > 6 * this.listener.active.noiseFloor;
    if (this.room.options.din) return true;
    const now = Date.now();
    return this.room.sounds.some((s) => this.audible(s) && now > s.start + 60 && now < s.end + 40);
  }
  arriving() {
    if (this.listener) return this.listener.active.receiveState === 'payload';
    const now = Date.now();
    return this.room.sounds.some(
      (s) => this.audible(s) && now > s.start + 400 && now < s.end + 60 && this.deaf[1] < s.start + 150,
    );
  }
  async send(
    frame: Uint8Array,
    _channel: number,
    onStart?: (ms: number) => void,
    mode: WireMode = 'qpsk-600',
  ) {
    if (!this.open) throw Error('radio not started');
    const { room } = this;
    const ms = this.airtimeMs(frame.length, mode);
    const now = Date.now();
    this.deaf = [now, now + ms + 200];
    this.listener?.resetFrame();
    room.said.push({ who: this.name, at: now, ms, mode, frame });
    const sound: Sound = { from: this, start: now + this.delay, end: now + this.delay + ms, frame, mode };
    const { real } = room.options;
    if (real) {
      const carrierHz = 18500 + (room.random() - 0.5) * 3;
      const wave = modulate(frame, rate, { ...DEFAULT_PARAMS, carrierHz }, mode);
      const echoes: [number, number][] = [
        [0.0024, 0.29],
        [0.007, 0.21],
      ];
      sound.wave = real.walls
        ? reverb(wave, rate, 0.25, 0.5, 1 + Math.floor(room.random() * 1000))
        : multipath(wave, rate, echoes);
    }
    room.sounds = room.sounds.filter((s) => s.end > now - 3000);
    room.sounds.push(sound);
    onStart?.(ms);
    await new Promise<void>((resolve) => {
      this.cutShort = resolve;
      setTimeout(resolve, ms);
    });
    if (!this.open) return;
    if (!real) setTimeout(() => this.deliver(sound), this.delay + 45);
  }
  private deliver(sound: Sound) {
    const { room } = this;
    for (const to of room.speakers) {
      if (!to.open || !to.audible(sound)) continue;
      const over = (a: number, b: number) => a < sound.end && b > sound.start + 120;
      const clash = room.sounds.some(
        (s) => s !== sound && s.from !== to && to.audible(s) && over(s.start, s.end),
      );
      if (clash || over(...to.deaf) || room.random() < (room.options.loss ?? 0)) continue;
      to.onFrame?.(sound.frame.slice(), 0, sound.mode, {
        carrierHz: 18500,
        snrDb: room.options.loss ? 9 : 15,
        baud: 600,
        bytes: sound.frame.length,
        coding: 'raw',
      });
    }
  }
  private hearBlock() {
    const first = this.blocks++ * block;
    const from = this.openedAt + (first * 1000) / rate;
    const to = from + (block * 1000) / rate;
    const { snrDb } = this.room.options.real!;
    const x = new Float32Array(block);
    // The level of a message is about 0.1 at the other phone and far higher at its own.
    const level = (0.11 * 0.3) / 10 ** (snrDb / 20);
    for (let i = 0; i < block; i++) x[i] = level * gauss(this.noise);
    for (const s of this.room.sounds) {
      if (!s.wave || (s.from !== this && !this.audible(s))) continue;
      const gain = s.from === this ? 0.9 : 0.11;
      const offset = first - Math.round(((s.start - this.openedAt) * rate) / 1000);
      const cut = Math.round(((s.end - s.start) * rate) / 1000) + 0.3 * rate;
      for (let i = Math.max(0, -offset); i < block && offset + i < Math.min(cut, s.wave.length); i++)
        x[i] += gain * s.wave[offset + i];
    }
    if (from < this.deaf[1] && to > this.deaf[0]) return;
    this.listener!.push(x);
  }
}

const hex = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0'));
const secret = (n: number) =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(n)),
    (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[b & 63],
  ).join('');
/** A description as Chromium writes it on a phone whose page may use the microphone. */
export function browserSdp(
  type: 'offer' | 'answer',
  hosts = [`192.168.1.${20 + Math.floor(Math.random() * 200)}`],
) {
  const address = (host: string, i: number) =>
    `a=candidate:${1331329904 + i} 1 udp ${2122260223 - 65536 * i} ${host} ${40000 + Math.floor(Math.random() * 20000)} typ host generation 0 network-id ${i + 1} network-cost ${host.startsWith('100.') ? 900 : 10}`;
  return [
    'v=0',
    'o=- ' + Math.floor(Math.random() * 1e15) + ' 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...hosts.map(address),
    'a=ice-ufrag:' + secret(4),
    'a=ice-pwd:' + secret(24),
    'a=ice-options:trickle',
    'a=fingerprint:sha-256 ' + hex(32).join(':').toUpperCase(),
    'a=setup:' + (type === 'offer' ? 'actpass' : 'active'),
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');
}
/** Everything in a description that decides who can connect and to what. */
export const facts = (sdp: string) =>
  sdp
    .split(/\r?\n/)
    .flatMap(
      (l) =>
        l.match(/^a=(?:ice-ufrag|ice-pwd|setup|fingerprint).*/)?.[0] ??
        l.match(/udp \d+ (\S+ \d+) typ/)?.[1] ??
        [],
    )
    .sort()
    .join('|');

/** Whether this is a description of that phone: the same secrets, and no address that it does not have. */
function describes(copy: string, original: string) {
  const [a, b] = [copy, original].map((sdp) => facts(sdp).split('|'));
  const secrets = (lines: string[]) => lines.filter((l) => l.startsWith('a=')).join();
  return secrets(a) === secrets(b) && a.some((l) => !l.startsWith('a=')) && a.every((l) => b.includes(l));
}

/** Stands in for the Wi-Fi: two peers link when each holds exactly what the other one made. */
export class Network {
  up = true;
  linkMs = 250;
  readonly peers: FakePeer[] = [];
  constructor(readonly hosts?: string[]) {}
  peer(owner: string, role: 'host' | 'join', offer: PairCode | null) {
    const peer = new FakePeer(this, owner, role, offer);
    this.peers.push(peer);
    return peer as unknown as PeerSession;
  }
}
export class FakePeer {
  id: string;
  stage = 'gathering';
  code = '';
  problem = '';
  stopped = false;
  changed: () => void = () => {};
  other?: FakePeer;
  identity?: unknown;
  pc = { localDescription: undefined as { type: 'offer' | 'answer'; sdp: string } | undefined };
  constructor(
    private net: Network,
    readonly owner: string,
    readonly role: 'host' | 'join',
    readonly offer: PairCode | null,
  ) {
    this.id = offer?.id ?? newId();
  }
  async start() {
    await new Promise((resolve) => setTimeout(resolve, 60));
    if (this.stopped) return;
    const type = this.role === 'host' ? 'offer' : 'answer';
    this.pc.localDescription = { type, sdp: browserSdp(type, this.net.hosts) };
    this.code = makeCode(this.id, this.pc.localDescription);
    this.stage = type;
    this.changed();
  }
  async acceptAnswer(packet: PairCode) {
    if (this.stage !== 'offer' || packet.id !== this.id) return;
    this.stage = 'connecting';
    const other = this.net.peers.find((p) => {
      const own = p.pc.localDescription;
      return own?.type === 'answer' && describes(packet.description.sdp!, own.sdp);
    });
    setTimeout(() => {
      if (!this.net.up || !other || other.stopped || this.stopped) return;
      if (!describes(other.offer!.description.sdp!, this.pc.localDescription!.sdp)) return;
      this.other = other;
      other.other = this;
      for (const p of [this, other]) {
        p.stage = 'linked';
        p.changed();
      }
    }, this.net.linkMs);
  }
  close() {
    if (this.stopped) return;
    this.stopped = true;
    this.stage = 'failed';
    this.changed();
  }
}

/** Every run with the same seed goes exactly the same way. */
export function fakeBrowser(seed = 1) {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockImplementation(rng(seed));
  // The real one works on another thread, which the fake clock would not wait for.
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(
    async (_name, data) => Uint8Array.from(createHash('sha256').update(data as Uint8Array).digest()).buffer,
  );
  const page = Object.assign(new EventTarget(), { hidden: false });
  const window = new EventTarget();
  // Hundreds of phones share this page.
  setMaxListeners(0, page, window);
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', window);
  return page;
}
/** Runs the clock until the work is done. */
export async function pass<T>(work: Promise<T>, limitMs = 900000): Promise<T> {
  let done = false;
  const end = () => (done = true);
  work.then(end, end);
  for (let t = 0; !done && t < limitMs; t += 100) await vi.advanceTimersByTimeAsync(100);
  if (!done) throw Error('Still busy after ' + limitMs / 1000 + ' s');
  return work;
}
