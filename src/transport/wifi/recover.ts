import { NeedsTap } from '../../audio/audio-io';
import { microphone } from '../../net/radio';
import {
  Answers,
  Turns,
  answerMs,
  hereMessage,
  modeFor,
  openMicrophone,
  readAnswer,
  sleep,
  whoIsHere,
  type Ear,
  type Heard,
} from './acoustic';
import { Kind, kindOf, seal, shrink } from './acoustic-message';
import { loadRadioSettings } from '../../settings';
import { recordWifi } from './diagnostics';
import { authenticate, deviceKey, trusted, type PairOptions } from './identity';
import { PeerSession } from './peer';
import type { PairCode } from './signaling';

// Finds phones again whose Wi-Fi link is gone, without anyone tapping. The host
// calls each lost phone by sound, one after the other. A lost phone says that it
// is here and answers only its own host. The microphone is open only while this
// runs. A page in the background is asleep: it can neither listen nor call, so
// this ends when the page is hidden and the lobby starts it again on return.

export interface RecoveryStep {
  phase: 'listening' | 'sending' | 'joining' | 'waiting' | 'tap' | 'failed';
  /** The known phone it is dealing with right now, if it knows. */
  phone: string | null;
  /** 0..1 within this attempt. */
  progress: number;
  attempt: number;
  attempts: number;
  /** Words for the player when phase is 'failed'. */
  problem: string;
}
export interface RecoveryRequest {
  /** The phone the others had joined. It stays that way, whoever comes back first. */
  host: boolean;
  /** Ids of the phones to find. May change while this runs. */
  missing: () => readonly string[];
  options: PairOptions;
  /** This phone said itself that it went to another app. It cannot hear anything, so only listen until it is back. */
  away?: (id: string) => boolean;
  signal: AbortSignal;
  step: (step: RecoveryStep) => void;
  /** Linked over Wi-Fi and proven to be that phone. */
  found: (peer: PeerSession) => void;
}
type State = 'off' | 'tap' | 'blocked' | 'busy' | 'ready';

const yes = 'offline-games.sound.find';
let permission: PermissionState | undefined,
  /** The browser said no, or has no microphone to give. */
  refused = false,
  needsTap = false,
  handOver: ((opened: Opened) => void) | undefined;
const listeners = new Set<() => void>();
const tell = () => {
  for (const changed of [...listeners]) changed();
};
interface Opened {
  turn: AbortController;
  ear: Promise<Ear>;
}
function open(listen = openMicrophone): Opened {
  const turn = new AbortController();
  const ear = listen(turn.signal, () => turn.abort(Error('The microphone was interrupted.')), true);
  return { turn, ear };
}
let asked: PermissionStatus | undefined;
async function lookUp() {
  if (typeof navigator === 'undefined' || !navigator.permissions) return;
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    if (status.state !== permission) refused = false;
    permission = status.state;
    if (asked) asked.onchange = null;
    asked = status;
    status.onchange = () => void lookUp().then(tell);
  } catch {
    // This browser does not say. Trust the last time the microphone opened on this page.
  }
}
const muted = () => !loadRadioSettings().audio.volume;
async function learn(error: unknown) {
  // Turned off by the player. That says nothing about the microphone.
  if (muted()) return;
  if (error instanceof NeedsTap) needsTap = true;
  else {
    permission = undefined;
    await lookUp();
    // A question that was only waved away may be asked again after a tap.
    refused = permission !== 'prompt';
  }
}
function remembered() {
  try {
    return localStorage.getItem(yes) === '1';
  } catch {
    return false;
  }
}

/** Whether this phone may use sound to find phones it already knows. Needs one explicit yes from the player. */
export const soundRecovery = {
  /** off: never allowed · tap: allowed, but the browser wants a tap first · blocked: microphone refused · busy: another feature uses the microphone · ready */
  get state(): State {
    if (!remembered()) return 'off';
    if (refused || permission === 'denied') return 'blocked';
    if (microphone.busy) return 'busy';
    return permission === 'granted' && !needsTap ? 'ready' : 'tap';
  },
  /** Call inside a tap. Asks for the microphone and remembers the yes. */
  async allow(): Promise<void> {
    const opened = microphone.busy ? undefined : open();
    try {
      localStorage.setItem(yes, '1');
    } catch {
      /* Then it only counts for now. */
    }
    if (!opened) return tell();
    try {
      const ear = await opened.ear;
      permission = 'granted';
      refused = needsTap = false;
      if (handOver) handOver(opened);
      else await ear.close();
    } catch (error) {
      await learn(error);
    }
    tell();
  },
  forbid() {
    try {
      localStorage.removeItem(yes);
    } catch {
      /* Nothing was kept. */
    }
    tell();
  },
  subscribe(changed: () => void) {
    listeners.add(changed);
    const stop = microphone.subscribe(changed);
    return () => {
      listeners.delete(changed);
      stop();
    };
  },
};
/** The pairing screen opened the microphone after a tap that also meant yes. */
export function soundWasAllowed() {
  try {
    localStorage.setItem(yes, '1');
  } catch {
    /* Then it only counts for now. */
  }
  permission = 'granted';
  refused = needsTap = false;
  tell();
}
if (typeof localStorage !== 'undefined' && remembered()) void lookUp().then(tell);

