import {
  DEFAULT_OPTIONS,
  MAX_RIVALS,
  PoseBuffer,
  payloadHash,
  type BeltSession,
  type Command,
  type Envelope,
  type LinkView,
  type LobbyView,
  type MatchOptions,
  type PauseView,
  type Receipt,
  type SessionChange,
  type SessionPhase,
  type View,
} from '../shared';
import { newMatch } from '../core/match';
import { posesFor, viewFor } from '../core/seat';
import type { State } from '../core/state';
import { Authority } from './authority';
import type { Device, Line, Partner } from './device';
import { Holds } from './holds';
import { rested, share } from './patch';
import { Remote } from './remote';
import type { Slot } from './store';
import { VERSION, type Table } from './wire';

const TICK = 100;
/** Longer gaps are a stalled or sleeping page. Match time does not rush to catch up. */
const STALL = 5;
/** Ticks between views. */
const SHOW = 2;
const COUNTDOWN = 3000;
const RIVALS = ['Solar Forge', 'Deepfield', 'Arc Freight', 'Kestrel Works'];
const GUEST = 1;
const OPEN_SEAT = 'Open seat';
export const TITLE = 'Belt Foundry';

/** A name both phones can print. */
export const cleanName = (name: string) =>
  name
    .replace(/[\p{Cc}<>]/gu, '')
    .trim()
    .slice(0, 24) || 'Player';

