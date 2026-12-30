import {
  CONTRACT,
  DEFAULT_OPTIONS,
  PoseBuffer,
  payloadHash,
  type BeltSession,
  type Command,
  type Envelope,
  type LinkState,
  type LinkView,
  type LobbyView,
  type Neighbour,
  type PauseView,
  type Receipt,
  type Seat,
  type SessionChange,
  type SessionPhase,
  type Tick,
  type View,
} from '../shared';
import type { Device, Line, Partner } from './device';
import { cleanName } from './host';
import { applyPatch, share, type Patch } from './patch';
import { BEAT, REPAIR } from './remote';
import { newTitle, type Slot } from './store';
import { VERSION, decode, encode, readHost, type GuestMessage, type HostMessage, type Table } from './wire';

const HOST = 0;
const TICK = 100;
const HELLO_AGAIN = 750;

/**
 * The other phone's seat at a match. It shows what the host sends and asks for
 * changes. Nothing here ever decides an outcome.
 */
export class GuestSession implements BeltSession {
  readonly mode = 'guest' as const;
  readonly poses = new PoseBuffer();
  match = '';
  seat: Seat | null = null;
  phase: SessionPhase = 'lobby';
  link: LinkView = { state: 'unpaired', problem: '', fastPoses: false, nearby: [] };
  lobby: LobbyView;
  pause: PauseView | null = null;
  view: View | null = null;
  pending: readonly Envelope[] = [];
  savedTick: Tick = 0;

  private readonly name: string;
  private listeners = new Set<(change: SessionChange) => void>();
  private stops: (() => void)[] = [];
  /** The phone that hosts this match. Nobody else can answer for it. */
  private hostId: string | null = null;
  private hostName = 'Host';
  private line: Line | null = null;
  private pairing: AbortController | null = null;
  private problem = '';
  private nearby: Neighbour[] = [];
  private stopMeeting: (() => void) | null = null;

  /** What the host last said about the table around the match. */
  private table: Table | null = null;
  /** What this phone calls the match on its list. */
  private title = '';
  private route = -1;
  private token = '';
  /** Names the current connection. Zero until the host gave us our seat on it. */
  private epoch = 0;
  private rev = 0;
  /** Newest position that came over the fast lane. */
  private fast: Tick = -1;
  private heard = 0;
  private viewed = 0;
  private told = 0;
  private asked = 0;

  private next = 1;
  /** Orders up to this number have completed their local write attempt. */
  private noted = 0;
  private retryAt = 0;
  private backoff = REPAIR;
  private answers = new Map<
    string,
    { resolve: (receipt: Receipt) => void; reject: (error: Error) => void }
  >();

  constructor(
    name: string,
    private readonly device: Device,
  ) {
    this.name = cleanName(name);
    this.lobby = this.describe();
    this.stops.push(device.clock.every(TICK, () => this.beat()));
  }
  /** Somebody who wants to join whatever a linked phone hosts. */
  static open(name: string, device: Device) {
    const session = new GuestSession(name, device);
    session.meet();
    session.keep();
    return session;
  }
  /** Looks for the host among the linked phones for as long as there is no road to it. */
  private meet() {
    if (this.stopMeeting || this.line || this.phase === 'closed') return;
    this.stopMeeting = this.device.meet({
      host: false,
      name: this.name,
      match: this.match,
      check: (partner) => this.check(partner),
      got: (line) => {
        this.stopMeeting?.();
        this.stopMeeting = null;
        if (this.line || this.phase === 'closed') return void line.close();
        this.take(line).catch((error: Error) => this.leave(error.message));
      },
      nearby: (phones, problem) => {
        this.nearby = phones;
        if (problem) this.problem = problem;
        this.update();
      },
    });
  }

  /** Without the host there is no match. */
  private keep() {
    const missed = () => (this.hostId && this.phase !== 'over' ? [{ id: this.hostId, name: this.hostName }] : []);
    const stop = this.device.keep?.(false, missed);
    if (stop) this.stops.push(stop);
  }

