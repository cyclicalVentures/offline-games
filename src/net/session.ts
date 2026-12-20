/**
 * Game-agnostic session layer: lobby/join, and a host-authoritative replicated
 * event log delivered reliably and in order to every device over a lossy,
 * half-duplex, multi-channel Link.
 *
 * Topology: star. Host transmits on channel 0; each client transmits on its own
 * channel (FDMA), so clients never collide with each other.
 *
 * Reliability:
 *  - Client -> host: PROPOSE is retried until the host's LOG broadcast echoes it
 *    (the broadcast is the implicit ACK) or a REJECT arrives.
 *  - Host -> clients: LOG broadcasts are retried until every client that did not
 *    propose the entry ACKs it. Clients report their contiguous index so the
 *    host resends exactly what is missing.
 *  - Every LOG carries the state hash after its last entry; a client that
 *    disagrees resets and replays the log from the start (desync recovery).
 */
import { Clock, Link, Notifier, realClock } from './link';
import { decodePacket, encodePacket, LogEntry, NO_INDEX, Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';

export interface Player {
  slot: number;
  name: string;
}

/** The game plugs in here. Must be deterministic: same entries => same state on every device. */
export interface SessionGame {
  /** Clear state back to before entry 0. */
  reset(): void;
  /** First committed entry: roster and game config. */
  start(players: Player[], config: Uint8Array): void;
  /** Host only: 0 if the event is legal for this player right now, else a reject code. */
  validate(slot: number, data: Uint8Array): number;
  /** Apply a committed event. */
  apply(slot: number, data: Uint8Array): void;
  /** Hash of the current state, for desync detection. */
  hash(): number;
}

export interface SessionOptions {
  gameId: number;
  name: string;
  clock?: Clock;
  /** Logs protocol events (for the debug drawer). */
  debug?: (msg: string) => void;
}

const SYS_START = 1;
const enc = new TextEncoder();
const dec = new TextDecoder();

function encodeStart(players: Player[], config: Uint8Array): Uint8Array {
  const parts: number[] = [SYS_START, players.length];
  for (const p of players) {
    const n = enc.encode(p.name).subarray(0, 16);
    parts.push(p.slot, n.length, ...n);
  }
  parts.push(config.length, ...config);
  return Uint8Array.from(parts);
}

function decodeStart(d: Uint8Array): { players: Player[]; config: Uint8Array } {
  let i = 1;
  const n = d[i++];
  const players: Player[] = [];
  for (let k = 0; k < n; k++) {
    const slot = d[i++];
    const len = d[i++];
    players.push({ slot, name: dec.decode(d.subarray(i, i + len)) });
    i += len;
  }
  const clen = d[i++];
  return { players, config: d.slice(i, i + clen) };
}

/** Channel a client transmits on. */
export function channelForSlot(slot: number, numChannels: number): number {
  return 1 + ((slot - 1) % Math.max(1, numChannels - 1));
}

const rand16 = () => 1 + Math.floor(Math.random() * 0xfffe);

abstract class SessionBase {
  readonly link: Link;
  readonly game: SessionGame;
  readonly gameId: number;
  readonly clock: Clock;
  readonly name: string;
  sessionId = 0;
  slot = -1;
  players: Player[] = [];
  log: LogEntry[] = [];
  /** Human-readable status for the UI. */
  status = '';
  transmitting = false;
  onChange: (() => void) | null = null;
  protected notifier: Notifier;
  protected debug: (m: string) => void;
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(link: Link, game: SessionGame, o: SessionOptions) {
    this.link = link;
    this.game = game;
    this.gameId = o.gameId;
    this.name = o.name;
    this.clock = o.clock ?? realClock;
    this.debug = o.debug ?? (() => undefined);
    this.notifier = new Notifier(this.clock);
    link.onFrame = (f, ch) => {
      const p = decodePacket(f);
      if (p) this.onPacket(p, ch);
    };
  }

  get started(): boolean {
    return this.log.length > 0;
  }

  protected setStatus(s: string) {
    if (s !== this.status) {
      this.status = s;
      this.changed();
    }
  }

  protected changed() {
    this.onChange?.();
  }

  protected abstract onPacket(p: Packet, channel: number): void;

  protected applyEntry(e: LogEntry) {
    if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_START) {
      const s = decodeStart(e.data);
      this.players = s.players;
      this.game.start(s.players, s.config);
    } else {
      this.game.apply(e.slot, e.data);
    }
    this.log.push(e);
  }

  /** Wait until none of the channels are busy, then a short random backoff. */
  protected async carrierSense(channels: number[], maxMs = 8000) {
    const t0 = this.clock.now();
    for (;;) {
      while (channels.some((c) => this.link.isBusy(c)) && this.clock.now() - t0 < maxMs) await this.clock.sleep(80);
      await this.clock.sleep(40 + Math.random() * 160);
      if (!channels.some((c) => this.link.isBusy(c)) || this.clock.now() - t0 >= maxMs) return;
    }
  }

  /** Serialised transmit with carrier sense. */
  protected send(p: Packet, channel: number, sense: number[]): Promise<void> {
    const job = this.txChain.then(async () => {
      await this.carrierSense(sense);
      const bytes = encodePacket(p);
      this.transmitting = true;
      this.changed();
      this.debug(`TX ch${channel} ${T[p.type]} ${bytes.length}B`);
      try {
        await this.link.send(bytes, channel);
      } finally {
        this.transmitting = false;
        this.changed();
      }
    });
    this.txChain = job.catch(() => undefined);
    return job;
  }

  protected airtime(bytes: number) {
    return this.link.airtimeMs(bytes);
  }
}