/** What this needs from the phone. Tests put their own room of phones here. */
export interface World {
  listen: typeof openMicrophone;
  me(): Promise<string>;
  /** The player turned the app's sound off, so nobody would hear it. */
  muted?(): boolean;
  trusted(id: string): boolean;
  peer(role: 'host' | 'join', offer: PairCode | null): PeerSession;
  prove: typeof authenticate;
  permission: { state: State; look(): Promise<void>; learn(error: unknown): Promise<void> } & Pick<
    typeof soundRecovery,
    'subscribe'
  >;
  /** The search under way on this phone. There is never more than one. */
  running?: { stop: () => void; ended: Promise<void> };
}
const browser: World = {
  listen: openMicrophone,
  me: async () => (await deviceKey()).id,
  muted,
  trusted,
  peer: (role, offer) => new PeerSession(role, offer, () => {}, recordWifi),
  prove: authenticate,
  permission: {
    get state() {
      return soundRecovery.state;
    },
    look: lookUp,
    learn,
    subscribe: soundRecovery.subscribe,
  },
};

const linkMs = 10000;
/** Seconds to rest after each attempt. Whoever is missing may have the game closed for minutes.
 * The first ones let the second sign of a guest fall into the pause after the host's first call. */
const hostRests = [1.2, 3, 5, 8, 12, 18, 25, 35, 45, 60],
  guestRests = [1.2, 3, 4, 5, 7, 10, 14, 18, 22, 26, 30, 30, 30, 30];
/** How long to listen in silence for phones that are in another app. */
const quietMs = 10 * 60 * 1000;
const between = (low: number, high: number) => low + Math.random() * (high - low);
const words = {
  none: 'No answer by sound. Put the phones next to each other, turn the volume up and try again, or pair with the code.',
  link: 'The phones hear each other but get no Wi-Fi link. Put both on the same Wi-Fi or hotspot and try again.',
  network: 'This phone has no Wi-Fi. Join the same Wi-Fi or hotspot as the others and try again.',
  blocked: 'The microphone is blocked for this game. Allow it in the browser settings, or pair with the code.',
  muted: 'Sound is turned off on this phone. Tap Use a code: there you can turn it up again.',
  microphone: 'The microphone could not be opened. Try again, or pair with the code.',
};

/** Runs until nobody is missing, the signal aborts, the page is hidden or the tries are used up. Resolves then. */
export async function recoverBySound(request: RecoveryRequest, world = browser): Promise<void> {
  const before = world.running;
  const life = new AbortController();
  const stop = () => life.abort();
  const run = async () => {
    before?.stop();
    await before?.ended.catch(() => {});
    // The player may have tapped something since the last time.
    needsTap = false;
    const hidden = () => {
      if (document.hidden) stop();
    };
    request.signal.addEventListener('abort', stop, { once: true });
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    const search = new Search(request, world, life);
    // The Wi-Fi link may come back by itself while this listens.
    const watch = setInterval(() => {
      if (!search.unfinished) stop();
    }, 200);
    try {
      if (request.signal.aborted || document.hidden) stop();
      await search.run();
    } catch (error) {
      if (!life.signal.aborted) throw error;
    } finally {
      clearInterval(watch);
      stop();
      search.close();
      request.signal.removeEventListener('abort', stop);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    }
  };
  const mine = { stop, ended: run() };
  world.running = mine;
  try {
    await mine.ended;
  } finally {
    if (world.running === mine) world.running = undefined;
  }
}

