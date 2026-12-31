import { AcousticLink } from '../../net/acoustic-link';
import type { Link } from '../../net/link';
import { Radio } from '../../net/radio';
import { preferOfdm } from '../../settings';
import { phones } from './identity';
import { DEFAULT_PARAMS, type WireMode } from '../../modem/params';
import {
  Kind,
  answer,
  bodyOf,
  fragments,
  grow,
  hasMark,
  kindOf,
  offer,
  oldHeader,
  parseFragment,
  receipt,
  same,
  seal,
  sealedFor,
  shrink,
} from './acoustic-message';
import { newId, readCode, toBase32, type PairCode } from './signaling';
export { fragments, parseFragment } from './acoustic-message';

// Pairing by sound. The host calls with one short message, the guest answers
// with one, and the Wi-Fi link that opens is the receipt for both. Whoever
// hears nothing back says its message again. See docs/sound-pairing.md.

/** Leaves the other phone time to listen again after its own message. */
const turnMs = 150;
/** How long a called phone may take to start its answer. */
export const answerMs = 1500;
/** Older phones wait half a second before every message. */
const olderMs = 1900;
const longestMs = 6000;
// Measured with tests/sound-room.ts: from here up the quickest mode lost nothing,
// and below the lower one the slower mode still got through.
const clear = 13,
  faint = 7;

/** Quick when the last message came in clearly, slower when it was faint or this one was missed before. */
export function modeFor(snrDb: number | undefined, missed = 0): WireMode {
  if (missed > 1 || (snrDb ?? faint) < faint) return 'qpsk';
  return !missed && (snrDb ?? 0) >= clear ? '8psk-600' : 'qpsk-600';
}

/** What pairing needs from the microphone and the speaker. */
export type Air = Pick<Link, 'send' | 'listen' | 'onFrame'> & {
  /** This peer advertised the receiver in a verified greeting. */
  preferOfdm?(id: string): boolean;
  /** A message is coming in. */
  arriving(channel: number): boolean;
  /** Somebody or something is making sound. */
  loud(channel: number): boolean;
};
export interface Ear {
  link: Air;
  close(): Promise<void>;
}
export type Listen = (signal: AbortSignal, interrupted: () => void, givesWay?: boolean) => Promise<Ear>;
/** Every phone pairs on this channel, whatever Audio check or an old version saved for playing by sound. */
const common = DEFAULT_PARAMS.carrierHz;
/**
 * One way to talk over the common channel, and over the one saved on this phone when that is another.
 * Versions up to 0.13 pair on their saved channel, so a phone that was heard there gets its answer there.
 */
export function pairingAir(link: Pick<AcousticLink, 'send' | 'listen' | 'onFrame' | 'arriving' | 'loud'>, channels: number, useOfdm?: (id: string) => boolean): Air {
  const all = Array.from({ length: channels }, (_, i) => i);
  let heardOn = 0,
    heardAt = -Infinity,
    sent = 0;
  const air: Air = {
    onFrame: null,
    preferOfdm: (id) => !!useOfdm?.(id) && (heardOn === 0 || Date.now() - heardAt >= 30000),
    listen: (wanted) => link.listen(wanted.length ? all : []),
    arriving: () => all.some((c) => link.arriving(c)),
    loud: () => all.some((c) => link.loud(c)),
    send(data, _channel, onStart, mode) {
      const known = Date.now() - heardAt < 30000;
      // Nobody heard yet: take turns, starting with the common one.
      const channel = mode === 'ofdm' ? 0 : known ? heardOn : sent++ % channels;
      return link.send(data, channel, onStart, mode);
    },
  };
  link.onFrame = (data, channel, mode, reading) => {
    heardOn = channel;
    heardAt = Date.now();
    air.onFrame?.(data, 0, mode, reading);
  };
  return air;
}
/** Sound that is turned down this far does not reach another phone. */
export const faintVolume = 0.2;
/** Opens the microphone until the signal aborts. It asks the browser at once, so a tap counts for it. */
export const openMicrophone: Listen = async (signal, interrupted, givesWay = false) => {
  const radio = new Radio();
  radio.givesWay = givesWay;
  if (!radio.settings.audio.volume)
    throw Error('Sound is turned all the way down on this phone.');
  let link: AcousticLink | undefined;
  const close = async () => {
    signal.removeEventListener('abort', close);
    radio.onInterrupted = null;
    link?.close();
    await radio.stop();
  };
  signal.addEventListener('abort', close);
  try {
    radio.onInterrupted = interrupted;
    await radio.start();
    signal.throwIfAborted();
  } catch (error) {
    await close();
    throw signal.aborted ? signal.reason : error;
  }
  const own = radio.settings.modem.carrierHz;
  link = new AcousticLink(radio, own === common ? [common] : [common, own]);
  const capable = new Set(phones().filter(p => p.ofdm === 1 && !p.revoked).map(p => p.id));
  const useOfdm = (id: string) => capable.has(id) && radio.supportsOfdm && preferOfdm();
  return { link: pairingAir(link, link.supportsChannel(1) ? 2 : 1, useOfdm), close };
};

