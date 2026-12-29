import {
  DEFAULT_OPTIONS,
  isGameMode,
  isMatchMinutes,
  MAX_HUMANS,
  MAX_RIVALS,
  PoseBuffer,
  RIVAL_NAMES,
  rivalLevels,
  pirateLevelOf,
  payloadHash,
  type BeltSession,
  type Command,
  type Envelope,
  type LinkState,
  type LinkView,
  type LobbySeat,
  type LobbyView,
  type MatchOptions,
  type Neighbour,
  type PauseView,
  type Presence,
  type Receipt,
  type Seat,
  type SessionChange,
  type SessionPhase,
  type View,
} from '../shared';
import { newMatch } from '../core/match';
import { posesFor, viewFor } from '../core/seat';
import type { State } from '../core/state';
import { enabled, failed } from '../debug/store';
import { Authority, readEnvelope } from './authority';
import type { Device, Line, Partner } from './device';
import { Holds } from './holds';
import { rested, share } from './patch';
import { GRACE, Remote } from './remote';
import { newTitle, type Slot } from './store';
import { VERSION, type Table } from './wire';

const TICK = 100;
/** Longer gaps are a stalled or sleeping page. Match time does not rush to catch up. */
const STALL = 5;
/** Ticks between views. */
const SHOW = 2;
const COUNTDOWN = 3000;
const HOST = 0;
const OPEN_SEAT = 'Open seat';

/** A name both phones can print. */
export const cleanName = (name: string) =>
  name
    .replace(/[\p{Cc}<>]/gu, '')
    .trim()
    .slice(0, 24) || 'Player';

/** The place of one other phone. */
interface Chair {
  debugNotice?: boolean;
  /** Moves up while people come and go before the start. Fixed from then on. */
  seat: Seat;
  /** The phone's verified identity. Nobody else can take its place. */
  readonly owner: string;
  name: string;
  ready: boolean;
  remote: Remote | null;
  /** Why it is gone, in words for the player. */
  problem: string;
}

/** Playing alone, or hosting for up to three other phones. The match runs on this phone. */
export class HostSession implements BeltSession {
  readonly seat = 0;
  readonly poses = new PoseBuffer();
  phase: SessionPhase = 'lobby';
  link!: LinkView;
  lobby!: LobbyView;
  pause: PauseView | null = null;
  view: View | null = null;
  pending: readonly Envelope[] = [];
  private options: MatchOptions = DEFAULT_OPTIONS;
  private wantsRecording = enabled() && !failed();
  private authority: Authority | null = null;
  private listeners = new Set<(change: SessionChange) => void>();
  private stops: (() => void)[] = [];
  private last = 0;
  private shown = '';
  private starting = false;
  private closing = false;
  /** A save on the way out failed once already. */
  private warned = false;

  /** Everyone else, in the order they came. */
  private chairs: Chair[] = [];
  private pairing: AbortController | null = null;
  private ready: boolean;
  /** What went wrong with somebody who has no place at the table. */
  private problem = '';
  private nearby: Neighbour[] = [];
  private stopMeeting = () => {};
  private readonly holds: Holds;

  constructor(
    readonly mode: 'solo' | 'host',
    readonly match: string,
    private readonly name: string,
    private readonly device: Device,
  ) {
    this.name = cleanName(name);
    this.ready = mode === 'solo';
    this.holds = new Holds([HOST], COUNTDOWN, GRACE);
    this.poses.reset(1);
    this.update();
    this.last = device.clock.now();
    this.stops.push(device.clock.every(TICK, () => this.beat()));
    this.stops.push(device.page.watch(() => this.look()));
    this.look();
  }
  /** From here on phones with a live link can take their place without anybody pairing again. */
  private meet() {
    if (this.mode === 'solo') return;
    this.stopMeeting = this.device.meet({
      host: true,
      name: this.name,
      match: this.match,
      check: (partner) => this.check(partner),
      got: (line) => this.welcome(line),
      nearby: (phones, problem) => {
        this.nearby = phones;
        if (problem) this.problem = problem;
        this.update();
      },
    });
    // Before the start somebody may simply have changed their mind.
    const missed = () => (this.phase === 'playing' ? this.chairs.map(({ owner, name }) => ({ id: owner, name })) : []);
    const stop = this.device.keep?.(true, missed);
    if (stop) this.stops.push(stop);
  }
  /** A new match with nobody at the table yet. */
  static open(mode: 'solo' | 'host', match: string, name: string, device: Device) {
    const session = new HostSession(mode, match, name, device);
    session.meet();
    return session;
  }

