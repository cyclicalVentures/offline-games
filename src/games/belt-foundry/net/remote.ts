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

/** Milliseconds without a word before a phone counts as gone. */
export const SILENCE = 2000;
/** Something leaves at least this often, so the other end knows we are here. */
export const BEAT = 500;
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
  private version = '';
  private rev = 0;
  private seen = 0;
  private pose: Tick = -1;
  private heard: number;
  private told = 0;
  private looked: number;
  /** Orders without an answer yet. Their result must not wait for a slow road. */
  private owed = 0;

  constructor(
    readonly line: Line,
    private readonly desk: Desk,
    private readonly clock: Clock,
  ) {
    this.heard = this.looked = clock.now();
    line.receive = (bytes) => this.read(bytes);
    line.changed = () => this.follow();
    this.follow();
  }

  get silent() {
    return this.clock.now() - this.heard > SILENCE;
  }
  get connected() {
    return this.epoch > 0 && this.line.up && !this.silent;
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
      this.epoch = 0;
      this.heard = this.clock.now();
      this.send({ t: 'again' });
    }
    this.desk.changed();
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
    const back = this.silent;
    this.heard = this.clock.now();
    if (message) this.act(message);
    if (back) this.desk.changed();
  }

  private act(message: GuestMessage) {
    const { desk } = this;
    if (message.t === 'hello') return this.welcome(message);
    if (message.t === 'bye') return desk.left();
    if (!this.epoch || message.epoch !== this.epoch) return;
    if (message.t === 'seen') {
      this.seen = Math.max(this.seen, Math.min(message.rev, this.rev));
      this.pose = Math.max(this.pose, message.pose);
    } else if (message.t === 'resync') {
      this.view = null;
      this.rev = this.seen = 0;
      this.version = '';
      desk.changed();
    } else if (message.t === 'ready') desk.ready(message.on);
    else if (message.t === 'pause') desk.askPause();
    else if (message.t === 'resume') desk.resume();
    else {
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

  private welcome({ token, version, name }: GuestMessage & { t: 'hello' }) {
    // The guest repeats itself until our answer arrives.
    if (token === this.token && this.epoch) return;
    this.token = token;
    const seat = this.desk.admit({ version, name });
    if (typeof seat === 'string') {
      this.send({ t: 'refused', token, problem: seat });
      return this.desk.refused(seat);
    }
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
    if (!this.connected || version === this.version) return;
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

  /** Call often. Keeps the road warm, and forgives the guest for our own naps. */
  beat() {
    const now = this.clock.now();
    if (now - this.looked > SILENCE / 2) this.heard = now;
    this.looked = now;
    if (this.epoch && now - this.told >= BEAT) this.send({ t: 'beat', epoch: this.epoch });
  }

  async close(problem: string) {
    this.send({ t: 'bye', problem });
    this.line.receive = this.line.changed = () => {};
    this.epoch = 0;
    await this.line.close();
  }
}
