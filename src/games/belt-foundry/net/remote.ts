import type { PoseFrame, Receipt, Seat, Tick, View } from '../shared';
import type { Clock } from './clock';
import type { Line } from './device';
import { diff, rested, type Patch } from './patch';
import {
  decode,
  encode,
  encodePoses,
  readGuest,
  type GuestMessage,
  type HostMessage,
  type Table,
} from './wire';

/** Something leaves at least this often, so the other end knows we are here. */
export const BEAT = 500;
/** Repair a stalled stream well before asking the whole table to wait. */
export const REPAIR = 4 * BEAT;
export const GRACE = 10 * BEAT;
/** Views the guest may be behind before the host waits for it. */
const AHEAD = 4;
/** Bytes that may wait to leave before views and positions pause. */
const FULL = 128 * 1024;
const CROWDED = 16 * 1024;
/** Ticks without a confirmed position before the reliable lane takes over. */
const LAG = 10;

/** What the host does with a guest's requests. */
export interface Desk {
  /** A seat for this phone, or the reason it cannot have one. */
  admit(hello: {
    debugNotice?: true;
    version: string;
    name: string;
  }): { match: string; seat: Seat; next: number; table: Table } | string;
  /** This phone was turned away. The player here has to hear the reason as well. */
  refused(problem: string): void;
  command(envelope: unknown): Promise<Receipt> | null;
  ready(on: boolean): void;
  askPause(): void;
  resume(): void;
  left(): void;
  changed(): void;
}

/** One guest, as the host sees it. Every new route starts with a hello and a complete view. */
export class Remote {
  private token = '';
  /** Names the current connection. Zero until the guest has a seat on it. */
  private epoch = 0;
  private route = -1;
  private view: View | null = null;
  /** The host may have a newer view waiting behind a full send buffer. */
  private wanted = '';
  private version = '';
  private rev = 0;
  private seen = 0;
  private pose: Tick = -1;
  /** Last confirmed progress, across routes. Opening a channel proves nothing about its return path. */
  private confirmed: number;
  private handshake: number;
  private told = 0;
  /** Orders without an answer yet. Their result must not wait for a slow road. */
  private owed = 0;

  constructor(
    readonly line: Line,
    private readonly desk: Desk,
    private readonly clock: Clock,
  ) {
    this.confirmed = this.handshake = clock.now();
    line.receive = (bytes, fast) => {
      if (!fast && line.up) this.read(bytes);
    };
    line.changed = () => this.follow();
    this.follow();
  }

  get silent() {
    return this.clock.now() - this.confirmed >= GRACE;
  }
  get connected() {
    return this.epoch > 0 && this.line.up && !this.stalled;
  }
  private get stalled() {
    return this.clock.now() - Math.max(this.confirmed, this.handshake) >= REPAIR;
  }
  /** Before releasing a hold, require the stopped picture on this very connection. */
  caughtUp(version: string) {
    return this.connected && this.seen > 0 && this.seen === this.rev && this.version === version;
  }
  /** Has a seat but no view yet. */
  get fresh() {
    return this.connected && !this.rev;
  }

  /** The road changed. Messages may be missing, so nothing sent before counts. */
  private follow() {
    const { line } = this;
    if (line.up && line.route !== this.route) {
      this.route = line.route;
      this.restart();
    }
    this.desk.changed();
  }

  private restart() {
    this.epoch = 0;
    this.handshake = this.clock.now();
    this.send({ t: 'again' });
  }

  private send(message: HostMessage) {
    if (!this.line.up) return;
    this.told = this.clock.now();
    this.line.send(encode(message));
  }

  private read(bytes: Uint8Array) {
    let message: GuestMessage | null = null;
    try {
      const inside = decode(bytes);
      if ('value' in inside) message = readGuest(inside.value);
    } catch {
      // Damaged or from another build. The guest asks again for what matters.
    }
    if (message) this.act(message);
  }

