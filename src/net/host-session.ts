import type { Player, SessionGame } from '../games/contract';
import type { WireMode } from '../modem/params';
import type { Link } from './link';
import { type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
import { commonMode, PeerRate } from './rate-control';
import { channelForSlot, encodeStart, SessionBase, type SessionOptions } from './session-base';

interface ClientInfo {
  rate: PeerRate | null;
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
  private control: { p: Packet; channel: number; mode: WireMode }[] = [];
  private pumping = false;
  private pseq = 0;

  constructor(link: Link, game: SessionGame, o: SessionOptions & { maxPlayers: number }) {
    super(link, game, o);
    this.maxPlayers = o.maxPlayers;
  }

  private get clientChannels(): number[] {
    if (this.link.numChannels === 1) return [0];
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
    if (!this.lobbyOpen || this.started) return;
    const players = this.lobbyPlayers.sort((a, b) => a.slot - b.slot);
    const data = encodeStart(players, config);
    if (logPacketSize([{ data }]) > this.link.mtu) throw new Error('Roster and game configuration exceed the frame size.');
    this.lobbyOpen = false;
    this.append(SLOT_SYSTEM, 0, data);
  }

  /** Host's own move. Returns 0 if accepted, else the reject code. */
  submit(data: Uint8Array): number {
    if (!this.started || logPacketSize([{ data }]) > this.link.mtu) return 255;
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

  protected onPacket(p: Packet, _channel: number, mode: WireMode) {
    if (p.type === T.Join) {
      if (p.gameId !== this.gameId) return;
      let c = [...this.clients.values()].find((x) => x.nonce === p.nonce);
      if (!c && this.lobbyOpen && this.clients.size < this.maxPlayers - 1) {
        let slot = 1;
        while (this.clients.has(slot)) slot++;
        c = { rate: null, slot, name: p.name || `Player ${slot}`, nonce: p.nonce, acked: -1, assumed: -1, lastPseq: -1, misses: 0, lost: false };
        this.clients.set(slot, c);
        this.debug(`${c.name} joined as slot ${slot}`);
        this.changed();
      }
      if (c) {
        c.lost = false;
        c.rate = p.adaptive || mode !== 'legacy' ? c.rate ?? new PeerRate() : null;
      }
      this.control.push({
        p: { type: T.Welcome, session: this.sessionId, src: SRC_HOST, nonce: p.nonce, slot: c ? c.slot : SRC_NONE, gameId: this.gameId, logLen: this.log.length, adaptive: true },
        channel: 0, mode: mode === 'legacy' ? 'legacy' : 'bpsk',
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
          const code = this.started && logPacketSize([p]) <= this.link.mtu ? this.game.validate(c.slot, p.data) : 255;
          if (code) {
            this.control.push({ p: { type: T.Reject, session: this.sessionId, src: SRC_HOST, pseq: p.pseq, code, target: c.slot }, channel: 0, mode: c.rate ? 'bpsk' : 'legacy' });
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
    if (this.closed) return;
    this.notifier.notify();
    if (!this.pumping) void this.pump().catch(e => this.setStatus(e instanceof Error ? e.message : 'Could not send the game update.'));
  }

  private lagging(): ClientInfo[] {
    const last = this.log.length - 1;
    return [...this.clients.values()].filter((c) => !c.lost && c.assumed < last);
  }

  private async pump() {
    this.pumping = true;
    try {
      while (!this.closed) {
        const ctl = this.control.shift();
        if (ctl) {
          await this.send(ctl.p, ctl.channel, this.clientChannels, ctl.mode);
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
        const members = [...this.clients.values()].filter(c => !c.lost);
        const mode = commonMode(members.map(c => c.rate?.next ?? 'legacy'));
        const awaiting = lag.filter(c => c.assumed < end && c.assumed >= from - 1);
        await this.send({ type: T.Log, session: this.sessionId, src: SRC_HOST, hash, entries }, 0, this.clientChannels, mode);
        this.sentUpTo = Math.max(this.sentUpTo, end);
        // wait for ACKs from everyone still behind `end`
        const shared = Math.max(1, ...this.clientChannels.map(ch => members.filter(c => channelForSlot(c.slot, this.link.numChannels) === ch).length));
        const window = 1000 + shared * (this.airtime(6, 'bpsk') + 800);
        const deadline = this.clock.now() + window;
        const waitingFor = () => this.lagging().filter((c) => c.assumed < end && c.assumed >= from - 1);
        while (!this.closed && waitingFor().length && this.clock.now() < deadline && !this.control.length)
          await this.notifier.wait(deadline - this.clock.now());
        if (this.closed) return;
        if (this.control.length) continue;
        for (const c of awaiting) c.rate?.observe(mode, c.acked >= end ? 1 : 0);
        for (const c of waitingFor()) {
          c.misses++;
          this.debug(`no ack from ${c.name} (${c.misses})`);
          if (c.misses >= 5) {
            c.lost = true;
            this.setStatus(`Lost contact with ${c.name}. Move phones closer. Their phone can request an update.`);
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