export interface Heard {
  data: Uint8Array;
  snrDb?: number;
}
/** One phone's side of the talk: it hears, waits its turn and speaks. */
export class Turns {
  private readonly inbox: Heard[] = [];
  private wake?: () => void;
  private lastEnd = 0;
  private clash = false;
  constructor(
    private readonly link: Air,
    private readonly signal: AbortSignal,
  ) {
    link.onFrame = (data, _channel, _mode, reading) => {
      if (this.inbox.length >= 8) return;
      this.inbox.push({ data, snrDb: reading?.snrDb });
      this.lastEnd = Date.now();
      this.wake?.();
    };
    link.listen([0]);
    signal.addEventListener('abort', () => this.wake?.(), { once: true });
  }
  private async pause(ms: number) {
    this.signal.throwIfAborted();
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    this.wake = undefined;
    this.signal.throwIfAborted();
  }
  /** The next message, or nothing after this long. A message that has begun may finish. */
  async hear(ms: number): Promise<Heard | undefined> {
    const until = Date.now() + ms;
    for (;;) {
      this.signal.throwIfAborted();
      const got = this.inbox.shift();
      if (got) return got;
      const left = until - Date.now();
      if (left <= 0 && (!this.link.arriving(0) || left < -longestMs)) return;
      await this.pause(left > 0 ? left : 40);
    }
  }
  /** Listens until something useful arrives or the time is up. */
  async hearFor<T>(ms: number, useful: (heard: Heard) => T | undefined | Promise<T | undefined>) {
    const until = Date.now() + ms;
    for (;;) {
      const heard = await this.hear(Math.max(0, until - Date.now()));
      if (!heard) return;
      const result = await useful(heard);
      if (result !== undefined) return result;
    }
  }
  /** Deals with what has come in already, without waiting for more. */
  async catchUp(read: (heard: Heard) => unknown) {
    for (let heard = this.inbox.shift(); heard; heard = this.inbox.shift()) await read(heard);
  }
  /** Waits for this much silence. False when a message came in instead. */
  async quiet(ms: number) {
    const limit = Date.now() + ms + 2500;
    let since = Date.now();
    while (Date.now() - since < ms) {
      if (this.inbox.length) return false;
      // Other noise may go on for ever, but a message always ends.
      if (this.link.arriving(0) || (this.link.loud(0) && Date.now() < limit)) since = Date.now();
      await this.pause(30);
    }
    return !this.inbox.length;
  }
  /** Right after a short message: whether someone else was speaking at the same time and still is.
   * Only once in a row, because plain noise looks the same. */
  async clashed() {
    // The microphone is off for a fifth of a second after our own sound.
    await this.pause(320);
    this.clash = !this.clash && !this.inbox.length && this.link.loud(0) && !this.link.arriving(0);
    return this.clash;
  }
  // Only the first attempt may use the experiment. A stale capability, a
  // mixed room or a bad channel must still get the original PSK retries.
  first(mode: WireMode, peers: readonly string[], missed: number): WireMode {
    return !missed && peers.some(id => this.link.preferOfdm?.(id)) ? 'ofdm' : mode;
  }
  async say(message: Uint8Array, mode: WireMode) {
    // OFDM has no constant-tone lead-in to absorb the 200 ms echo blank.
    const guard = mode === 'ofdm' ? 260 : turnMs;
    for (let left = this.lastEnd + guard - Date.now(); left > 0; left = this.lastEnd + guard - Date.now())
      await sleep(left, this.signal);
    this.signal.throwIfAborted();
    await this.link.send(message, 0, undefined, mode);
    this.lastEnd = Date.now();
    this.signal.throwIfAborted();
  }
}
export async function sleep(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
  signal.throwIfAborted();
}
const between = (low: number, high: number) => low + Math.random() * (high - low);

