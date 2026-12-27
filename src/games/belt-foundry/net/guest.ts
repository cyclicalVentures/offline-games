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
import { BEAT, SILENCE } from './remote';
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
  /** Asked for a complete view. Changes to the old one are useless until it comes. */
  private lapsed = false;
  /** Newest position that came over the fast lane. */
  private fast: Tick = -1;
  private heard = 0;
  private told = 0;
  private asked = 0;
  private looked: number;

  private next = 1;
  /** Orders up to this number have left over the current connection. */
  private sent = 0;
  private noting = false;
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
    this.looked = device.clock.now();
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
    this.next = row.guest?.next ?? 1;
    const ended = row.guest?.ended;
    // A later version may read it differently. Then only the host can show it.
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
    return this.device.clock.now() - this.heard > SILENCE;
  }
  private state(): LinkState {
    const { line } = this;
    if (this.pairing) return 'pairing';
    if (!line) return this.problem ? 'lost' : 'unpaired';
    if (!line.up || (this.epoch && this.silent)) return 'reconnecting';
    return this.epoch ? 'connected' : 'syncing';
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
    // The host stops the clock as soon as it misses us, so no news means time stands still.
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
    this.say({ t: 'hello', token: this.token, version: VERSION, name: this.name });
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
    // Our own nap is not the host's silence.
    if (now - this.looked > SILENCE / 2) this.heard = now;
    this.looked = now;
    if (this.line?.up) {
      if (this.epoch) {
        if (now - this.told >= BEAT) this.report();
      } else if (now - this.asked >= HELLO_AGAIN) this.introduce();
    }
    this.update();
  }

  private read(bytes: Uint8Array, fast: boolean) {
    const now = this.device.clock.now();
    let message: HostMessage | null = null;
    try {
      const inside = decode(bytes);
      if ('poses' in inside) {
        const { poses } = inside;
        if (!this.epoch || poses.epoch !== this.epoch) return;
        this.heard = now;
        this.poses.accept(poses, now);
        if (fast) this.fast = Math.max(this.fast, poses.tick);
        return;
      }
      message = readHost(inside.value);
    } catch {
      // Something was damaged. A complete view puts it right.
    }
    if (fast) return;
    this.heard = now;
    if (message) this.act(message);
    else if (this.epoch) this.resync();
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
    if (message.t === 'table') this.hear(message.table);
    else if (message.t === 'view') this.show(message.rev, message.saved, message.patch);
    else if (message.t === 'receipt') this.settle(message.receipt);
  }

  /** The host gave us our seat. Everything it says from here on belongs to this connection. */
  private sit({ epoch, match, seat, next, table }: HostMessage & { t: 'welcome' }) {
    if (match !== this.match) return this.leave('The other phone has a different match open.');
    this.epoch = epoch;
    this.seat = seat;
    this.rev = this.sent = 0;
    this.lapsed = false;
    this.fast = -1;
    this.next = Math.max(this.next, next);
    this.poses.reset(epoch);
    this.hear(table);
    // The host may have answered these already. The same number gets the same answer.
    void this.pump();
  }
  private hear(table: Table) {
    const before = this.table?.phase;
    this.table = table;
    // Places move up while people come and go before the start.
    this.seat = table.lobby.seats.find((s) => s.you)?.seat ?? this.seat;
    this.savedTick = table.saved;
    if (this.view && before !== table.phase) void this.remember();
  }

  private resync() {
    if (this.lapsed) return;
    this.lapsed = true;
    this.say({ t: 'resync', epoch: this.epoch });
  }
  private show(rev: number, saved: Tick, patch: Patch) {
    if (rev === 1) this.lapsed = false;
    else if (this.lapsed) return;
    const before = this.view;
    let next: View;
    try {
      if (rev === 1 ? patch[0] !== 0 : rev !== this.rev + 1) throw Error('A change is missing.');
      next = rev === 1 ? share(this.view, patch[1] as View) : (applyPatch(this.view, patch) as View);
      if (next.match !== this.match || next.seat !== this.seat)
        throw Error('That view belongs to someone else.');
    } catch {
      return this.resync();
    }
    this.view = next;
    this.rev = rev;
    this.savedTick = saved;
    this.report();
    this.poses.sync(next, this.device.clock.now());
    if (rev === 1) void this.remember();
    // The last picture of a match that is over is kept on this phone, until it goes on after all.
    if (!next.result !== !before?.result) void this.note();
    this.tell('view');
  }

  async send(command: Command): Promise<Receipt> {
    const { view, seat } = this;
    if (!view || seat === null || this.phase === 'closed') throw Error('No match is running.');
    const id = crypto.randomUUID();
    if (this.pause) return { id, seq: this.next, tick: view.tick, ok: false, code: 'paused' };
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
    void this.pump();
    return answer;
  }
  /** Notes orders on this phone, then sends them in order. A reload in between loses nothing. */
  private async pump() {
    if (this.noting) return;
    this.noting = true;
    for (;;) {
      const { epoch } = this;
      const batch = this.pending.filter((e) => e.seq > this.sent);
      if (!batch.length || !epoch || this.phase === 'closed') break;
      await this.note();
      if (epoch !== this.epoch) continue;
      for (const envelope of batch) this.say({ t: 'command', epoch, envelope });
      this.sent = batch.at(-1)!.seq;
    }
    this.noting = false;
  }
  /** Without storage an order still goes out. Only a reload would forget it. */
  private note() {
    const { match, next, view } = this;
    const ended = view?.result ? { ended: view } : {};
    return this.device.store.commit(match, { guest: { pending: [...this.pending], next, ...ended } }).catch(() => {});
  }
  private settle(receipt: Receipt) {
    if (!this.pending.some((e) => e.id === receipt.id)) return;
    this.pending = this.pending.filter((e) => e.id !== receipt.id);
    void this.note();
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