class Search {
  private attempt = 1;
  private readonly rests: number[];
  /** Phones whose side of the exchange is complete and whose link is opening. */
  private readonly joining = new Map<string, { peer: PeerSession; since: number }>();
  private readonly linked = new Map<string, PeerSession>();
  private readonly calls = new Map<string, { peer: PeerSession; message: Uint8Array; made: number }>();
  /** Phones that just said they are here, and how clearly. */
  private readonly near = new Map<string, number | undefined>();
  private answeredOnce = false;
  private noNetwork = false;
  private lastStep = '';
  private turns!: Turns;
  private me = '';
  constructor(
    private readonly request: RecoveryRequest,
    private readonly world: World,
    private readonly life: AbortController,
  ) {
    this.rests = request.host ? hostRests : guestRests;
  }
  /** Missing, known and not already linked by this search. */
  private get wanted() {
    return this.request
      .missing()
      .filter((id) => this.world.trusted(id) && (this.linked.get(id)?.stopped ?? true));
  }
  private get free() {
    return this.wanted.filter((id) => !this.joining.has(id));
  }
  get unfinished() {
    return this.wanted.length > 0;
  }
  private step(phase: RecoveryStep['phase'], phone: string | null, progress: number, problem = '') {
    const attempt = Math.max(1, this.attempt);
    const step = { phase, phone, progress, attempt, attempts: this.rests.length, problem };
    const text = JSON.stringify(step);
    if (text === this.lastStep || this.life.signal.aborted) return;
    this.lastStep = text;
    this.request.step(step);
  }
  close() {
    for (const { peer } of [...this.joining.values(), ...this.calls.values()]) peer.close();
    this.joining.clear();
    this.calls.clear();
  }

  async run() {
    const { signal } = this.life;
    const { permission } = this.world;
    let lost = 0,
      began = false;
    while (!signal.aborted && this.unfinished) {
      await permission.look();
      if (signal.aborted) return;
      const { state } = permission;
      if (state !== 'off' && this.world.muted?.()) return this.step('failed', null, 0, words.muted);
      // Taken back while this was running.
      if (state === 'off' && began) return;
      if (state === 'blocked') return this.step('failed', null, 0, words.blocked);
      let opened: Opened | undefined;
      if (state !== 'ready') {
        this.step(state === 'busy' ? 'waiting' : 'tap', null, 0);
        opened = await this.change(state);
        if (!opened) continue;
      }
      opened ??= open(this.world.listen);
      const { turn } = opened;
      const stop = () => turn.abort();
      if (signal.aborted) stop();
      signal.addEventListener('abort', stop, { once: true });
      // Give the microphone back at once when a game or the player wants it.
      const leave = permission.subscribe(() => {
        if (permission.state !== 'ready') stop();
      });
      let ear: Ear | undefined;
      try {
        this.step(this.request.host ? 'sending' : 'listening', this.free[0] ?? null, 0);
        ear = await opened.ear;
        began = true;
        this.me ||= await this.world.me();
        this.turns = new Turns(ear.link, turn.signal);
        if (this.request.host) await this.callAll();
        else await this.answerHost();
        return;
      } catch (error) {
        if (signal.aborted) return;
        if (turn.signal.aborted) {
          if (permission.state === 'ready' && ++lost > 4)
            return this.step('failed', null, 0, words.microphone);
          await sleep(1000, signal);
        } else if (ear) throw error;
        else {
          await permission.learn(error);
          if (permission.state === 'ready') return this.step('failed', null, 0, words.microphone);
        }
      } finally {
        leave();
        signal.removeEventListener('abort', stop);
        await ear?.close();
      }
    }
  }
  /** Waits until the player taps, or until the microphone is free again. */
  private change(from: State) {
    const { permission } = this.world;
    const { signal } = this.life;
    return new Promise<Opened | undefined>((resolve) => {
      const done = (opened?: Opened) => {
        handOver = undefined;
        leave();
        signal.removeEventListener('abort', ended);
        resolve(opened);
      };
      const ended = () => done();
      const leave = permission.subscribe(() => {
        if (permission.state !== from) done();
      });
      signal.addEventListener('abort', ended);
      handOver = done;
    });
  }
  private fail() {
    this.step('failed', null, 0, this.noNetwork ? words.network : this.answeredOnce ? words.link : words.none);
  }

