import { observeRivals, type Answer } from '../core/orders';
import { observeHealth } from '../core/events';
import { deviceInfo, selectedPair } from './connection';
import { opening, Observations } from './observations';
import type { Line } from '../net/device';
import type { State } from '../core/state';
import type { Command, LinkView, LobbySeat, PauseView } from '../shared';
import { alerts, byteSize, loggedName, safeCommand, MAX_LINE, outcome, validEvent, type Event, type Header } from './format';
import { append, localKey, noteFailure, pending, type Batch } from './store';

const sum = (a: number[]) => a.reduce((s, n) => s + n, 0);

/** The host attaches only after restoring its journal. No match writes await
 * diagnostics. One batch may be in flight, and at most 128 KiB can queue. */
export class Recorder {
  status: 'recording' | 'failed' | 'full' = 'recording';
  private readonly key: Promise<string>;
  private readonly header: Header;
  readonly writer = crypto.randomUUID();
  private readonly previous: [number, number[]];
  private buffer = '';
  private first = true;
  private map = '';
  private bytes = 0;
  private readonly observations: Observations;
  private readonly sampled = new WeakMap<Line, { route: number; when: number }>();
  private closed = false;
  private busy?: Promise<void>;
  private dirty = false;
  private changes = new Map<string, string>();
  private readonly fills: number[];
  private readonly notices: number[];
  private confirmed = 0;
  private checkpoint = 0;
  private count = 0;
  private elapsed = 0;
  private peak = 0;
  private since = performance.now();

  constructor(private state: State, role: Header['role'], rules: string, index: number,
    private sequences: () => number[], private write = append) {
    const build = typeof document !== 'undefined' && document.querySelector<HTMLMetaElement>('meta[name=last-light-build]')?.content;
    this.observations = new Observations(state);
    const players = state.corps.filter(c => !c.raider && (!state.practice || c.human));
    this.header = {
      format: 2, names: players.map(c => loggedName(c.name)), build: build || 'development', rules, schema: state.schema, mode: state.mode,
      role, practice: state.practice, seed: state.seed, minutes: state.colony?.clock.minutes ?? 0,
      ...(state.pirates && { pirates: state.pirates }),
      players: players
        .map(c => c.human ? 'human' : c.difficulty ?? 'standard'),
      start: state.tick, time: Date.now(),
    };
    this.key = localKey(state.match, this.header);
    this.previous = [index, sequences()];
    this.fills = state.accounts.map(a => a.nextFill);
    this.notices = state.corps.map(c => c.nextNotice);
    observeRivals(state, (seat, command, answer) => this.order(seat, 0, 0, command, answer, true));
    observeHealth(state, (...values) => this.capture(() => this.push('hit', ...values)));
    this.capture(() => {
      opening(state, this.initial(), (tag, ...data) => {
        const row: Event = [state.tick,this.header.time,tag,...data];
        const line = JSON.stringify(row);
        if (!validEvent(JSON.parse(line)) || byteSize(line) > MAX_LINE || this.map.length > 4_000_000) throw Error('Invalid map');
        this.map += line + '\n';
      });
      if (typeof navigator !== 'undefined') this.push('device', ...deviceInfo(navigator.userAgent ?? '',
        typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches));
      this.sample();
    });
    void this.flush();
  }