  /** Continues a saved match, standing still until everyone is ready. */
  static async resume(mode: 'solo' | 'host', match: string, name: string, device: Device) {
    const release = await device.store.hold(match);
    let authority: Authority;
    try {
      authority = await Authority.restore(device.store, match);
    } catch (error) {
      release();
      throw error;
    }
    const session = new HostSession(mode, match, name, device);
    session.stops.push(release);
    const { state } = authority;
    const rivals = state.corps.filter((c) => !c.human && !c.raider && !state.practice);
    session.configure({
      mode: state.mode, practice: state.practice, rivals: rivals.length,
      minutes: isMatchMinutes(state.colony?.clock.minutes) ? state.colony.clock.minutes : DEFAULT_OPTIONS.minutes,
      difficulties: rivalLevels(rivals.map((c) => c.difficulty)),
      pirates: state.pirates,
    });
    const { names, devices } = authority.row;
    if (mode === 'host')
      session.chairs = devices.flatMap((owner, seat) =>
        owner && seat !== HOST
          ? [{ seat, owner, name: names[seat], ready: true, remote: null, problem: '' }]
          : [],
      );
    session.holds.humans = [HOST, ...session.chairs.map((c) => c.seat)];
    session.adopt(authority);
    if (session.phase === 'playing') session.holds.ask('restored');
    session.meet();
    session.update();
    return session;
  }

  private adopt(authority: Authority) {
    this.authority = authority;
    // After a storage failure only an explicit switch back on may retry.
    this.recordDebug(enabled() && !failed());
    authority.committed = () => {
      if (this.phase === 'over' && !authority.state.result) this.goOn();
      this.refresh();
    };
    this.phase = authority.state.result ? 'over' : 'playing';
    this.refresh();
  }

  get debugStatus() {
    return this.authority?.trace?.status ?? (this.authority?.traceFailure ? 'failed' : 'off');
  }

  get debugWriter() {
    return this.authority?.trace?.writer;
  }

  recordDebug(on: boolean) {
    this.wantsRecording = on;
    this.authority?.record(on && !this.chairs.some(c => c.debugNotice === false));
    this.authority?.trace?.network(this.link, this.lobby.seats, this.pause);
  }

  get savedTick() {
    return this.authority?.savedTick ?? 0;
  }