  /** From here on the two phones talk over Wi-Fi: open the link, then prove who is there. */
  private async join(peer: PeerSession, id: string) {
    const { signal } = this.life;
    const { options, missing, found } = this.request;
    this.answeredOnce = true;
    const entry = { peer, since: Date.now() };
    this.joining.set(id, entry);
    try {
      await linkOf(peer, entry, signal);
      const still = () => missing().includes(id) && this.world.trusted(id);
      if (!still()) throw Error('It came back by itself.');
      peer.identity = await this.world.prove(
        peer,
        this.request.host,
        { ...options, sound: (phone) => phone.id === id && still() && (options.sound?.(phone) ?? true) },
        signal,
        true,
      );
      if (signal.aborted || peer.stopped || !still()) throw Error('Too late.');
      this.linked.set(id, peer);
      recordWifi('Found a phone again by sound');
      found(peer);
      if (!this.unfinished) this.life.abort();
    } catch {
      peer.close();
    } finally {
      if (this.joining.get(id) === entry) this.joining.delete(id);
    }
  }

  private async callAll() {
    const { near } = this;
    let rung = 0,
      quietFrom = 0;
    // Called often enough without an answer. They still get a call when they say they are here.
    const spent = new Set<string>();
    const asleep = (id: string) => !near.has(id) && !!this.request.away?.(id);
    const callable = () =>
      rung > 60 ? [] : this.free.filter((id) => near.has(id) || (!spent.has(id) && !asleep(id)));
    while (this.unfinished) {
      const queue = callable();
      const called = new Set<string>();
      const total = Math.max(1, queue.length);
      for (let n = 0; ; n++) {
        const now = callable();
        const id = now.find((id) => near.has(id)) ?? queue.find((id) => !called.has(id) && now.includes(id));
        if (!id) break;
        rung++;
        called.add(id);
        quietFrom = 0;
        await this.ring(id, near.has(id), Math.min(n, total - 1) / total, 1 / total);
      }
      // Once one phone has answered the others are most likely in the room too.
      const rest = this.joining.size ? 300 : 1000 * between(0.8, 1.2) * this.rests[this.attempt - 1];
      const until = called.size ? Date.now() + rest : Infinity;
      let woken = false;
      while (!woken && (this.joining.size || Date.now() < until)) {
        if (!this.unfinished) return;
        const joining = [...this.joining.keys()][0];
        const others = callable().length;
        if (joining) this.step('joining', joining, 0.85);
        else if (others) this.step('waiting', null, 1);
        else {
          this.step('listening', this.free.find(asleep) ?? null, 0);
          quietFrom ||= Date.now();
          if (Date.now() - quietFrom > quietMs) return this.fail();
        }
        await this.turns.hearFor(Math.min(300, Math.max(50, until - Date.now())), (heard) => this.notice(heard));
        // One said that it is here, came back from its other app, or lost its new link again.
        woken = callable().some((id) => near.has(id) || !called.has(id));
      }
      if (woken || ++this.attempt <= this.rests.length) continue;
      this.attempt = 1;
      for (const id of this.free) if (!asleep(id)) spent.add(id);
      if (!this.free.some(asleep)) {
        this.attempt = this.rests.length;
        return this.fail();
      }
    }
  }
  /** Remembers a lost phone that says it is here. */
  private async notice(heard: Heard) {
    const id = await whoIsHere(heard.data, this.me, this.wanted);
    if (!id) return;
    const joining = this.joining.get(id);
    if (joining) {
      // It gave up on that link, so start over. A fresh link gets a moment first.
      if (Date.now() - joining.since < 5000) return;
      this.joining.delete(id);
      joining.peer.close();
    }
    this.near.set(id, heard.snrDb);
    return id;
  }
  private async callFor(id: string) {
    const old = this.calls.get(id);
    // The same call again lets the other phone repeat an answer that got lost.
    if (old && !old.peer.stopped && old.peer.stage === 'offer' && Date.now() - old.made < 30000) return old;
    old?.peer.close();
    this.calls.delete(id);
    const peer = this.world.peer('host', null);
    await peer.start();
    this.noNetwork = peer.stopped;
    const short = peer.stopped ? undefined : shrink(peer.pc.localDescription!);
    if (!short) {
      peer.close();
      return;
    }
    const message = await seal(Kind.call, short, { host: this.me, guest: id });
    const call = { peer, message, made: Date.now() };
    this.calls.set(id, call);
    return call;
  }
  private async ring(id: string, present: boolean, from: number, share: number) {
    for (let n = 0; n < (present ? 3 : 1); n++) {
      const snrDb = this.near.get(id);
      this.near.delete(id);
      const call = await this.callFor(id);
      if (!call) return;
      this.step('sending', id, from + 0.15 * share);
      // What was said before this call is no answer to it.
      if (!(await this.turns.quiet(present ? 0 : 120))) await this.turns.catchUp((heard) => this.notice(heard));
      present ||= this.near.delete(id);
      if (!this.free.includes(id)) return;
      // A phone that has not said anything may be far away: every third time slower and further.
      const mode = present ? modeFor(snrDb, n) : modeFor(undefined, this.attempt % 3 ? 0 : 1);
      await this.turns.say(call.message, this.turns.first(mode, [id], this.attempt - 1 + n));
      this.step('listening', id, from + 0.45 * share);
      const answer = await this.turns.hearFor(answerMs, async (heard) => {
        const read = await readAnswer(heard.data, call.message, this.me, [id]);
        if (read) return read.description;
        if ((await this.notice(heard)) === id) return 'again' as const;
      });
      if (answer === 'again') {
        // It listens, but was talking itself just now.
        present = true;
        continue;
      }
      if (!answer) continue;
      if (!this.free.includes(id)) return;
      this.calls.delete(id);
      this.step('joining', id, from + 0.75 * share);
      void call.peer.acceptAnswer({ id: call.peer.id, description: answer });
      void this.join(call.peer, id);
      return;
    }
  }