  private act(message: GuestMessage) {
    const { desk } = this;
    if (message.t === 'hello') return this.welcome(message);
    if (message.t === 'bye') return desk.left();
    if (!this.epoch || message.epoch !== this.epoch) return;
    if (this.stalled || message.t === 'resync') {
      this.restart();
      return desk.changed();
    }
    if (message.t === 'seen') {
      // Old acknowledgements and positions must not keep a stalled view stream alive.
      const current = message.rev === this.rev && this.version === this.wanted;
      if (message.rev > this.rev || (message.rev <= this.seen && !current)) return;
      const changed = this.silent || (!this.seen && message.rev > 0);
      this.confirmed = this.clock.now();
      this.seen = message.rev;
      this.pose = Math.max(this.pose, message.pose);
      if (changed) desk.changed();
    } else if (message.t === 'ready') desk.ready(message.on);
    else if (message.t === 'pause') desk.askPause();
    else if (message.t === 'resume') desk.resume();
    else {
      if (!this.seen) return;
      const answer = desk.command(message.envelope);
      if (!answer) return;
      const { epoch } = this;
      this.owed++;
      void answer
        .then((receipt) => {
          if (epoch === this.epoch) this.send({ t: 'receipt', epoch, receipt });
        })
        .finally(() => this.owed--);
    }
  }

  private welcome({ token, version, name, debugNotice }: GuestMessage & { t: 'hello' }) {
    // The guest repeats itself until our answer arrives.
    const seat = this.desk.admit({ version, name, debugNotice });
    if (typeof seat === 'string') {
      this.send({ t: 'refused', token, problem: seat });
      return this.desk.refused(seat);
    }
    if (token === this.token && this.epoch)
      return this.send({ t: 'welcome', token, epoch: this.epoch, ...seat });
    this.token = token;
    this.handshake = this.clock.now();
    this.epoch = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    this.view = null;
    this.version = '';
    this.rev = this.seen = 0;
    this.pose = -1;
    this.send({ t: 'welcome', token, epoch: this.epoch, ...seat });
    this.desk.changed();
  }

  /** Sends what changed since the last view, unless the guest is still busy with earlier ones. */
  show(version: string, saved: Tick, look: () => View) {
    this.wanted = version;
    if (!this.connected || version === this.version) return;
    // Do not send a chain of unusable deltas while the first snapshot is unconfirmed.
    if (this.rev && !this.seen) return;
    if (!this.owed && (this.rev - this.seen >= AHEAD || this.line.backlog > FULL)) return;
    const view = rested(this.view, look());
    const patch: Patch | null = this.view ? diff(this.view, view) : [0, view];
    this.version = version;
    if (!patch) return;
    this.view = view;
    this.send({ t: 'view', epoch: this.epoch, rev: ++this.rev, saved, patch });
  }

  /** Positions go on the fast lane, and also on the reliable one until the guest confirms the fast one works. */
  move(tick: Tick, look: (epoch: number) => PoseFrame) {
    if (!this.connected || !this.rev) return;
    const { line } = this;
    const bytes = encodePoses(look(this.epoch));
    if (line.fast) line.sendFast(bytes);
    if ((!line.fast || tick - this.pose > LAG) && line.backlog < CROWDED) line.send(bytes);
  }

  tell(table: Table) {
    if (this.epoch) this.send({ t: 'table', epoch: this.epoch, table });
  }

  /** A full window of unacknowledged views needs a fresh baseline, even on an open channel. */
  beat() {
    const now = this.clock.now();
    if (!this.line.up) return;
    if (this.epoch ? this.stalled : now - this.handshake >= 2 * BEAT) return this.restart();
    if (this.epoch && now - this.told >= BEAT) this.send({ t: 'beat', epoch: this.epoch });
  }

  async close(problem: string) {
    this.send({ t: 'bye', problem });
    this.line.receive = this.line.changed = () => {};
    this.epoch = 0;
    await this.line.close();
  }
}
