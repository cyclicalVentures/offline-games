import type { PairOptions } from '../transport/wifi/identity';
import type { PeerSession } from '../transport/wifi/peer';
import type { RecoveryRequest, RecoveryStep } from '../transport/wifi/recover';

/** Brings back phones whose Wi-Fi link broke, by sound and without anybody pairing again. */
export interface Known {
  id: string;
  name: string;
}
/** A phone in the lobby as far as this needs to know. */
export interface Link extends Known {
  /** The other phone joined this one. */
  host: boolean;
  /** Messages get through. */
  ready: boolean;
  /** Nothing gets through although it should. A phone in another app counts once its link is dead for good. */
  silent: boolean;
}
export interface World {
  links(): Link[];
  /** One of the player's remembered phones, and it did not end the connection on purpose. */
  welcome(id: string): boolean;
  /** It said that it went to another app, and nothing was heard from it since. */
  away(id: string): boolean;
  /** Which side of the lobby this phone had with that one the last time. */
  role(id: string): boolean | undefined;
  /** This page is hidden, or the pairing screen is open. */
  idle(): boolean;
  sound(): 'off' | 'tap' | 'blocked' | 'busy' | 'ready';
  find(request: RecoveryRequest): Promise<void>;
  options(): PairOptions;
  adopt(peer: PeerSession, host: boolean): void;
}
/** Somebody who needs certain phones at the table, such as a running match. */
interface Want {
  /** Which side this phone takes when nobody remembers it. */
  host: boolean;
  phones(): readonly Known[];
}
export interface Mending {
  phones: readonly (Known & { away: boolean })[];
  /** They come back to this phone. Otherwise this phone goes back to theirs. */
  host: boolean;
  /** The player never allowed sound for this. Nothing was opened. */
  ask: boolean;
  step: RecoveryStep | null;
  /** All of them are back since a moment ago. */
  done: boolean;
}

/** A link that wakes up again needs less. Anything longer will not come back by itself. */
export const GRACE = 3500;
/** How long to look for a phone that no match needs. Its player may simply have gone home. */
export const PATIENCE = 45000;
/** How long the good news stays. */
const CHEER = 1000;

export class Mender {
  private readonly wants = new Set<Want>();
  /** Links that broke without a goodbye, while nobody in particular needs them. */
  private readonly broken = new Map<string, Known & { since: number }>();
  private readonly quiet = new Map<string, number>();
  /** Phones the player does not want to look for now. */
  private readonly skipped = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private run: { life: AbortController; host: boolean } | null = null;
  private step: RecoveryStep | null = null;
  private cheer: { phones: Known[]; host: boolean; until: number } | null = null;
  private last = '';
  constructor(
    private readonly world: World,
    private readonly changed: () => void,
  ) {}

  /** Looks for these phones for as long as the signal lives, whenever one of them is not there. */
  want(want: Want, signal: AbortSignal) {
    this.wants.add(want);
    signal.addEventListener('abort', () => {
      this.wants.delete(want);
      this.look();
    });
    this.look();
  }
  /** This link is gone, and nobody ended it on purpose. */
  broke(phone: Known) {
    this.broken.set(phone.id, { id: phone.id, name: phone.name, since: Date.now() });
    this.look();
  }
  /** Somebody ended it on purpose. */
  forget(id: string) {
    this.broken.delete(id);
    this.look();
  }
  /** The page is visible again, or the player wants another try. */
  retry() {
    this.skipped.clear();
    for (const phone of this.broken.values()) phone.since = Date.now();
    this.stop();
    this.look();
  }
  /** Leaves it for now. The next return to this page asks again. */
  skip() {
    for (const { id } of this.missing()) this.skipped.add(id);
    this.broken.clear();
    this.stop();
    this.look();
  }
  private stop() {
    this.run?.life.abort();
    this.run = this.step = null;
  }