// ---------------------------------------------------------------- host

interface ClientInfo {
  slot: number;
  name: string;
  nonce: number;
  /** Highest contiguous log index this client has confirmed (-1 = none). */
  acked: number;
  /** Highest index we assume they have (>= acked; includes their own just-committed proposal). */
  assumed: number;
  lastPseq: number;
  misses: number;
  lost: boolean;
}

export class HostSession extends SessionBase {
  readonly maxPlayers: number;
  clients = new Map<number, ClientInfo>();
  lobbyOpen = false;
  private hashes: number[] = [];
  /** Highest log index broadcast at least once. */
  private sentUpTo = -1;
  private control: { p: Packet; channel: number }[] = [];
  private pumping = false;
  private pseq = 0;

  constructor(link: Link, game: SessionGame, o: SessionOptions & { maxPlayers: number }) {
    super(link, game, o);
    this.maxPlayers = o.maxPlayers;
  }

  private get clientChannels(): number[] {
    return Array.from({ length: this.link.numChannels - 1 }, (_, i) => i + 1);
  }

  openLobby() {
    this.sessionId = 1 + Math.floor(Math.random() * 4094);
    this.slot = SRC_HOST;
    this.players = [{ slot: 0, name: this.name }];
    this.lobbyOpen = true;
    this.link.listen(this.clientChannels);
    this.setStatus('Waiting for players to join…');
  }

  get lobbyPlayers(): Player[] {
    return [{ slot: 0, name: this.name }, ...[...this.clients.values()].map((c) => ({ slot: c.slot, name: c.name }))];
  }

  /** Close the lobby and commit the START entry (roster + config). */
  startGame(config: Uint8Array = new Uint8Array(0)) {
    this.lobbyOpen = false;
    const players = this.lobbyPlayers.sort((a, b) => a.slot - b.slot);
    this.append(SLOT_SYSTEM, 0, encodeStart(players, config));
  }

  /** Host's own move. Returns 0 if accepted, else the reject code. */
  submit(data: Uint8Array): number {
    const code = this.game.validate(SRC_HOST, data);
    if (code) return code;
    this.pseq = (this.pseq + 1) & 0xff;
    this.append(SRC_HOST, this.pseq, data);
    return 0;
  }

  private append(slot: number, pseq: number, data: Uint8Array) {
    const e: LogEntry = { index: this.log.length, slot, pseq, data };
    this.applyEntry(e);
    this.hashes.push(this.game.hash());
    const c = this.clients.get(slot);
    // the proposer will retry its PROPOSE if it misses the broadcast, so don't wait for its ACK
    if (c && c.assumed === e.index - 1) c.assumed = e.index;
    this.changed();
    this.kick();
  }

  protected onPacket(p: Packet) {
    if (p.type === T.Join) {
      if (p.gameId !== this.gameId) return;
      let c = [...this.clients.values()].find((x) => x.nonce === p.nonce);
      if (!c && this.lobbyOpen && this.clients.size < this.maxPlayers - 1) {
        let slot = 1;
        while (this.clients.has(slot)) slot++;
        c = { slot, name: p.name || `Player ${slot}`, nonce: p.nonce, acked: -1, assumed: -1, lastPseq: -1, misses: 0, lost: false };
        this.clients.set(slot, c);
        this.debug(`${c.name} joined as slot ${slot}`);
        this.changed();
      }
      if (c) c.lost = false;
      this.control.push({
        p: { type: T.Welcome, session: this.sessionId, src: SRC_HOST, nonce: p.nonce, slot: c ? c.slot : SRC_NONE, gameId: this.gameId, logLen: this.log.length },
        channel: 0,
      });
      this.kick();
      return;
    }
    if (p.session !== this.sessionId) return;
    const c = this.clients.get(p.src);
    if (!c) return;
    if (c.lost) {
      c.lost = false;
      this.setStatus(`${c.name} is back`);
    }
    c.misses = 0;
    switch (p.type) {
      case T.Propose: {
        // the client's own report of what it has is authoritative
        c.acked = c.assumed = Math.min(p.have === NO_INDEX ? -1 : p.have, this.log.length - 1);
        if (p.pseq === c.lastPseq) {
          // duplicate: they missed our broadcast; the pump resends from c.acked+1
          this.debug(`dup propose from ${c.name}`);
        } else {
          const code = this.started ? this.game.validate(c.slot, p.data) : 255;
          if (code) {
            this.control.push({ p: { type: T.Reject, session: this.sessionId, src: SRC_HOST, pseq: p.pseq, code }, channel: 0 });
          } else {
            c.lastPseq = p.pseq;
            this.append(c.slot, p.pseq, p.data);
            return;
          }
        }
        break;
      }
      case T.Ack:
        c.acked = Math.max(c.acked, Math.min(p.have === NO_INDEX ? -1 : p.have, this.log.length - 1));
        c.assumed = Math.max(c.assumed, c.acked);
        break;
      case T.SyncReq:
        c.acked = c.assumed = p.have === NO_INDEX ? -1 : Math.min(p.have, this.log.length - 1);
        break;
      default:
        return;
    }
    this.notifier.notify();
    this.kick();
  }