/** A short sign that this phone is listening. Its host then calls at once. */
export async function hereMessage(guest: string, host?: string) {
  return seal(Kind.here, crypto.getRandomValues(new Uint8Array(3)), { host, guest });
}
export async function whoIsHere(message: Uint8Array, host: string, guests: readonly string[]) {
  if (kindOf(message) !== Kind.here) return;
  const pairs = guests.flatMap((guest) => [{ host, guest }, { guest }]);
  return (await sealedFor(message, pairs))?.guest;
}

/** The guest's half of a short exchange. It answers a repeated call with the same reply, only slower. */
export class Answers {
  private last?: { call: Uint8Array; message: Uint8Array; missed: number };
  constructor(
    private readonly turns: Turns,
    private readonly me: string,
    /** Prepares this phone's side of the connection. Nothing means this form does not fit. */
    private readonly prepare: (offer: PairCode, host: string) => Promise<RTCSessionDescriptionInit | undefined>,
    private readonly sending: (host: string) => void = () => {},
    /** Whether the side that was prepared for the last call still waits for its link. */
    private readonly waiting: (host: string) => boolean = () => true,
  ) {}
  /** The host that called this phone, when it is one of these. Anyone else gets no sound back. */
  async answered(heard: Heard, hosts: readonly string[]): Promise<string | undefined> {
    const kind = kindOf(heard.data);
    if (kind !== Kind.call && kind !== Kind.open) return;
    const guest = this.me;
    const pairs = hosts.map((host) => (kind === Kind.call ? { host, guest } : { host, guest: undefined }));
    const host = (await sealedFor(heard.data, pairs))?.host;
    if (!host) return;
    const call = heard.data;
    if (this.last && same(this.last.call, call) && this.waiting(host)) {
      this.last.missed++;
      // Two phones may have answered an open call together. Do not do so again.
      if (kind === Kind.open && !(await this.turns.quiet(between(50, 1100)))) return host;
    } else {
      this.last = undefined;
      const body = grow(bodyOf(call), 'offer');
      const reply = body && (await this.prepare({ id: newId(), description: body }, host));
      const short = reply && shrink(reply);
      if (!short) return;
      this.last = { call, message: await seal(Kind.answer, short, { host, guest, call }), missed: 0 };
    }
    this.sending(host);
    const { missed, message } = this.last;
    await this.turns.say(message, this.turns.first(modeFor(heard.snrDb, missed), [host], missed));
    return host;
  }
}
/** Reads the answer to one particular call. */
export async function readAnswer(message: Uint8Array, call: Uint8Array, host: string, guests: readonly string[]) {
  if (kindOf(message) !== Kind.answer) return;
  const from = await sealedFor(
    message,
    guests.map((guest) => ({ host, guest, call })),
  );
  const description = from && grow(bodyOf(message), 'answer');
  return description && { from: from.guest, description };
}

export interface Prepared {
  id: string;
  code: string;
  description: RTCSessionDescriptionInit;
}
/** What the pairing screen lends to the talk. Everything runs until it aborts. */
export interface Talk {
  turns: Turns;
  /** This phone, and the phones it already knows. */
  me: string;
  known: readonly string[];
  /** One of them may be on a version that only knows the older form. */
  older: boolean;
  /** One of them surely knows the short form. */
  newer: boolean;
  show(text: string, progress: number): void;
}
const nearby = 'Keep the phones close together, with the volume up.';
const unknown = 'A phone nearby has not met this one yet. Those two need the code the first time.';