  /** Opens the seat again after the page was closed. Unanswered orders are still here. */
  static async resume(match: string, name: string, device: Device) {
    const session = new GuestSession(name, device);
    try {
      if (!(await session.adopt(match))) throw Error('That match is not saved on this phone.');
    } catch (error) {
      session.stop();
      throw error;
    }
    session.meet();
    session.keep();
    session.update();
    return session;
  }

  /** Makes a match ours, with whatever this phone still knows about it. False if that is nothing. */
  private async adopt(match: string) {
    this.stops.push(await this.device.store.hold(match));
    const row = await this.device.store.load(match);
    if (row && row.slot.mode !== 'guest')
      throw Error('This phone hosts that match. Open it from the saved matches.');
    this.match = match;
    if (!row) return false;
    this.title = row.slot.title;
    this.hostId = row.slot.devices[HOST];
    this.hostName = row.slot.names[HOST];
    this.savedTick = row.slot.tick;
    this.pending = row.guest?.pending ?? [];
    this.noted = this.pending.at(-1)?.seq ?? 0;
    this.next = row.guest?.next ?? 1;
    let ended = row.guest?.ended;
    // Contract 19 only added Colony scores. An offline guest already has the
    // final cash totals in the public report. Live peers still have to match.
    if (ended?.contract === 18 && ended.result) {
      if (!ended.colony) ended = { ...ended, contract: 19 };
      else if (ended.report) {
        const scores = Object.fromEntries(Object.entries(ended.report.companies).map(([seat, c]) => [seat, c.worth.cash]));
        ended = { ...ended, contract: 19, colony: { ...ended.colony, scores } };
      }
    }
    // Only optional details on owned ships were added to the view in 20.
    if (ended?.contract === 19 && ended.result) ended = { ...ended, contract: 20 };
    // A completed live match has no pending automatic pickups. Preserve
    // optional map and volume data on the cached result without rewriting it.
    // Contracts 26 through 29 add optional tally and private ship fields.
    // A completed result has no pending commands and needs no new field.
    // Contract 35 results already carry real minute fills. Older history is optional.
    // Contracts 37 and 39 have the same completed report, including its price history.
    if (ended?.result && [20, 25, 26, 27, 28, 35, 37, 39].includes(ended.contract))
      ended = { ...ended, contract: CONTRACT };
    if (ended?.contract === CONTRACT) {
      this.view = ended;
      this.seat = ended.seat;
      this.phase = 'over';
    }
    return true;
  }