/** Playing alone, or hosting for one other phone. The match runs on this phone. */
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
  private authority: Authority | null = null;
  private listeners = new Set<(change: SessionChange) => void>();
  private stops: (() => void)[] = [];
  private last = 0;
  private shown = '';
  private starting = false;
  private closing = false;
  /** A save on the way out failed once already. */
  private warned = false;

  private remote: Remote | null = null;
  private pairing: AbortController | null = null;
  /** The phone that owns the second seat once a match has started. */
  private owner: string | null = null;
  private guestName = '';
  private ready: [boolean, boolean];
  private problem = '';
  private readonly holds: Holds;

  constructor(
    readonly mode: 'solo' | 'host',
    readonly match: string,
    private readonly name: string,
    private readonly device: Device,
  ) {
    this.name = cleanName(name);
    this.ready = [mode === 'solo', false];
    this.holds = new Holds(mode === 'solo' ? [0] : [0, GUEST], COUNTDOWN);
    this.poses.reset(1);
    this.update();
    this.last = device.clock.now();
    this.stops.push(device.clock.every(TICK, () => this.beat()));
    this.stops.push(device.page.watch(() => this.look()));
    this.look();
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
    const { names, devices } = authority.row;
    if (mode === 'host') {
      session.owner = devices[GUEST] ?? null;
      session.guestName = names[GUEST];
    }
    session.adopt(authority);
    if (session.phase === 'playing') {
      session.holds.ask('restored');
      if (mode === 'host') session.holds.miss(GUEST, 'disconnected');
    }
    session.update();
    return session;
  }

  private adopt(authority: Authority) {
    this.authority = authority;
    authority.committed = () => this.refresh();
    this.phase = authority.state.result ? 'over' : 'playing';
    this.refresh();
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

  /** Works out everything that surrounds the match, and tells whoever needs to know what changed. */
  private update() {
    const { remote, mode, holds } = this;
    if (this.phase === 'closed') return;
    if (remote?.line.lost) {
      this.leave(remote.line.problem);
      return;
    }
    const here = !!remote?.connected;
    // Behind a hidden page nobody can tell whether the other phone is there.
    if (mode === 'host')
      holds.miss(GUEST, here || this.device.page.hidden ? null : remote?.line.away ? 'away' : 'disconnected');
    let changed = false;
    const set = <K extends 'link' | 'lobby' | 'pause'>(key: K, value: this[K]) => {
      if (JSON.stringify(this[key]) === JSON.stringify(value)) return;
      this[key] = value;
      changed = true;
      this.tell(key);
    };
    set('link', {
      state:
        mode === 'solo'
          ? 'none'
          : this.pairing
            ? 'pairing'
            : !remote
              ? this.problem
                ? 'lost'
                : 'unpaired'
              : here
                ? 'connected'
                : remote.line.up && !remote.silent
                  ? 'syncing'
                  : 'reconnecting',
      problem: this.problem,
      fastPoses: here && !!remote?.line.fast,
    });
    const seats = [
      { seat: 0, name: this.name, you: true, host: true, connected: true, ready: this.ready[0] },
    ];
    if (mode === 'host')
      seats.push({
        seat: GUEST,
        name: this.guestName || OPEN_SEAT,
        you: false,
        host: false,
        connected: here,
        ready: here && this.ready[1],
      });
    set('lobby', {
      seats,
      options: this.options,
      canStart: this.phase === 'lobby' && (mode === 'solo' || seats.every((s) => s.connected && s.ready)),
    });
    const running = !this.pause;
    set('pause', this.phase === 'playing' ? holds.check(this.device.clock.now()) : null);
    // Whatever stopped play may also stop this page. Keep the exact moment.
    if (running && this.pause && this.pause.reason !== 'saveFailed') void this.store(true);
    if (changed) remote?.tell(this.table());
    // Someone who just arrived needs a view even while time stands still.
    if (remote?.fresh) this.refresh();
  }

  private table(): Table {
    const { phase, lobby, pause, savedTick } = this;
    return {
      phase,
      lobby: {
        seats: lobby.seats.map((s) => ({ ...s, you: s.seat === GUEST })),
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
    this.holds.miss(this.seat, hidden ? 'away' : null);
    if (hidden) void this.store(true);
    this.update();
  }

  configure(options: Partial<MatchOptions>) {
    if (this.phase !== 'lobby') return;
    const next = { ...this.options, ...options };
    // The lesson is for one player on their own.
    const practice = next.practice && this.mode === 'solo';
    this.options = { ...next, practice, rivals: Math.max(0, Math.min(MAX_RIVALS, Math.round(next.rivals))) };
    this.update();
  }
  setReady(on: boolean) {
    if (this.mode === 'solo' || this.phase !== 'lobby') return;
    this.ready[0] = on;
    this.update();
  }

  async pair() {
    if (this.mode === 'solo') throw Error('Start a two-player match to pair a phone.');
    if (this.pairing) throw Error('Pairing is already open.');
    if (this.remote?.connected) throw Error('The other player is already here.');
    const { signal } = (this.pairing = new AbortController());
    this.update();
    let line: Line;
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
    if (signal.aborted) return void line.close();
    void this.remote?.line.close();
    this.problem = '';
    if (!this.owner) this.guestName = cleanName(line.partner.name);
    this.remote = new Remote(
      line,
      {
        admit: (hello) => this.admit(hello),
        // Hanging up first keeps the reason. The guest's own goodbye would replace it.
        refused: (problem) => this.leave(problem),
        command: (envelope) => this.command(envelope),
        ready: (on) => {
          if (this.phase !== 'lobby') return;
          this.ready[1] = on;
          this.update();
        },
        askPause: () => this.askPause(),
        resume: () => this.agree(GUEST),
        left: () => this.leave(`${this.guestName} left. Pair again when they are back.`),
        changed: () => this.update(),
      },
      this.device.clock,
    );
    this.update();
  }
  /** Only the phone that started the match may come back to it. */
  private check({ id, match }: Partner) {
    if (this.owner && id !== this.owner) throw Error('That seat belongs to another phone.');
    if (match && match !== this.match) throw Error('The other phone has a different match open.');
  }
  private admit({ version, name }: { version: string; name: string }) {
    if (version !== VERSION)
      return 'The phones have different versions of Belt Foundry. Update both to the same one, then pair again.';
    if (!this.owner) {
      this.guestName = cleanName(name);
      if (this.guestName === this.name) this.guestName = `${this.name.slice(0, 22)} 2`;
    }
    return { match: this.match, seat: GUEST, next: this.authority?.next(GUEST) ?? 1, table: this.table() };
  }
  private leave(problem: string) {
    const { remote } = this;
    this.remote = null;
    this.ready[1] = false;
    this.problem = problem;
    if (this.phase === 'lobby') this.guestName = '';
    if (remote) {
      remote.line.receive = remote.line.changed = () => {};
      void remote.line.close();
    }
    this.update();
  }

  /** `prepare` lets a test arrange the board before anyone sees it. */
  async start(prepare?: (state: State) => void) {
    if (this.phase !== 'lobby' || this.starting) return;
    if (!this.lobby.canStart) throw Error('Both players have to be ready first.');
    this.starting = true;
    const { seed, rivals, practice } = this.options;
    const players = [
      { name: this.name, human: true },
      ...(this.mode === 'host' ? [{ name: this.guestName, human: true }] : []),
      ...RIVALS.slice(0, practice ? 0 : rivals).map((name) => ({ name, human: false })),
    ];
    const state = newMatch({
      match: this.match,
      seed: seed ?? crypto.getRandomValues(new Uint32Array(1))[0],
      practice,
      players,
    });
    prepare?.(state);
    this.owner = this.remote?.line.partner.id ?? null;
    const slot: Slot = {
      match: this.match,
      title: TITLE,
      mode: this.mode,
      names: players.map((p) => p.name),
      updated: Date.now(),
      tick: 0,
      phase: 'playing',
      devices: players.map((_, seat) => (seat === GUEST ? this.owner : null)),
    };
    const authority = new Authority(
      state,
      players.map(() => ({ last: 0, receipts: [] })),
      slot,
      this.device.store,
    );
    try {
      await this.hold();
      await authority.flush(true);
    } finally {
      this.starting = false;
    }
    this.last = this.device.clock.now();
    this.adopt(authority);
    this.update();
  }
  /** Keeps a second tab from playing the same save. */
  private async hold() {
    this.stops.push(await this.device.store.hold(this.match));
  }

  private beat() {
    const { authority, remote } = this;
    const now = this.device.clock.now();
    remote?.beat();
    this.update();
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
      this.last = now;
      due = 1;
    } else this.last += due * TICK;
    const show = due >= SHOW || (authority.state.tick + due) % SHOW === 0;
    for (; due > 0; due--) authority.tick();
    const { state } = authority;
    this.poses.accept(posesFor(state, this.seat, 1), now);
    remote?.move(state.tick, (epoch) => posesFor(state, GUEST, epoch));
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
    const { authority, remote } = this;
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
    remote?.show(version, savedTick, () => viewFor(state, GUEST));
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
  private command(envelope: unknown) {
    const answer = this.authority?.submit(GUEST, envelope) ?? null;
    void this.store();
    return answer;
  }

  askPause() {
    if (this.phase !== 'playing') return;
    this.holds.ask('asked');
    this.update();
  }
  resume() {
    this.agree(this.seat);
  }
  private agree(seat: number) {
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
    this.phase = 'closed';
    for (const stop of this.stops) stop();
    this.pairing?.abort();
    await this.remote?.close(`${this.name} closed the match. It is saved on their phone.`);
    this.remote = null;
    this.tell('closed');
    this.listeners.clear();
  }
}