/** Host with the pairing screen open: calls until a phone answers, in the short form and in the older one. */
export async function callBySound(
  { turns, me, known, older, show }: Talk,
  mine: Prepared,
  accept: (answer: PairCode, from?: string) => void,
) {
  const short = shrink(mine.description);
  const call = short && (await seal(Kind.open, short, { host: me }));
  let parts: Uint8Array[] = [];
  try {
    parts = fragments(mine.code, mine.id, offer);
  } catch (error) {
    if (!call) throw error;
  }
  type Reply = 'again' | 'received' | 'accepted';
  let hint = nearby,
    // A phone that said it is here knows the short form. The long one would only be in its way.
    newer = 0,
    snrDb: number | undefined;
  const reply = async (heard: Heard): Promise<Reply | undefined> => {
    const { data } = heard;
    const found = call && (await readAnswer(data, call, me, known));
    if (found) {
      show('Found it. Connecting…', 0.8);
      accept({ id: mine.id, description: found.description }, found.from);
      return 'accepted';
    }
    if (kindOf(data) === Kind.here) {
      if (await whoIsHere(data, me, known)) {
        snrDb = heard.snrDb;
        newer = Date.now() + 25000;
        return 'again';
      }
      hint = unknown;
    }
    const part = parseFragment(data);
    if (part?.id === mine.id && part.index === 0 && part.kind === (offer | receipt)) return 'received';
  };
  const tell = async (message: Uint8Array, mode: WireMode, ms: number) => {
    show('Calling the other phone… ' + hint, 0.2);
    // What was said before this call is no answer to it.
    let early: Reply | undefined;
    if (!(await turns.quiet(120))) await turns.catchUp(async (heard) => (early = (await reply(heard)) ?? early));
    if (early === 'accepted') return early;
    await turns.say(message, mode);
    show('Listening for the other phone… ' + hint, 0.4);
    return turns.hearFor(ms, reply);
  };
  for (let round = 0; ; round++) {
    if (call) {
      // Both may have spoken at once in the beginning. The guest then tries again a little later.
      const mode = turns.first(round % 3 === 2 ? 'qpsk' : 'qpsk-600', known, round);
      let result = await tell(call, mode, answerMs + (round ? 0 : 900));
      // A phone that just said it is here gets its call straight away.
      for (let n = 0; result === 'again' && n < 3; n++)
        result = await tell(call, modeFor(snrDb, n), answerMs);
      if (result === 'accepted') return;
    }
    if (!parts.length || Date.now() < newer || !(older || round % 4 === 3)) continue;
    const result = await tell(parts[0], 'qpsk-600', olderMs);
    if (result === 'accepted') return;
    if (result === 'received' && (await tellOlderGuest(turns, parts, mine.id, show, accept))) return;
  }
}

/** An older guest has the first part. Send the rest, then collect its reply. */
async function tellOlderGuest(
  turns: Turns,
  parts: Uint8Array[],
  id: string,
  show: Talk['show'],
  accept: (answer: PairCode) => void,
) {
  const got: number[][] = [];
  const reading = (heard: Heard, sent: number) => {
    const m = parseFragment(heard.data);
    if (m?.id !== id) return;
    if (m.kind === (offer | receipt) && m.index === sent) return heard;
    // Its first part of the reply also says that it has all of ours.
    if (m.kind === answer && sent === parts.length - 1) return heard;
  };
  let heard: Heard | undefined;
  for (let i = 1; i < parts.length; i++) {
    for (let tries = 0; !heard; tries++) {
      if (tries === 4) return false;
      show(`Sending part ${i + 1} of ${parts.length}…`, 0.3 + (0.3 * i) / parts.length);
      await turns.say(parts[i], 'qpsk-600');
      heard = await turns.hearFor(olderMs, (h) => reading(h, i));
    }
    if (i < parts.length - 1) heard = undefined;
  }
  if (heard && parseFragment(heard.data)!.kind !== answer) heard = undefined;
  for (;;) {
    heard ??= await turns.hearFor(9000, (h) => reading(h, parts.length - 1));
    if (!heard) return false;
    const m = parseFragment(heard.data)!;
    const data = heard.data;
    heard = undefined;
    if (m.kind !== answer) continue;
    got[m.index] = [...data.subarray(oldHeader)];
    show(`Received part ${m.index + 1} of ${m.total}…`, 0.6 + (0.3 * (m.index + 1)) / m.total);
    const complete = Array.from({ length: m.total }, (_, i) => got[i]).every(Boolean);
    if (complete) accept(readCode('DL1-' + toBase32(Uint8Array.from(got.flat())), 'answer', id));
    await turns.say(receiptFor(data), 'qpsk-600');
    if (complete) return true;
  }
}
function receiptFor(part: Uint8Array) {
  const ack = part.slice(0, oldHeader);
  ack[2] |= receipt;
  return ack;
}