  private kick() {
    this.notifier.notify();
    if (!this.pumping) void this.pump();
  }

  private lagging(): ClientInfo[] {
    const last = this.log.length - 1;
    return [...this.clients.values()].filter((c) => !c.lost && c.assumed < last);
  }

  private async pump() {
    this.pumping = true;
    try {
      for (;;) {
        const ctl = this.control.shift();
        if (ctl) {
          await this.send(ctl.p, ctl.channel, this.clientChannels);
          continue;
        }
        const lag = this.lagging();
        const unsent = this.sentUpTo < this.log.length - 1;
        if (!lag.length && !unsent) break;
        const from = Math.min(this.sentUpTo, ...lag.map((c) => c.assumed)) + 1;
        const entries: LogEntry[] = [];
        let size = 3 + 4 + 1 + 2;
        for (let i = from; i < this.log.length; i++) {
          const add = 3 + this.log[i].data.length;
          if (size + add > this.link.mtu || entries.length >= 255) break;
          entries.push(this.log[i]);
          size += add;
        }
        const end = entries[entries.length - 1].index;
        const hash = this.hashes[end];
        await this.send({ type: T.Log, session: this.sessionId, src: SRC_HOST, hash, entries }, 0, this.clientChannels);
        this.sentUpTo = Math.max(this.sentUpTo, end);
        // wait for ACKs from everyone still behind `end`
        const window = 400 + this.airtime(6) + 900;
        const deadline = this.clock.now() + window;
        const waitingFor = () => this.lagging().filter((c) => c.assumed < end && c.assumed >= from - 1);
        while (waitingFor().length && this.clock.now() < deadline && !this.control.length)
          await this.notifier.wait(deadline - this.clock.now());
        if (this.control.length) continue;
        for (const c of waitingFor()) {
          c.misses++;
          this.debug(`no ack from ${c.name} (${c.misses})`);
          if (c.misses >= 5) {
            c.lost = true;
            this.setStatus(`Lost contact with ${c.name}. Move phones closer; they can tap Resync.`);
          } else {
            this.setStatus(`Resending to ${c.name}…`);
          }
        }
        if (!this.lagging().length) this.setStatus('');
      }
    } finally {
      this.pumping = false;
    }
  }
}

// ---------------------------------------------------------------- client

export type SubmitResult = { ok: true } | { ok: false; reason: 'rejected'; code: number } | { ok: false; reason: 'timeout' };

export class ClientSession extends SessionBase {
  nonce = 0;
  joinState: 'idle' | 'joining' | 'joined' | 'full' | 'failed' = 'idle';
  /** Highest contiguous index applied. */
  have = -1;
  private pending = new Map<number, LogEntry>();
  private pseq = 0;
  private outstanding: { pseq: number; result: SubmitResult | null } | null = null;
  private hostLogLen = 0;

  get myChannel(): number {
    return channelForSlot(this.slot, this.link.numChannels);
  }