  /** Every phone that should be here and is not, once it is clear that its link does not wake up by itself. */
  private missing(): (Known & { host: boolean })[] {
    const now = Date.now();
    const links = new Map(this.world.links().map((l) => [l.id, l]));
    const list = new Map<string, Known & { host: boolean }>();
    const add = (phone: Known, host: boolean) => {
      const link = links.get(phone.id);
      if (link?.ready) return void this.broken.delete(phone.id);
      if (this.skipped.has(phone.id) || !this.world.welcome(phone.id)) return;
      if (link && !(link.silent && now - (this.quiet.get(phone.id) ?? now) >= GRACE)) return;
      list.set(phone.id, { ...phone, host: link?.host ?? this.world.role(phone.id) ?? host });
    };
    for (const want of this.wants) for (const phone of want.phones()) add(phone, want.host);
    for (const { id, name, since } of this.broken.values()) {
      if (list.has(id)) continue;
      // Without a match there is no reason to listen for somebody who is busy elsewhere.
      if (this.wants.size || (now - since < PATIENCE && !this.world.away(id))) add({ id, name }, true);
    }
    const all = [...list.values()];
    // One phone cannot call and answer at the same time. The side it has with the first one counts.
    return all.filter((p) => p.host === all[0].host);
  }
  get status(): Mending | null {
    const phones = this.missing();
    if (!phones.length || this.world.idle()) {
      const { cheer } = this;
      if (!cheer || phones.length) return null;
      return {
        phones: cheer.phones.map(({ id, name }) => ({ id, name, away: false })),
        host: cheer.host,
        ask: false,
        step: null,
        done: true,
      };
    }
    return {
      phones: phones.map(({ id, name }) => ({ id, name, away: this.world.away(id) })),
      host: phones[0].host,
      ask: this.world.sound() === 'off',
      step: this.step,
      done: false,
    };
  }

  /** Call after anything changed: a link, the page, the seats of a match, the permission for sound. */
  look() {
    const { world } = this;
    const now = Date.now();
    clearTimeout(this.timer);
    this.timer = undefined;
    if (world.idle()) {
      // Time in the background proves nothing about a link.
      this.cheer = null;
      this.quiet.clear();
      this.stop();
      return this.tell();
    }
    let next = Infinity;
    const links = world.links();
    for (const { id, silent, ready } of links) {
      if (ready) this.skipped.delete(id);
      if (!silent) this.quiet.delete(id);
      else {
        if (!this.quiet.has(id)) this.quiet.set(id, now);
        const left = this.quiet.get(id)! + GRACE - now;
        if (left > 0) next = Math.min(next, left);
      }
    }
    for (const id of this.quiet.keys()) if (!links.some((l) => l.id === id)) this.quiet.delete(id);
    if (!this.wants.size)
      for (const { since } of this.broken.values()) if (since + PATIENCE > now) next = Math.min(next, since + PATIENCE - now);
    const phones = this.missing();
    if (!phones.length && this.run) {
      const back = this.found.phones.every(({ id }) => links.some((l) => l.id === id && l.ready));
      if (back && this.step) this.cheer = { ...this.found, until: now + CHEER };
      this.stop();
    }
    if (phones.length) {
      this.cheer = null;
      const { host } = phones[0];
      this.found = { phones, host };
      if (this.run && this.run.host !== host) this.stop();
      if (!this.run && world.sound() !== 'off') this.start(host);
    }
    if (this.cheer) {
      if (now >= this.cheer.until) this.cheer = null;
      else next = Math.min(next, this.cheer.until - now);
    }
    if (next < Infinity) this.timer = setTimeout(() => this.look(), next + 5);
    this.tell();
  }
  private found: { phones: Known[]; host: boolean } = { phones: [], host: true };

  private start(host: boolean) {
    const life = new AbortController();
    const run = (this.run = { life, host });
    const mine = () => this.run === run;
    const { world } = this;
    this.step = null;
    void world
      .find({
        host,
        missing: () => this.missing().flatMap((p) => (p.host === host ? [p.id] : [])),
        away: (id) => world.away(id),
        options: world.options(),
        signal: life.signal,
        step: (step) => {
          if (!mine()) return;
          this.step = step;
          this.tell();
        },
        found: (peer) => {
          world.adopt(peer, host);
          this.look();
        },
      })
      .catch((error: unknown) => {
        if (!mine()) return;
        const problem = error instanceof Error ? error.message : 'Sound did not work.';
        this.step = { phase: 'failed', phone: null, progress: 0, attempt: 1, attempts: 1, problem };
      })
      .then(() => {
        if (!mine()) return;
        // After a failure it waits for the player. Everything else starts again when there is a reason.
        if (this.step?.phase !== 'failed') this.run = null;
        this.look();
      });
  }
  private tell() {
    const text = JSON.stringify(this.status);
    if (text === this.last) return;
    this.last = text;
    this.changed();
  }
}
