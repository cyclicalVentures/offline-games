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
import { Authority } from './authority';
import type { Clock } from './clock';
import { share } from './patch';
import type { Slot, Store } from './store';

const TICK = 100;
/** Longer gaps are a stalled or sleeping page. Match time does not rush to catch up. */
const STALL = 5;
const RIVALS = ['Solar Forge', 'Deepfield', 'Arc Freight', 'Kestrel Works'];

const newId = () => crypto.randomUUID();

/** Playing alone. The match runs on this phone. */
export class HostSession implements BeltSession {
  readonly mode = 'solo' as const;
  readonly seat = 0;
  readonly poses = new PoseBuffer();
  readonly link: LinkView = { state: 'none', problem: '', fastPoses: false };
  phase: SessionPhase = 'lobby';
  pause: PauseView | null = null;
  view: View | null = null;
  lobby: LobbyView;
  pending: readonly Envelope[] = [];
  private options: MatchOptions = DEFAULT_OPTIONS;
  private authority: Authority | null = null;
  private listeners = new Set<(change: SessionChange) => void>();
  private stop: (() => void) | null = null;
  private last = 0;
  private busy = false;

  constructor(
    readonly match: string,
    private readonly name: string,
    private readonly store: Store,
    private readonly clock: Clock,
  ) {
    this.lobby = this.describe();
    this.poses.reset(1);
  }

  /** Continues a saved match, standing still until the player is ready. */
  static async resume(match: string, name: string, store: Store, clock: Clock) {
    const session = new HostSession(match, name, store, clock);
    session.authority = await Authority.restore(store, match);
    session.phase = session.authority.state.result ? 'over' : 'playing';
    if (session.phase === 'playing') session.pause = { reason: 'restored', waitingFor: [0], resumesIn: null };
    session.refresh();
    session.run();
    return session;
  }

  get savedTick() {
    return this.authority?.savedTick ?? 0;
  }

  private describe(): LobbyView {
    return {
      seats: [{ seat: 0, name: this.name, you: true, host: true, connected: true, ready: true }],
      options: this.options,
      canStart: this.phase === 'lobby',
    };
  }
  private tell(change: SessionChange) {
    for (const listener of [...this.listeners]) listener(change);
  }
  subscribe(listener: (change: SessionChange) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  configure(options: Partial<MatchOptions>) {
    if (this.phase !== 'lobby') return;
    const next = { ...this.options, ...options };
    this.options = { ...next, rivals: Math.max(0, Math.min(MAX_RIVALS, Math.round(next.rivals))) };
    this.lobby = this.describe();
    this.tell('lobby');
  }
  setReady() {}
  async pair() {
    throw Error('Start a two-player match to pair a phone.');
  }

  async start() {
    if (this.phase !== 'lobby') return;
    const { seed, rivals, skill } = this.options;
    const players = [{ name: this.name, human: true }, ...RIVALS.slice(0, rivals).map((name) => ({ name, human: false }))];
    const state = newMatch({ match: this.match, seed: seed ?? crypto.getRandomValues(new Uint32Array(1))[0], skill, players });
    const slot: Slot = {
      match: this.match,
      title: 'Belt Foundry',
      mode: this.mode,
      names: players.map((p) => p.name),
      updated: Date.now(),
      tick: 0,
      phase: 'playing',
      devices: players.map(() => null),
      table: '',
    };
    this.authority = new Authority(
      state,
      players.map(() => ({ last: 0, receipts: [] })),
      slot,
      this.store,
    );
    await this.authority.flush(true);
    this.phase = 'playing';
    this.lobby = this.describe();
    this.refresh();
    this.run();
    this.tell('lobby');
  }

  private run() {
    this.last = this.clock.now();
    this.stop = this.clock.every(TICK, () => void this.beat());
  }
  private async beat() {
    const { authority } = this;
    if (!authority || this.phase !== 'playing') return;
    const now = this.clock.now();
    if (this.pause) {
      this.last = now;
      if (this.pause.reason === 'saveFailed') await this.keep();
      return;
    }
    let due = Math.floor((now - this.last) / TICK);
    if (due > STALL) due = 1;
    this.last = due === 1 ? now : this.last + due * TICK;
    for (; due > 0; due--) authority.tick();
    this.poses.accept(posesFor(authority.state, this.seat, 1), now);
    if (authority.state.tick % 2 === 0 || authority.state.result) await this.keep();
  }

  /** Stores what happened, then shows it. */
  private async keep() {
    const authority = this.authority!;
    if (this.busy) return;
    this.busy = true;
    try {
      await authority.flush();
      if (this.pause?.reason === 'saveFailed') {
        this.pause = null;
        this.tell('pause');
      }
      this.refresh();
      if (authority.state.result && this.phase === 'playing') {
        await authority.flush(true);
        this.phase = 'over';
        this.tell('lobby');
      }
    } catch {
      if (this.pause?.reason !== 'saveFailed') {
        this.pause = { reason: 'saveFailed', waitingFor: [], resumesIn: null };
        this.tell('pause');
      }
    } finally {
      this.busy = false;
    }
  }

  private refresh() {
    const { state } = this.authority!;
    const next = share(this.view, viewFor(state, this.seat));
    if (next === this.view) return;
    this.view = next;
    this.poses.sync(next, this.clock.now());
    this.tell('view');
  }

  async send(command: Command): Promise<Receipt> {
    const { authority } = this;
    if (!authority || this.phase === 'closed') throw Error('No match is running.');
    const id = newId();
    const seq = authority.next(this.seat);
    if (this.pause) return { id, seq, tick: authority.state.tick, ok: false, code: 'paused' };
    const envelope: Envelope = { match: this.match, seat: this.seat, seq, id, hash: payloadHash(command), command };
    this.pending = [...this.pending, envelope];
    const answer = authority.submit(this.seat, envelope);
    void this.keep();
    const receipt = await answer;
    this.pending = this.pending.filter((e) => e !== envelope);
    this.tell('receipt');
    return receipt;
  }

  askPause() {
    if (this.phase !== 'playing' || this.pause) return;
    this.pause = { reason: 'asked', waitingFor: [this.seat], resumesIn: null };
    this.tell('pause');
  }
  resume() {
    if (!this.pause || this.pause.reason === 'saveFailed') return;
    this.pause = null;
    this.last = this.clock.now();
    this.tell('pause');
  }
  async save() {
    if (!this.authority) return;
    await this.authority.flush(true);
    this.tell('saved');
  }
  async close() {
    if (this.phase === 'closed') return;
    this.stop?.();
    this.stop = null;
    const running = this.phase !== 'lobby';
    this.phase = 'closed';
    if (running) await this.authority!.flush(true);
    this.tell('closed');
    this.listeners.clear();
  }
}