  /** Join a hosted game. Pass a saved nonce to rejoin the same slot after a reload. */
  async join(nonce = rand16()): Promise<boolean> {
    this.nonce = nonce;
    this.joinState = 'joining';
    this.link.listen([0]);
    this.setStatus('Calling the host…');
    for (let attempt = 0; attempt < 8 && this.joinState === 'joining'; attempt++) {
      await this.send(
        { type: T.Join, session: 0, src: SRC_NONE, nonce: this.nonce, gameId: this.gameId, name: this.name },
        1,
        [0, 1],
      );
      const deadline = this.clock.now() + this.airtime(8) + 1500;
      while (this.joinState === 'joining' && this.clock.now() < deadline) await this.notifier.wait(deadline - this.clock.now());
      if (this.joinState === 'joining') {
        this.setStatus(`No answer from host, retrying (${attempt + 1})…`);
        await this.clock.sleep(300 + Math.random() * 1200);
      }
    }
    if (this.joinState === 'joining') {
      this.joinState = 'failed';
      this.setStatus('Could not reach a host. Is the host phone in "Host" mode and nearby?');
      return false;
    }
    if (this.joinState === 'full') {
      this.setStatus('That game is full or already started.');
      return false;
    }
    this.setStatus(this.hostLogLen > 0 ? 'Catching up…' : 'Joined! Waiting for host to start…');
    if (this.hostLogLen > this.have + 1) void this.requestSync();
    return true;
  }

  /** Ask the host to resend everything after what we have. */
  requestSync(fromScratch = false): Promise<void> {
    if (fromScratch) this.resetLocal();
    return this.send(
      { type: T.SyncReq, session: this.sessionId, src: this.slot, have: this.have < 0 ? NO_INDEX : this.have },
      this.myChannel,
      [0, this.myChannel],
    );
  }

  /** Propose an event; resolves once the host commits it (or rejects / we give up). */
  async submit(data: Uint8Array): Promise<SubmitResult> {
    if (this.outstanding) return { ok: false, reason: 'rejected', code: 254 };
    this.pseq = (this.pseq + 1) & 0xff;
    const o = { pseq: this.pseq, result: null as SubmitResult | null };
    this.outstanding = o;
    try {
      for (let attempt = 0; attempt < 8 && !o.result; attempt++) {
        if (attempt > 0) this.setStatus(`Host didn't confirm, resending (${attempt})…`);
        await this.send(
          { type: T.Propose, session: this.sessionId, src: this.slot, pseq: o.pseq, have: this.have < 0 ? NO_INDEX : this.have, data },
          this.myChannel,
          [0, this.myChannel],
        );
        const deadline = this.clock.now() + this.airtime(20 + data.length) + 2000;
        while (!o.result && this.clock.now() < deadline) await this.notifier.wait(deadline - this.clock.now());
        if (!o.result) await this.clock.sleep(200 + Math.random() * 800);
      }
      if (!o.result) {
        this.setStatus('Lost contact with host. Move closer and try again.');
        return { ok: false, reason: 'timeout' };
      }
      this.setStatus('');
      return o.result;
    } finally {
      this.outstanding = null;
    }
  }

  private resetLocal() {
    this.game.reset();
    this.log = [];
    this.have = -1;
    this.pending.clear();
    this.changed();
  }

  protected onPacket(p: Packet) {
    if (p.type === T.Welcome) {
      if (this.joinState !== 'joining' || p.nonce !== this.nonce || p.gameId !== this.gameId) return;
      if (p.slot === SRC_NONE) {
        this.joinState = 'full';
      } else {
        if (this.sessionId !== p.session) this.resetLocal();
        this.sessionId = p.session;
        this.slot = p.slot;
        this.hostLogLen = p.logLen;
        this.joinState = 'joined';
        this.debug(`welcomed as slot ${p.slot}, session ${p.session}`);
      }
      this.notifier.notify();
      this.changed();
      return;
    }
    if (this.joinState !== 'joined' || p.session !== this.sessionId || p.src !== SRC_HOST) return;
    if (p.type === T.Reject) {
      if (this.outstanding && this.outstanding.pseq === p.pseq) this.outstanding.result = { ok: false, reason: 'rejected', code: p.code };
      this.notifier.notify();
      return;
    }
    if (p.type !== T.Log || !p.entries.length) return;
    let needAck = false;
    for (const e of p.entries) {
      if (e.slot !== this.slot) needAck = true;
      if (e.index > this.have) this.pending.set(e.index, e);
      if (this.outstanding && e.slot === this.slot && e.pseq === this.outstanding.pseq) this.outstanding.result = { ok: true };
    }
    while (this.pending.has(this.have + 1)) {
      const e = this.pending.get(this.have + 1)!;
      this.pending.delete(e.index);
      this.applyEntry(e);
      this.have = e.index;
    }
    if (this.pending.size) needAck = true; // gap: tell host what we have
    const last = p.entries[p.entries.length - 1].index;
    if (this.have === last && this.game.hash() !== p.hash) {
      this.debug(`DESYNC at ${last}: ${this.game.hash().toString(16)} vs ${p.hash.toString(16)}`);
      this.setStatus('Out of sync. Re-downloading the game…');
      void this.requestSync(true);
      return;
    }
    this.changed();
    this.notifier.notify();
    if (needAck)
      void this.send({ type: T.Ack, session: this.sessionId, src: this.slot, have: this.have }, this.myChannel, [0, this.myChannel]);
  }
}