  private async answerHost() {
    const answers = new Answers(
      this.turns,
      this.me,
      async (offer, host) => {
        this.joining.get(host)?.peer.close();
        const peer = this.world.peer('join', offer);
        await peer.start();
        this.noNetwork = peer.stopped;
        if (peer.stopped) return;
        void this.join(peer, host);
        return peer.pc.localDescription!;
      },
      (host) => this.step('sending', host, 0.6),
      (host) => {
        const entry = this.joining.get(host);
        // The host has not heard the answer yet, so the time for the link starts over.
        if (entry) entry.since = Date.now();
        return !!entry && !entry.peer.stopped;
      },
    );
    let next = 0,
      quietFrom = 0,
      mine = '';
    // Both phones notice a lost link at about the same time. Leave the first word to the host.
    let patience = () => between(1000, 1600);
    for (this.attempt = 0; this.unfinished; ) {
      const hosts = this.wanted;
      const awake = hosts.filter((id) => !this.request.away?.(id));
      if (!awake.length && !this.joining.size) {
        quietFrom ||= Date.now();
        if (Date.now() - quietFrom > quietMs) return this.fail();
      } else if (quietFrom) {
        quietFrom = 0;
        if (awake.length) next = 0;
      }
      if (awake.length && Date.now() >= next) {
        if (this.attempt >= this.rests.length) return this.fail();
        // Several phones may be looking for the same host. Do not all speak at once.
        if (await this.turns.quiet(patience())) {
          patience = () => between(150, 700);
          const rest = this.rests[this.attempt++];
          mine = awake[(this.attempt - 1) % awake.length];
          this.step('sending', mine, 0.15);
          const mode = modeFor(undefined, this.attempt % 3 ? 0 : 1);
          await this.turns.say(await hereMessage(this.me, mine), this.turns.first(mode, [mine], this.attempt - 1));
          next = Date.now() + 1000 * rest * between(0.75, 1.25);
          if (await this.turns.clashed()) {
            // Most likely that was the host's call. Say it again when the host listens for its answer.
            next = 0;
            this.attempt--;
          }
        }
      }
      const joining = [...this.joining.keys()][0];
      if (joining) this.step('joining', joining, 0.85);
      else this.step('listening', awake.includes(mine) ? mine : hosts[0], awake.length ? 0.3 : 0);
      const heard = await this.turns.hear(awake.length ? Math.min(300, Math.max(0, next - Date.now())) : 300);
      if (!heard) continue;
      if (await answers.answered(heard, hosts)) next = Date.now() + 3500;
      // The host is most likely calling one after the other. Stay silent while that goes on.
      else if (kindOf(heard.data)) next = Math.max(next, Date.now() + between(3000, 4000));
    }
  }
}

function linkOf(peer: PeerSession, begun: { since: number }, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const done = (error?: Error) => {
      clearInterval(timer);
      signal.removeEventListener('abort', check);
      peer.changed = () => {};
      if (error) reject(error);
      else resolve();
    };
    const check = () => {
      if (signal.aborted) done(Error('Stopped.'));
      else if (peer.stage === 'linked') done();
      else if (peer.stopped) done(Error(peer.problem));
      else if (Date.now() - begun.since > linkMs) done(Error('No link.'));
    };
    const timer = setInterval(check, 500);
    signal.addEventListener('abort', check);
    peer.changed = check;
    check();
  });
}