  subscribe(listener: (change: SessionChange) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  private tell(change: SessionChange) {
    for (const listener of [...this.listeners]) listener(change);
  }

  private get silent() {
    return this.device.clock.now() - this.heard >= REPAIR;
  }
  /** Heartbeats can still arrive when the last view, pause or resume was lost. */
  private get behind() {
    return this.view && this.table?.phase === 'playing' && !this.table.pause &&
      this.device.clock.now() - this.viewed >= REPAIR;
  }
  private state(): LinkState {
    const { line } = this;
    if (this.pairing) return 'pairing';
    if (!line) return this.problem ? 'lost' : 'unpaired';
    if (!line.up || this.behind || (this.epoch && this.silent)) return 'reconnecting';
    if (!this.epoch || (this.table?.phase === 'playing' && !this.rev)) return 'syncing';
    return 'connected';
  }
  private describe(): LobbyView {
    const here = this.link.state === 'connected';
    const { table } = this;
    return {
      seats: table?.lobby.seats.map((s) => ({
        ...s,
        connected: s.seat === HOST ? here : s.you || (here && s.connected),
        presence: s.seat === HOST ? (here ? 'here' : this.line?.away ? 'away' : 'gone') : s.presence,
      })) ?? [
        {
          seat: HOST,
          name: this.hostName,
          you: false,
          host: true,
          connected: here,
          ready: false,
          presence: here ? 'here' : 'gone',
        },
        {
          seat: this.seat ?? 1,
          name: this.name,
          you: true,
          host: false,
          connected: true,
          ready: false,
          presence: 'here',
        },
      ],
      ...(table?.lobby.recording && { recording: true }),
      options: table?.lobby.options ?? DEFAULT_OPTIONS,
      canStart: false,
    };
  }

  /** Works out everything that surrounds the match and tells what changed. */
  private update() {
    if (this.phase === 'closed') return;
    if (this.line?.lost) return this.leave(this.line.problem);
    const set = <K extends 'link' | 'lobby' | 'pause' | 'phase'>(key: K, value: (typeof this)[K]) => {
      if (JSON.stringify(this[key]) === JSON.stringify(value)) return;
      (this as GuestSession)[key] = value;
      this.tell(key === 'phase' ? 'lobby' : key);
    };
    const { table, line } = this;
    const state = this.state();
    set('link', {
      state,
      problem: this.problem,
      fastPoses: state === 'connected' && !!line?.fast,
      nearby: line ? [] : this.nearby,
    });
    if (table) set('phase', table.phase);
    set('lobby', this.describe());
    if (this.phase !== 'playing') set('pause', null);
    else if (state === 'connected') set('pause', table?.pause ?? null);
    // A short route change freezes this copy and blocks input, without flashing a dialog.
    else if (line && !line.away && !this.silent && !this.behind) set('pause', table?.pause ?? null);
    else set('pause', { reason: line?.away ? 'away' : 'disconnected', waitingFor: [HOST], resumesIn: null });
  }

  async pair() {
    if (this.pairing) throw Error('Pairing is already open.');
    if (this.link.state === 'connected') throw Error('This phone is already connected.');
    const { signal } = (this.pairing = new AbortController());
    this.problem = '';
    this.update();
    try {
      const line = await this.device.pair({
        host: false,
        name: this.name,
        match: this.match,
        check: (partner) => this.check(partner),
        signal,
      });
      if (line) await this.take(line, signal);
    } finally {
      this.pairing = null;
      this.update();
    }
  }
  /** Sits down at the other end of this road. */
  private async take(line: Line, signal?: AbortSignal) {
    try {
      if (!this.match) {
        await this.adopt(line.partner.match);
        this.check(line.partner);
      }
      signal?.throwIfAborted();
      if (this.phase === 'closed') throw Error('The match was closed.');
    } catch (error) {
      void line.close();
      throw error;
    }
    this.stopMeeting?.();
    this.stopMeeting = null;
    void this.line?.close();
    this.line = line;
    this.problem = '';
    this.nearby = [];
    this.route = -1;
    this.epoch = 0;
    this.hostId = line.partner.id;
    this.hostName = cleanName(line.partner.name);
    line.receive = (bytes, fast) => this.read(bytes, fast);
    line.changed = () => this.follow();
    this.follow();
  }
  private check({ id, match }: Partner) {
    if (this.hostId && id !== this.hostId) throw Error('Pair with the phone that hosts this match.');
    if (!match || (this.match && match !== this.match))
      throw Error('The other phone has a different match open.');
  }
  private leave(problem: string) {
    const { line } = this;
    this.line = null;
    this.epoch = 0;
    this.problem = problem;
    if (line) {
      line.receive = line.changed = () => {};
      void line.close();
    }
    this.update();
    this.meet();
  }

  /** The road changed. Introduce ourselves again before anything else. */
  private follow() {
    const { line } = this;
    if (line?.up && line.route !== this.route) {
      this.route = line.route;
      this.hello();
    }
    this.update();
  }
  private hello() {
    this.token = crypto.randomUUID();
    this.epoch = 0;
    this.introduce();
  }
  private introduce() {
    this.asked = this.device.clock.now();
    this.say({ t: 'hello', debugNotice: true, token: this.token, version: VERSION, name: this.name });
  }
  private say(message: GuestMessage) {
    if (!this.line?.up) return;
    this.told = this.device.clock.now();
    this.line.send(encode(message));
  }
  private report() {
    this.say({ t: 'seen', epoch: this.epoch, rev: this.rev, pose: this.fast });
  }

  private beat() {
    const now = this.device.clock.now();
    if (this.line?.up) {
      if (this.epoch && (this.silent || (this.rev && this.behind))) this.hello();
      else if (this.epoch) {
        if (now - this.told >= BEAT) this.report();
        if (this.retryAt && now >= this.retryAt) {
          this.retryAt = 0;
          this.backoff = Math.min(this.backoff * 2, 4 * REPAIR);
          this.pump();
        }
      } else if (now - this.asked >= HELLO_AGAIN) this.introduce();
    }
    this.update();
  }

  private read(bytes: Uint8Array, fast: boolean) {
    if (!this.line?.up) return;
    const now = this.device.clock.now();
    let message: HostMessage | null = null;
    try {
      const inside = decode(bytes);
      if ('poses' in inside) {
        const { poses } = inside;
        if (!this.epoch || poses.epoch !== this.epoch || !this.rev || this.silent) return;
        this.poses.accept(poses, now);
        if (fast) this.fast = Math.max(this.fast, poses.tick);
        return;
      }
      message = readHost(inside.value);
    } catch {
      // Something was damaged. A complete view puts it right.
    }
    if (fast) return;
    if (message) this.act(message);
    else if (this.epoch) this.hello();
    this.update();
  }

  private act(message: HostMessage) {
    switch (message.t) {
      case 'again':
        // A hello without an answer is repeated anyway.
        if (this.epoch) this.hello();
        return;
      case 'bye':
        return this.leave(message.problem);
      case 'refused':
        if (message.token === this.token) this.leave(message.problem);
        return;
      case 'welcome':
        if (message.token === this.token && !this.epoch) this.sit(message);
        return;
    }
    if (!this.epoch || message.epoch !== this.epoch) return;
    if (this.silent) return this.hello();
    this.heard = this.device.clock.now();
    if (message.t === 'table') this.hear(message.table);
    else if (message.t === 'view') this.show(message.rev, message.saved, message.patch);
    else if (message.t === 'receipt') this.settle(message.receipt);
  }

  /** The host gave us our seat. Everything it says from here on belongs to this connection. */
  private sit({ epoch, match, seat, next, table }: HostMessage & { t: 'welcome' }) {
    if (match !== this.match) return this.leave('The other phone has a different match open.');
    this.epoch = epoch;
    this.heard = this.device.clock.now();
    this.seat = seat;
    this.rev = this.retryAt = 0;
    this.backoff = REPAIR;
    this.fast = -1;
    this.next = Math.max(this.next, next);
    this.hear(table);
  }
  private hear(table: Table) {
    const before = this.table?.phase;
    const resumed = this.table?.pause && !table.pause;
    this.table = table;
    // Places move up while people come and go before the start.
    this.seat = table.lobby.seats.find((s) => s.you)?.seat ?? this.seat;
    this.savedTick = table.saved;
    if (resumed && this.rev) {
      this.viewed = this.device.clock.now();
      this.retryAt = 0;
      this.pump();
    }
    if (this.view && before !== table.phase) void this.remember();
  }

  private show(rev: number, saved: Tick, patch: Patch) {
    if (rev <= this.rev) return;
    const before = this.view;
    let next: View;
    try {
      if (rev === 1 ? patch[0] !== 0 : rev !== this.rev + 1) throw Error('A change is missing.');
      next = rev === 1 ? share(this.view, patch[1] as View) : (applyPatch(this.view, patch) as View);
      if (next.match !== this.match || next.seat !== this.seat)
        throw Error('That view belongs to someone else.');
      if (rev > 1 && this.table?.pause && before && next.tick > before.tick)
        throw Error('The match resumed without a table update.');
    } catch {
      // A fresh epoch makes every late patch and acknowledgement harmless.
      return this.hello();
    }
    this.view = next;
    this.rev = rev;
    this.savedTick = saved;
    this.report();
    this.viewed = this.device.clock.now();
    if (rev === 1) this.poses.reset(this.epoch);
    this.poses.sync(next, this.viewed);
    if (rev === 1) {
      void this.remember();
      this.pump();
    }
    // The last picture of a match that is over is kept on this phone, until it goes on after all.
    if (!next.result !== !before?.result) void this.note();
    this.tell('view');
  }

  async send(command: Command): Promise<Receipt> {
    const { view, seat } = this;
    if (!view || seat === null || this.phase === 'closed') throw Error('No match is running.');
    const id = crypto.randomUUID();
    if (this.pause || this.state() !== 'connected' || !this.rev)
      return { id, seq: this.next, tick: view.tick, ok: false, code: 'paused' };
    const envelope: Envelope = {
      match: this.match,
      seat,
      seq: this.next++,
      id,
      hash: payloadHash(command),
      command,
    };
    this.pending = [...this.pending, envelope];
    const answer = new Promise<Receipt>((resolve, reject) => this.answers.set(id, { resolve, reject }));
    void this.note().then(() => {
      this.noted = Math.max(this.noted, envelope.seq);
      this.pump();
    });
    return answer;
  }
  /** One unresolved order on the wire per seat. A later sequence cannot expire a lost earlier one. */
  private pump() {
    const { epoch, pending: [envelope] } = this;
    if (!envelope || envelope.seq > this.noted || this.retryAt) return;
    if (!epoch || !this.rev || !this.line?.up || this.silent || this.phase === 'closed') return;
    this.retryAt = this.device.clock.now() + this.backoff;
    this.say({ t: 'command', epoch, envelope });
  }
  /** Without storage an order still goes out. Only a reload would forget it. */
  private note() {
    const { match, next, view } = this;
    const ended = view?.result ? { ended: view } : {};
    return this.device.store.commit(match, { guest: { pending: [...this.pending], next, ...ended } }).catch(() => {});
  }
  private settle(receipt: Receipt) {
    const first = this.pending[0];
    if (!first || first.id !== receipt.id || first.seq !== receipt.seq) return;
    this.retryAt = 0;
    this.backoff = REPAIR;
    this.pending = this.pending.slice(1);
    void this.note();
    this.pump();
    this.answers.get(receipt.id)?.resolve(receipt);
    this.answers.delete(receipt.id);
    this.tell('receipt');
  }

  /** Puts the match on this phone's list, so the seat can be found again. */
  private async remember() {
    const { view, table } = this;
    if (!view || !table) return;
    const names = Object.values(view.corps).map((c) => c.name);
    const slot: Slot = {
      match: this.match,
      title: (this.title ||= await newTitle(this.device.store).catch(() => 'Match')),
      mode: this.mode,
      game: view.mode, practice: view.practice, seat: view.seat, ends: view.colony?.clock.ends,
      names,
      updated: Date.now(),
      tick: view.tick,
      phase: table.phase,
      devices: names.map((_, seat) => (seat === HOST ? this.hostId : null)),
    };
    await this.device.store.commit(this.match, { slot }).catch(() => {});
  }

  /** Only the host sets up the match. */
  configure() {}
  async start() {
    throw Error('The host starts the match.');
  }
  setReady(on: boolean) {
    this.say({ t: 'ready', epoch: this.epoch, on });
  }
  askPause() {
    this.say({ t: 'pause', epoch: this.epoch });
  }
  resume() {
    this.say({ t: 'resume', epoch: this.epoch });
  }
  /** The host stores the match by itself. This keeps our place in it. */
  async save() {
    await this.remember();
    this.tell('saved');
  }
  private stop() {
    for (const stop of this.stops) stop();
    this.stops = [];
  }
  async close() {
    if (this.phase === 'closed') return;
    await this.remember();
    this.phase = 'closed';
    this.stopMeeting?.();
    this.pairing?.abort();
    this.say({ t: 'bye' });
    this.stop();
    const { line } = this;
    this.line = null;
    if (line) {
      line.receive = line.changed = () => {};
      await line.close();
    }
    for (const { reject } of this.answers.values())
      reject(Error('The match was closed before the host answered.'));
    this.answers.clear();
    this.tell('closed');
    this.listeners.clear();
  }
}