  private initial() {
    return this.previous[0] === 0 && this.header.start === (this.header.practice && this.header.mode === 'colony' ? 7200 : 0);
  }
  private fail() {
    this.status = 'failed';
    this.buffer = '';
    noteFailure(true);
  }
  private capture(work: () => void) {
    if (this.closed || this.status !== 'recording') return;
    try { work(); } catch { this.fail(); }
  }
  private push(tag: string, ...fields: unknown[]) {
    const row: Event = [this.state.tick, Date.now(), tag, ...fields];
    // Validate the serialized representation too, before touching IndexedDB.
    const text = JSON.stringify(row);
    const size = byteSize(text);
    this.bytes += size + 1;
    if (size > MAX_LINE || this.bytes > (this.first ? 2_000_000 : 128 * 1024) ||
        !validEvent(JSON.parse(text))) throw Error('Invalid trace');
    this.buffer += text + '\n';
    if (this.bytes >= 16 * 1024 && !this.dirty) void this.flush();
  }
  private changed(key: string, tag: string, ...fields: unknown[]) {
    const value = JSON.stringify(fields);
    if (this.changes.get(key) !== value) {
      this.changes.set(key, value);
      this.push(tag, ...fields);
    }
  }
  order(seat: number, seq: number, index: number, command: Command, answer: Answer, ai = false) {
    this.capture(() => {
      this.push(ai ? 'ai' : 'order', seat, seq, index, safeCommand(command),
        answer.ok ? 'ok' : answer.code, answer.ok ? outcome(answer.made) : []);
      if (!ai) this.events();
    });
  }
  saved(tick: number, checkpoint: number, index: number, immediate: boolean) {
    this.capture(() => {
      if (!immediate && tick - this.confirmed < 20) return;
      this.confirmed = tick;
      this.checkpoint = checkpoint;
      this.push('saved', tick, checkpoint, index, this.sequences());
      void this.flush();
    });
  }
  error(code: 'step' | 'command' | 'save' | 'network' | 'invalid' | 'stalled') {
    this.capture(() => {
      // One report per code per simulation second, including while paused.
      const second = String(Math.floor(this.state.tick / 10));
      if (this.changes.get(code) === second) return;
      this.changes.set(code, second);
      this.push('error', code);
      void this.flush();
    });
  }
  network(link: LinkView, seats: LobbySeat[], pause: PauseView | null) {
    this.capture(() => {
      this.changed('network', 'network', link.state, +link.fastPoses, +!!link.problem);
      if (link.problem) this.error('network');
      for (const s of seats) this.changed('seat' + s.seat, 'link', s.seat, s.presence, +s.connected, +s.ready);
      this.changed('pause', 'pause', pause?.reason ?? 'playing');
      void this.flush();
    });
  }
  refusal(seat: number, code: string) {
    this.capture(() => this.push('refusal', seat, code));
  }
  peer(seat: number, line: Line, now: number) {
    this.capture(() => {
      if (!line.up || !line.gameStats) return;
      const previous = this.sampled.get(line);
      const route = line.route;
      if (previous?.route === route && now - previous.when < 10000) return;
      this.sampled.set(line,{ route, when: now });
      void line.gameStats().then(report => this.capture(() => {
        if (!report || !line.up || line.route !== route) return;
        const pair = selectedPair(report,line.backlog);
        if (pair) {
          this.push('peer',seat,route,...pair);
          void this.flush();
        }
      })).catch(() => { /* A browser can hide stats or close its peer. */ });
    });
  }
  private events() {
    const s = this.state;
    this.observations.events((tag, ...data) => this.push(tag,...data));
    for (const c of s.corps) {
      const seat = c.seat, a = s.accounts[seat];
      if (a.nextFill !== this.fills[seat]) {
        for (const f of a.fills) if (f.id >= this.fills[seat])
          this.push('fill', seat, f.order, +(f.side === 'buy'), f.good, f.station, f.qty, f.price);
        this.fills[seat] = a.nextFill;
      }
      if (c.nextNotice !== this.notices[seat]) {
        for (const n of c.notices) if (n.id >= this.notices[seat] && alerts.has(n.code))
          this.push('notice', seat, n.code, n.ship ?? -1, n.good ?? -1, n.n ?? 0, n.price ?? n.order?.hit ?? 0, n.order?.id ?? -1);
        this.notices[seat] = c.nextNotice;
      }
    }
    if (s.result) this.changed('result', 'end', s.result.reason, s.result.winners);
    else this.changes.delete('result');
  }
  private sample() {
    const s = this.state;
    this.observations.sample((key,tag,...data) => this.changed(key,tag,...data), (tag,...data) => this.push(tag,...data));
    for (const c of s.corps) {
      const a = s.accounts[c.seat], t = c.tally, p = s.colony?.people.tallies[c.seat];
      this.changed('cash' + c.seat, 'economy', c.seat, a.cash, a.cashHeld, a.incoming, c.transfers.length,
        t ? sum(t.gathered) : 0, t ? sum(t.made) : 0, t ? sum(t.bought) : 0, t ? sum(t.sold) : 0,
        t?.taken ?? 0, p?.delivered ?? 0, p?.fares ?? 0);
    }
    for (const h of s.hulls) {
      const w = h.route[0], path = w?.course;
      if (!w) continue;
      this.changed('ship' + h.id, 'course', h.owner, h.id, ['move','mine','depot','attack'].indexOf(w.kind),
        w.target ?? -1, Math.round(w.x), Math.round(w.y), Math.round(h.vx), Math.round(h.vy),
        Math.round(path?.go ?? -1), Math.round(path?.end ?? -1), +!!path?.braking, w.way?.length ?? 0);
    }
    this.events();
    if (this.count) {
      const now = performance.now();
      this.push('timing', this.count, Math.round(this.elapsed * 1000), Math.round(this.peak * 1000),
        Math.round(now - this.since), s.hulls.length);
      this.since = now;
      this.elapsed = this.peak = this.count = 0;
    }
  }
  tick(ms: number) {
    this.capture(() => {
      this.count++;
      this.elapsed += ms;
      this.peak = Math.max(this.peak, ms);
      if (this.state.tick % 50 === 0 || this.state.result) this.sample();
      else this.events();
    });
  }

  flush(): Promise<void> {
    if (this.status !== 'recording') return Promise.resolve();
    this.dirty = true;
    if (this.busy) return this.busy;
    // Collect synchronous order bursts before starting a transaction.
    const work = Promise.resolve().then(async () => {
      const id = await this.key;
      while (this.dirty && this.status === 'recording') {
        this.dirty = false;
        if (!this.first && !this.buffer) break;
        const batch: Batch = {
          header: this.header, first: this.first, previous: this.previous, writer: this.writer,
          initial: this.initial(), opening: this.map,
          text: this.buffer, tick: this.state.tick, confirmed: this.confirmed, checkpoint: this.checkpoint, last: this.sequences(), closed: this.closed,
        };
        this.first = false;
        this.buffer = this.map = '';
        this.bytes = 0;
        const row = await this.write(id, batch);
        if (row.full) this.status = 'full';
        if (batch.first) noteFailure(false);
      }
    }).catch(() => this.fail()).finally(() => {
      this.busy = undefined;
      pending.delete(work);
      if (this.dirty && this.status === 'recording') void this.flush();
    });
    this.busy = work;
    pending.add(work);
    return work;
  }
  stop() {
    if (this.closed) return;
    observeRivals(this.state);
    observeHealth(this.state);
    this.capture(() => { this.sample(); this.push('close'); });
    this.closed = true;
    void this.flush();
  }
}
