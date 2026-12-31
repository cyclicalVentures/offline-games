import type { PairOptions, Verified } from '../transport/wifi/identity';
import { canRejoin, keepTogether, meetGame, pairGame } from './room';
import { GameRoute } from './route';
import type { GamePeer } from './session';
import { linkState } from './state';

// Restored seats are identifiers to look for. Only MatchPort supplies a verified peer.
type SavedSeat = Pick<Verified, 'id' | 'client' | 'name'>;

interface Adapter<T> {
  remembered?(phone: Verified): boolean;
  options?(): PairOptions;
  attach(peer: GameRoute): T;
  refresh?(seat: T, recovered: boolean): void;
  remove?(seat: T, problem: string): void;
  changed(): void;
}

/** Explicit game invitations and automatic recovery share the lobby's identity
 * and transport. Games only attach their protocol and confirm their seats. */
export class GameNetwork<T extends { peer: GameRoute; ready?: boolean }> {
  readonly peers = new Set<T>();
  private life = new AbortController();
  private missing = new Map<string, SavedSeat>();
  private pending = false;
  private retry?: () => void;
  problem = '';

  constructor(readonly host: boolean, private adapter: Adapter<T>) {}

  get connected() {
    return [...this.peers].filter((s) => s.peer.up && s.ready !== false).length;
  }
  get full() {
    return [...this.peers].filter((s) => s.peer.up).length >= (this.host ? 3 : 1);
  }
  get state() {
    const seats = [...this.peers].map(({ peer, ready }) => ({ up: peer.up, synced: ready }));
    if (this.missing.size) seats.push({ up: false, synced: false });
    return linkState(this.pending, seats, this.problem);
  }

  restore(seats: SavedSeat[]) {
    if (!this.adapter.options || this.life.signal.aborted) return false;
    for (const seat of seats) {
      if (canRejoin(seat.id)) this.missing.set(seat.id, seat);
    }
    if (!this.missing.size) return false;
    this.watch();
    this.adapter.changed();
    return true;
  }

  async pair() {
    if (this.pending || this.full) return;
    const { signal } = this.life;
    signal.throwIfAborted();
    this.pending = true;
    this.adapter.changed();
    try {
      const peer = await pairGame(this.host, signal, this.adapter.options?.());
      this.admit(peer);
    } finally {
      this.pending = false;
      this.adapter.changed();
    }
  }

  private admit(session: GamePeer) {
    const { identity } = session;
    if (this.life.signal.aborted || session.stopped) {
      session.close();
      throw Error('Pairing was interrupted. Try again.');
    }
    const peer = new GameRoute(session);
    let seat: T;
    try {
      if (this.adapter.options) {
        if (!identity) throw Error('Phone identity missing.');
        this.adapter.options().check(identity);
      }
      seat = this.adapter.attach(peer);
    } catch (error) {
      peer.close();
      throw error;
    }
    for (const old of this.peers) {
      if (!this.host || (identity && old.peer.identity?.id === identity.id)) {
        this.peers.delete(old);
        old.peer.close();
        this.adapter.remove?.(old, '');
      }
    }
    const returning = !!identity && this.missing.delete(identity.id);
    if (!this.host) this.missing.clear();
    this.problem = '';
    this.peers.add(seat);
    let generation = peer.route;
    peer.changed = () => {
      if (!this.peers.has(seat)) return;
      if (peer.lost) {
        const resume = identity && canRejoin(identity.id) && this.adapter.options &&
          (peer.disconnected || this.adapter.remembered?.(identity));
        if (resume) this.missing.set(identity.id, identity);
        this.drop(seat, resume ? '' : peer.problem);
        if (resume) this.watch();
        return;
      }
      const recovered = generation !== peer.route;
      generation = peer.route;
      this.adapter.refresh?.(seat, recovered);
      this.adapter.changed();
    };
    this.adapter.refresh?.(seat, returning && !this.pending);
    this.adapter.changed();
  }

  private watch() {
    if (this.life.signal.aborted) return;
    if (this.retry) return this.retry();
    const { signal } = this.life;
    const { adapter, missing } = this;
    keepTogether(this.host, () => [...this.missing.values()], signal);
    this.retry = meetGame({
      host: this.host, signal,
      include: (id) => this.missing.has(id) && canRejoin(id),
      get options() {
        const options = adapter.options!();
        return {
          ...options,
          check(phone: Verified) {
            if (missing.get(phone.id)?.client !== phone.client)
              throw Error('Reconnect with the same player and phone.');
            options.check(phone);
          },
        };
      },
      got: (peer) => this.admit(peer),
      nearby: (_, problem) => {
        if (problem) {
          this.problem = problem;
          adapter.changed();
        }
      },
    });
  }

  drop(seat: T, problem: string) {
    if (!this.peers.delete(seat)) return;
    seat.peer.close();
    this.problem = problem;
    this.adapter.remove?.(seat, problem);
    this.adapter.changed();
  }

  close(announce = false) {
    this.life.abort();
    this.missing.clear();
    for (const seat of this.peers) {
      seat.peer.close(announce);
      this.adapter.remove?.(seat, '');
    }
    this.peers.clear();
  }
}