  subscribe(listener: (change: SessionChange) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  private tell(change: SessionChange) {
    for (const listener of [...this.listeners]) listener(change);
  }

  /** Places no longer change hands once the match begins. */
  private get fixed() {
    return this.starting || this.phase !== 'lobby';
  }
  private presence({ remote }: Chair): Presence {
    if (!remote) return 'gone';
    if (remote.connected) return 'here';
    return remote.line.away ? 'away' : 'joining';
  }
  private linkState(): LinkState {
    if (this.mode === 'solo') return 'none';
    if (this.pairing) return 'pairing';
    if (!this.chairs.length) return this.problem ? 'lost' : 'unpaired';
    if (this.chairs.every((c) => c.remote?.connected)) return 'connected';
    if (this.chairs.some((c) => !c.remote)) return 'lost';
    return this.chairs.every(({ remote }) => remote!.connected || (remote!.line.up && !remote!.silent))
      ? 'syncing'
      : 'reconnecting';
  }

  /** Works out everything that surrounds the match, and tells whoever needs to know what changed. */
  private update() {
    const { mode, holds } = this;
    if (this.phase === 'closed') return;
    for (const chair of [...this.chairs])
      if (chair.remote?.line.lost) return this.leave(chair, chair.remote.line.problem);
    // Behind a hidden page nobody can tell whether the other phones are there.
    for (const { seat, remote } of this.chairs) {
      // A route flap is recoverable. A goodbye or a backgrounded page is explicit.
      const gone = !remote || remote.silent;
      const waiting = gone || (this.pause && !remote.connected);
      const why = remote?.line.away ? 'away' : waiting ? 'disconnected' : null;
      holds.miss(seat, this.device.page.hidden ? null : why, gone && this.phase === 'playing');
    }
    let changed = false;
    const set = <K extends 'link' | 'lobby' | 'pause'>(key: K, value: this[K]) => {
      if (JSON.stringify(this[key]) === JSON.stringify(value)) return;
      this[key] = value;
      changed = true;
      this.tell(key);
    };
    const here = this.chairs.flatMap((c) => (c.remote?.connected ? [c.remote] : []));
    set('link', {
      state: this.linkState(),
      problem: this.problem || (this.chairs.find((c) => !c.remote)?.problem ?? ''),
      fastPoses: !!here.length && here.every((r) => r.line.fast),
      nearby: this.nearby,
    });
    const seats: LobbySeat[] = [
      {
        seat: HOST,
        name: this.name,
        you: true,
        host: true,
        connected: true,
        ready: this.ready,
        presence: 'here',
      },
      ...this.chairs.map((c) => ({
        seat: c.seat,
        name: c.name,
        you: false,
        host: false,
        connected: !!c.remote?.connected,
        ready: !!c.remote?.connected && c.ready,
        presence: this.presence(c),
      })),
    ];
    if (mode === 'host' && !this.chairs.length)
      seats.push({
        seat: 1,
        name: OPEN_SEAT,
        you: false,
        host: false,
        connected: false,
        ready: false,
        presence: 'gone',
      });
    set('lobby', {
      ...((this.phase === 'lobby' ? this.wantsRecording && !this.chairs.some(c => c.debugNotice === false)
        : this.debugStatus === 'recording') && { recording: true }),
      seats,
      options: this.options,
      canStart: this.phase === 'lobby' && (mode === 'solo' || seats.every((s) => s.connected && s.ready)),
    });
    const running = !this.pause;
    const syncing = running ? [] : this.chairs
      .filter((c) => !c.remote?.caughtUp(this.authority!.version))
      .map((c) => c.seat);
    set('pause', this.phase === 'playing' ? holds.check(this.device.clock.now(), syncing) : null);
    // Whatever stopped play may also stop this page. Keep the exact moment.
    if (running && this.pause && this.pause.reason !== 'saveFailed') {
      void this.store(true);
      this.refresh();
    }
    if (changed) this.authority?.trace?.network(this.link, seats, this.pause);
    if (changed) for (const { remote, seat } of this.chairs) remote?.tell(this.table(seat));
    // Someone who just arrived needs a view even while time stands still.
    if (syncing.length || this.chairs.some((c) => c.remote?.fresh)) this.refresh();
  }

  private table(seat: Seat): Table {
    const { phase, lobby, pause, savedTick } = this;
    return {
      phase,
      lobby: {
        ...(lobby.recording && { recording: true }),
        seats: lobby.seats.map((s) => ({ ...s, you: s.seat === seat })),
        // The seed tells where every rock is and when the next one comes.
        options: { ...lobby.options, seed: null },
        canStart: false,
      },
      pause,
      saved: savedTick,
    };
  }

  private look() {
    const { hidden } = this.device.page;
    this.holds.miss(HOST, hidden ? 'away' : null);
    if (hidden) void this.store(true);
    this.update();
  }

  configure(options: Partial<MatchOptions>) {
    if (this.fixed) return;
    const next = { ...this.options, ...options };
    const mode = isGameMode(next.mode) ? next.mode : 'warp';
    // Neither lesson is available in a shared room.
    const practice = next.practice && this.mode === 'solo';
    const minutes = isMatchMinutes(next.minutes) ? next.minutes : DEFAULT_OPTIONS.minutes;
    const rivals = Number.isFinite(next.rivals) ? Math.max(0, Math.min(MAX_RIVALS, Math.round(next.rivals))) : this.options.rivals;
    const difficulties = rivalLevels(next.difficulties);
    this.options = { seed: next.seed, mode, minutes, practice, rivals,
      ...(!practice && next.pirates !== undefined && { pirates: pirateLevelOf(next.pirates) }),
      ...(difficulties.some((d) => d !== 'standard') && { difficulties }) };
    this.update();
  }
  setReady(on: boolean) {
    if (this.mode === 'solo' || this.phase !== 'lobby') return;
    this.ready = on;
    this.update();
  }

  async pair() {
    if (this.mode === 'solo') throw Error('Host a match to add a phone.');
    if (this.pairing) throw Error('Pairing is already open.');
    if (this.fixed ? this.chairs.every((c) => c.remote?.connected) : this.chairs.length >= MAX_HUMANS - 1)
      throw Error('Everyone is already here.');
    const { signal } = (this.pairing = new AbortController());
    this.problem = '';
    this.update();
    let line: Line | null;
    try {
      line = await this.device.pair({
        host: true,
        name: this.name,
        match: this.match,
        check: (partner) => this.check(partner),
        signal,
      });
    } finally {
      this.pairing = null;
      this.update();
    }
    if (signal.aborted) return void line?.close();
    if (line) this.welcome(line);
  }
  /** Before the start anybody may come. After that only the phones that started the match. */
  private check({ id, match }: Partner) {
    const chair = this.chairs.find((c) => c.owner === id);
    if (match && match !== this.match) throw Error('The other phone has a different match open.');
    if (chair?.remote?.connected) throw Error('That phone is already at the table.');
    if (chair) return;
    if (this.fixed) throw Error('That match belongs to other phones.');
    if (this.chairs.length >= MAX_HUMANS - 1) throw Error('The table is full.');
  }
  /** A phone proved who it is and opened this match. */
  private welcome(line: Line) {
    const { partner } = line;
    try {
      if (this.phase === 'closed') throw Error('The match was closed.');
      this.check(partner);
    } catch {
      return void line.close();
    }
    let chair = this.chairs.find((c) => c.owner === partner.id);
    // What is left of an earlier connection of the same phone.
    if (chair?.remote) this.hangUp(chair);
    this.problem = '';
    if (!chair) {
      const seat = this.chairs.length + 1;
      chair = { seat, owner: partner.id, name: '', ready: false, remote: null, problem: '' };
      this.chairs.push(chair);
      chair.name = this.nameFor(chair, partner.name);
    }
    const mine = chair;
    mine.problem = '';
    mine.remote = new Remote(
      line,
      {
        admit: (hello) => this.admit(mine, hello),
        // Hanging up first keeps the reason. The guest's own goodbye would replace it.
        refused: (problem) => this.leave(mine, problem),
        command: (envelope) => this.command(mine, envelope),
        ready: (on) => {
          if (this.phase !== 'lobby') return;
          mine.ready = on;
          this.update();
        },
        askPause: () => this.hold('asked'),
        resume: () => this.agree(mine.seat),
        left: () => this.leave(mine, `${mine.name} left. They can come back to their place.`),
        changed: () => this.update(),
      },
      this.device.clock,
    );
    this.update();
  }
  /** Two people may have the same name. Here they need different ones. */
  private nameFor(chair: Chair, wanted: string) {
    const name = cleanName(wanted);
    const taken = [this.name, ...this.chairs.filter((c) => c !== chair).map((c) => c.name)];
    for (let n = 1; ; n++) {
      const option = n > 1 ? `${name.slice(0, 22)} ${n}` : name;
      if (!taken.includes(option)) return option;
    }
  }
  private admit(chair: Chair, { version, name, debugNotice }: { version: string; name: string; debugNotice?: true }) {
    if (version !== VERSION)
      return 'The phones have different versions of Belt Foundry. Update both to the same one, then join again.';
    chair.debugNotice = debugNotice === true;
    // Older guests can still play. A host cannot record a guest that lacks
    // the participant disclosure, including on a restored connection.
    if (!chair.debugNotice) this.authority?.record(false);
    if (!this.fixed) chair.name = this.nameFor(chair, name);
    const { seat } = chair;
    return { match: this.match, seat, next: this.authority?.next(seat) ?? 1, table: this.table(seat) };
  }
  private hangUp(chair: Chair) {
    const { remote } = chair;
    chair.remote = null;
    if (!remote) return;
    remote.line.receive = remote.line.changed = () => {};
    void remote.line.close();
  }
  /** A phone is gone. Its place stays free for it, unless the match has not started. */
  private leave(chair: Chair, problem: string) {
    this.hangUp(chair);
    chair.problem = problem;
    if (!this.fixed) {
      this.problem = problem;
      this.chairs = this.chairs.filter((c) => c !== chair);
      this.chairs.forEach((c, i) => (c.seat = i + 1));
    }
    this.update();
  }

  /** `prepare` lets a test arrange the board before anyone sees it. */
  async start(prepare?: (state: State) => void) {
    if (this.phase !== 'lobby' || this.starting) return;
    if (!this.lobby.canStart) throw Error('Everyone has to be ready first.');
    this.starting = true;
    const { seed, rivals, practice, mode, minutes } = this.options;
    const players = [
      { name: this.name, human: true },
      ...this.chairs.map(({ name }) => ({ name, human: true })),
      ...RIVAL_NAMES.slice(0, practice ? 0 : rivals).map((name, i) => ({ name, human: false, difficulty: this.options.difficulties?.[i] })),
    ];
    const state = newMatch({
      match: this.match,
      seed: seed ?? crypto.getRandomValues(new Uint32Array(1))[0],
      practice,
      mode,
      minutes,
      pirates: pirateLevelOf(this.options.pirates),
      players,
    });
    prepare?.(state);
    const title = practice ? (mode === 'colony' ? 'Colony practice' : 'Practice') : await newTitle(this.device.store).catch(() => 'Match');
    const slot: Slot = {
      match: this.match,
      title,
      mode: this.mode,
      names: players.map((p) => p.name),
      updated: Date.now(),
      tick: state.tick,
      phase: 'playing',
      devices: players.map((_, seat) => this.chairs.find((c) => c.seat === seat)?.owner ?? null),
    };
    const authority = new Authority(
      state,
      players.map(() => ({ last: 0, receipts: [] })),
      slot,
      this.device.store,
    );
    try {
      this.stops.push(await this.device.store.hold(this.match));
      await authority.flush(true);
    } catch (error) {
      this.starting = false;
      for (const chair of this.chairs) if (!chair.remote) this.leave(chair, chair.problem);
      throw error;
    }
    this.starting = false;
    this.holds.humans = [HOST, ...this.chairs.map((c) => c.seat)];
    this.last = this.device.clock.now();
    this.adopt(authority);
    this.update();
  }
  private beat() {
    const { authority } = this;
    const now = this.device.clock.now();
    for (const { remote, seat } of this.chairs) {
      remote?.beat();
      if (remote?.connected) authority?.trace?.peer(seat,remote.line,now);
    }
    this.update();
    // More time was asked for, and this phone could not store that yet.
    if (this.phase === 'over' && authority?.unsaved && authority.failure) void this.store();
    if (!authority || this.phase !== 'playing' || this.closing) return;
    if (this.pause) {
      this.last = now;
      if (authority.failure) void this.store();
      return;
    }
    let due = Math.floor((now - this.last) / TICK);
    if (due <= 0) return;
    // Keep the unused fraction of a tick across normal browser timer jitter.
    if (due > STALL) {
      authority.trace?.error('stalled');
      this.last = now;
      due = 1;
    } else this.last += due * TICK;
    const show = due >= SHOW || (authority.state.tick + due) % SHOW === 0;
    for (; due > 0; due--) authority.tick();
    const { state } = authority;
    this.poses.accept(posesFor(state, HOST, 1), now);
    for (const { remote, seat } of this.chairs)
      remote?.move(state.tick, (epoch) => posesFor(state, seat, epoch));
    if (state.result) void this.finish();
    else if (show) {
      this.refresh();
      void this.store();
    }
  }
  private async finish() {
    this.phase = 'over';
    this.refresh();
    await this.store(true);
    // Otherwise a guest goes on waiting for this phone after it has left.
    for (const { remote, seat } of this.chairs) remote?.tell(this.table(seat));
    this.tell('lobby');
  }

  /** A match that was over got more time. Whoever still looks at the result has a moment to get ready, and nobody misses anything. */
  private goOn() {
    this.phase = 'playing';
    const now = this.device.clock.now();
    this.last = now;
    if (this.chairs.length) {
      const here = this.chairs.every((c) => c.remote?.connected);
      this.holds.ask(here ? 'host' : 'restored');
      this.holds.check(now);
      this.holds.agree(HOST);
    }
    this.update();
    for (const { remote, seat } of this.chairs) remote?.tell(this.table(seat));
    this.tell('lobby');
  }

  /** Stores what happened. While that fails, time stands still. */
  private async store(exact = false) {
    if (!this.authority) return;
    try {
      await this.authority.flush(exact);
      this.holds.fail(false);
    } catch {
      this.holds.fail(true);
    }
    this.update();
  }

  /** Shows the match as it is, once every order in it is safely stored. */
  private refresh() {
    const { authority } = this;
    if (!authority || authority.unsaved) return;
    const { state, version, savedTick } = authority;
    if (version !== this.shown) {
      this.shown = version;
      const next = share(this.view, rested(this.view, viewFor(state, this.seat)));
      if (next !== this.view) {
        this.view = next;
        this.poses.sync(next, this.device.clock.now());
        this.tell('view');
      }
    }
    for (const { remote, seat } of this.chairs)
      remote?.show(version, savedTick, () => viewFor(state, seat));
  }

  async send(command: Command): Promise<Receipt> {
    const { authority } = this;
    if (!authority || this.phase === 'closed') throw Error('No match is running.');
    const id = crypto.randomUUID();
    const seq = authority.next(this.seat);
    if (this.pause) return { id, seq, tick: authority.state.tick, ok: false, code: 'paused' };
    const envelope: Envelope = {
      match: this.match,
      seat: this.seat,
      seq,
      id,
      hash: payloadHash(command),
      command,
    };
    this.pending = [...this.pending, envelope];
    const answer = authority.submit(this.seat, envelope);
    void this.store();
    const receipt = await answer;
    this.pending = this.pending.filter((e) => e !== envelope);
    this.tell('receipt');
    return receipt;
  }
  private command({ seat }: Chair, envelope: unknown) {
    // A delayed packet must not change a stopped match. A retry can still retrieve
    // a previously committed receipt. The guest retains unanswered orders until play resumes.
    if (this.pause && this.authority) {
      const order = readEnvelope(envelope);
      if (order && order.seq >= this.authority.next(seat)) return null;
    }
    const answer = this.authority?.submit(seat, envelope) ?? null;
    void this.store();
    return answer;
  }

  askPause() {
    this.hold(this.mode === 'host' ? 'host' : 'asked');
  }
  private hold(reason: 'host' | 'asked') {
    if (this.phase !== 'playing') return;
    this.holds.ask(reason);
    this.update();
  }
  resume() {
    this.agree(HOST);
  }
  private agree(seat: Seat) {
    this.holds.agree(seat);
    this.update();
  }

  async save() {
    if (!this.authority) return;
    await this.authority.flush(true);
    this.tell('saved');
  }
  async close() {
    if (this.phase === 'closed' || this.closing) return;
    this.closing = true;
    try {
      await this.authority?.flush(true);
    } catch (error) {
      // Asking a second time leaves anyway.
      if (!this.warned) {
        this.warned = true;
        this.closing = false;
        throw error;
      }
    }
    this.authority?.record(false);
    this.phase = 'closed';
    for (const stop of this.stops) stop();
    this.stopMeeting();
    this.pairing?.abort();
    await Promise.all(
      this.chairs.map(({ remote }) =>
        remote?.close(`${this.name} closed the match. It is saved on their phone.`),
      ),
    );
    this.chairs = [];
    this.tell('closed');
    this.listeners.clear();
  }
}