/** Guest with the pairing screen open: says that it is here, then answers whichever form it is called in. */
export async function answerBySound(
  { turns, me, known, newer, show }: Talk,
  prepare: (offer: PairCode, from?: string) => Promise<Prepared>,
) {
  const answers = new Answers(
    turns,
    me,
    async (offered, host) => {
      show('Found it. Answering…', 0.5);
      return (await prepare(offered, host)).description;
    },
    () => show('Found it. Answering…', 0.6),
  );
  let hint = nearby,
    stranger = 0,
    // An older host does not know this sign, and it could drown that phone's first message.
    greet = newer;
  const listening = () => show('Listening for the host… ' + hint, 0.15);
  const here = await hereMessage(me);
  let next = 0,
    pause = 1200,
    old: { id: string; got: number[][] } | undefined;
  listening();
  for (;;) {
    if (greet && Date.now() >= next) {
      if (await turns.quiet(between(250, 700))) {
        await turns.say(here, turns.first(pause > 9000 ? 'qpsk' : 'qpsk-600', known, pause - 1200));
        next = (await turns.clashed()) ? 0 : Date.now() + pause;
        // An older host does not know this sign and may start to speak at any moment.
        pause = Math.min(20000, pause * 2);
      }
    }
    const heard = await turns.hear(greet ? Math.max(0, next - Date.now()) : 1000);
    if (!heard) continue;
    if (await answers.answered(heard, known)) {
      show('Answered. Connecting…', 0.8);
      next = Date.now() + 3500;
      continue;
    }
    const kind = kindOf(heard.data);
    if (kind) {
      // Someone else's turn. Leave room for the answer.
      next = Math.max(next, Date.now() + between(2200, 3200));
      if (kind === Kind.open) {
        hint = unknown;
        stranger = Date.now() + 12000;
        listening();
      }
      continue;
    }
    const part = parseFragment(heard.data);
    // A phone that has not met this one repeats its call in the older form.
    if (part?.kind !== offer || Date.now() < stranger) continue;
    if (await hasMark(part.id, known)) {
      // The caller knows the short form too and only has not heard us yet.
      greet = true;
      next = 0;
      continue;
    }
    next = Date.now() + 9000;
    if (old?.id !== part.id) old = { id: part.id, got: [] };
    old.got[part.index] = [...heard.data.subarray(oldHeader)];
    show(`Received part ${part.index + 1} of ${part.total}…`, 0.2 + (0.3 * (part.index + 1)) / part.total);
    if (!Array.from({ length: part.total }, (_, i) => old!.got[i]).every(Boolean)) {
      await turns.say(receiptFor(heard.data), 'qpsk-600');
      continue;
    }
    const packet = readCode('DL1-' + toBase32(Uint8Array.from(old.got.flat())), 'offer', part.id);
    old = undefined;
    await tellOlderHost(turns, await prepare(packet), part.id, show);
    next = Date.now() + 9000;
    listening();
  }
}
/** The first part of the reply doubles as the receipt for the older host's last part.
 * Always in the mode that phone counts with: a slower one would run into its own repeats. */
async function tellOlderHost(turns: Turns, mine: Prepared, id: string, show: Talk['show']) {
  const parts = fragments(mine.code, id, answer);
  for (const [i, part] of parts.entries()) {
    let received = false;
    for (let tries = 0; !received; tries++) {
      if (tries === 5) return;
      show(`Sending part ${i + 1} of ${parts.length}…`, 0.55 + (0.35 * i) / parts.length);
      await turns.say(part, 'qpsk-600');
      // Without our first part it asks again by itself after a while. Let it.
      received = !!(await turns.hearFor(i ? olderMs : 6000, ({ data }) => {
        const m = parseFragment(data);
        if (m?.id !== id) return;
        if (m.kind === (answer | receipt) && m.index === i) return 1;
        if (m.kind === offer && i === 0) return 0;
      }));
    }
  }
  show('Connecting…', 0.9);
}
