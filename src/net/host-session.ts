import type { Player, SessionGame } from '../games/contract';
import { defaultPlayerName, newPlayerId } from '../player';
import { fnv1a } from '../games/state-hash';
import { controlFor, profileId, profileFromId, type WireMode } from '../modem/params';
import { TurnInbox, sameBytes } from '../play/turn-batch';
import type { FrameReading, Link } from './link';
import type { HostCheckpoint } from './host-checkpoint';
import { encodeName, ackBytes, indexExtraBytes, type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
import { retryChannel, sharedChannels } from './acoustic-channels';
import { commonMode, PeerRate, retryMode } from './rate-control';
import { ChannelOccupied, channelForSlot, encodeStart, SessionBase, SYS_NAME, SYS_REVEAL, type SessionOptions } from './session-base';

interface ClientInfo {
  lobbyChoice?:number;
  rate: PeerRate | null;
  downlink?: number;
  uplink?: number;
  slot: number;
  name: string;
  playerId: number;
  /** Highest contiguous log index this client has confirmed (-1 = none). */
  acked: number;
  /** Highest index we assume they have (>= acked; includes their own just-committed proposal). */
  assumed: number;
  lastPseq: number;
  receipt?: { through: number; profile: number; channel: number };
  misses: number;
  lost: boolean;
}

export class HostSession extends SessionBase {
  readonly maxPlayers: number;
  readonly hostId: number;
  clients = new Map<number, ClientInfo>();
  lobbyOpen = false;
  private hashes: number[] = [];
  /** Highest log index broadcast at least once. */
  private sentUpTo = -1;
  private control: { p: Packet; channel: number; mode: WireMode; earliest?: number; retry?: boolean }[] = [];
  private pumping = false;
  private pseq = 0;
  private inbox = new TurnInbox();
  private receipts = new Map<number, { pseq: number; turn: number; data: Uint8Array }>();
  get locked() { return this.players.filter(p => this.inbox.mask & (1 << p.slot)).map(p => p.slot); }
  get connections() {
    return [...this.clients.values()].map(c => this.quality.read(c.slot, c.name, this.clock.now(),
      c.lost ? 'lost' : c.misses ? 'retrying' : c.acked < this.log.length - 1 ? 'pending' : 'heard'));
  }

  private sealed(target: number, pseq: number, turn: number, mask: number, profile = 0, channel = 0) {
    const heard = profileFromId(profile) ??
      commonMode([...this.clients.values()].filter(c => !c.lost).map(c => c.rate?.next ?? 'bpsk'));
    this.control.push({
      channel: this.clients.get(target)?.downlink ?? 0,
      mode: controlFor(heard),
      // If the host tapped Seal alongside its guests, give their preambles time
      // to reach the receiver before announcing the host's own order.
      earliest: target === SRC_NONE ? this.clock.now() + 700 : 0,
      p: { type: T.Sealed, session: this.sessionId, src: SRC_HOST, target, pseq, turn, mask, profile, channel },
    });
    this.kick();
  }

  private stage(slot: number, data: Uint8Array, pseq: number, profile: number, channel = 0) {
    const turn = this.game.simultaneous?.turn;
    if (!this.started || !turn || !this.inbox.stage(this.game, this.players.length, slot, data)) return false;
    const mask = this.inbox.mask;
    if (slot !== SRC_HOST) this.receipts.set(slot, { pseq, turn, data:data.slice() });
    const batch = this.inbox.take(this.game, this.players.length);
    if (profile) this.sealed(slot, pseq, turn, mask, profile, channel);
    else if (!batch) this.sealed(SRC_NONE, 0, turn, mask);
    if (batch) this.append(SLOT_SYSTEM, 0, Uint8Array.of(SYS_REVEAL, ...batch));
    else this.changed();
    return true;
  }

  standIn(slot: number, data: Uint8Array) {
    if (slot === SRC_HOST || this.locked.includes(slot)) return false;
    return this.stage(slot, data, 0, 0);
  }

  constructor(link: Link, game: SessionGame, o: SessionOptions & { maxPlayers: number; playerId?: number }) {
    super(link, game, o);
    this.maxPlayers = game.requiredPlayers ?? Math.min(o.maxPlayers, game.maxPlayers ?? o.maxPlayers);
    this.hostId = o.playerId ?? newPlayerId();
  }

  checkpoint(): HostCheckpoint {
    return { gameState:this.game.checkpoint?.(),session:this.sessionId, hostId:this.hostId, gameId:this.gameId,
      clients:[...this.clients.values()].map(({ slot, name, playerId, acked }) => ({ slot, name, playerId, acked })),
      log:this.log.map(e => ({ ...e, data:[...e.data] })), sealed:this.inbox.snapshot(),
      receipts:[...this.receipts].map(([slot, r]) => ({ slot, ...r, data:[...r.data] })) };
  }

  restore(saved: HostCheckpoint) {
    if (this.started || saved.hostId !== this.hostId || saved.gameId !== this.gameId || !saved.session || !saved.log.length
      || saved.clients.length + 1 > this.maxPlayers) throw new Error('This saved table cannot be resumed.');
    this.sessionId = saved.session;
    this.slot = SRC_HOST;
    this.game.reset();
    for (const entry of saved.log) {
      if (entry.index !== this.log.length) throw new Error('The saved table has a missing reveal.');
      this.applyEntry({ ...entry, data:Uint8Array.from(entry.data) });
      this.hashes.push(this.game.hash());
    }
    if(saved.gameState!==undefined && JSON.stringify(saved.gameState)!==JSON.stringify(this.game.checkpoint?.())) throw new Error('Saved fleet and replay disagree.');
    for (const client of saved.clients) {
      const acked = Number.isInteger(client.acked) ? Math.max(-1, Math.min(client.acked!, this.log.length - 1)) : -1;
      this.clients.set(client.slot, { ...client, rate:new PeerRate(), acked,
        assumed:client.acked === undefined ? this.log.length - 2 : acked, lastPseq:-1, misses:0, lost:false });
    }
    for (const [slot, data] of saved.sealed) {
      if (!this.inbox.stage(this.game, this.players.length, slot, Uint8Array.from(data))) throw new Error('Invalid saved order.');
    }
    for (const r of saved.receipts) this.receipts.set(r.slot, { ...r, data:Uint8Array.from(r.data) });
    this.sentUpTo = this.log.length - 1;
    this.link.listen(this.clientChannels);
    this.publishName(SRC_HOST, this.name);
    this.setStatus('Your game is back. Other phones can rejoin.');
    this.announce();
  }

  announce() {
    const turn = this.game.simultaneous?.turn;
    if (this.started && turn) this.sealed(SRC_NONE, 0, turn, this.inbox.mask);
    else this.kick();
  }

  private get clientChannels(): number[] {
    if (this.lobbyOpen) return Array.from({ length: this.link.numChannels }, (_, i) => i);
    return [...new Set([...sharedChannels(this.link), ...[...this.clients.keys()].map(slot => channelForSlot(slot, this.link.numChannels))])];
  }

  openLobby() {
    this.sessionId = 1 + Math.floor(Math.random() * 4094);
    this.slot = SRC_HOST;
    this.players = [{ slot: 0, name: this.name }];
    this.lobbyOpen = true;
    this.link.listen(this.clientChannels);
    this.setStatus('Listening for other phones…');
  }

  get lobbyPlayers(): Player[] {
    if (this.started) return this.players;
    return [{ slot:0, name:this.name, lobbyChoice:this.lobbyChoice }, ...[...this.clients.values()].map(c=>({slot:c.slot,name:c.name,lobbyChoice:c.lobbyChoice}))];
  }

  private publishName(slot: number, name: string) {
    if (this.started && this.players[slot].name !== name) {
      this.append(SLOT_SYSTEM, 0, Uint8Array.of(SYS_NAME, slot, ...encodeName(name)));
    }
  }

  /** Close the lobby and commit the START entry (roster + config). */
  startGame(config: Uint8Array = new Uint8Array(0)) {
    if (!this.lobbyOpen || this.started) return;
    const players = this.lobbyPlayers.sort((a, b) => a.slot - b.slot);
    if (players.length < (this.game.minPlayers ?? 1)) return;
    if (this.game.requiredPlayers !== undefined && players.length !== this.game.requiredPlayers) return;
    const data = encodeStart(players, config);
    if (logPacketSize([{ data }]) > this.link.mtu) throw new Error('Roster and game configuration exceed the frame size.');
    this.lobbyOpen = false;
    this.link.listen(this.clientChannels);
    this.status = '';
    this.append(SLOT_SYSTEM, 0, data);
  }

  /** Host's own move. Returns 0 if accepted, else the reject code. */
  submit(data: Uint8Array): number {
    if (!this.started || logPacketSize([{ data, index:this.log.length }]) > this.link.mtu) return 255;
    if (this.game.simultaneous) return this.stage(SRC_HOST, data, 0, 0) ? 0 : 1;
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

  protected onPacket(p: Packet, channel: number, mode: WireMode, reading?: FrameReading) {
    if (p.type === T.Join) {
      if (p.gameId !== this.gameId || p.playerId === this.hostId ||
        (p.session && (p.session !== this.sessionId || p.resume?.hostId !== this.hostId))) return;
      let c = [...this.clients.values()].find((x) => x.playerId === p.playerId);
      // A host can reuse its short on-air session number in a later game.
      // The original START also identifies the seed, roster and rules.
      if (p.resume?.start !== undefined && (!this.log.length || fnv1a(this.log[0].data) !== p.resume.start)) c = undefined;
      if (!c && !p.session && this.lobbyOpen && this.clients.size < this.maxPlayers - 1) {
        let slot = 1;
        while (this.clients.has(slot)) slot++;
        c = { rate: null, slot, name: p.name || defaultPlayerName(p.playerId), playerId: p.playerId, lobbyChoice:p.lobbyChoice, acked: -1, assumed: -1, lastPseq: -1, misses: 0, lost: false };
        this.clients.set(slot, c);
        this.debug(`${c.name} joined as slot ${slot}`);
        this.changed();
      }
      const answerOn = sharedChannels(this.link).includes(channel) ? channel : 0;
      let verified: number | undefined;
      if (c) {
        if (p.resume) {
          const {have, hash} = p.resume;
          verified = have < this.hashes.length && hash === this.hashes[have] ? have : NO_INDEX;
          c.acked = c.assumed = verified === NO_INDEX ? -1 : verified;
          c.misses = 0;
        }
        c.downlink = answerOn;
        this.quality.heard(c.slot, this.clock.now(), mode, reading);
        if (this.lobbyOpen && c.lobbyChoice!==p.lobbyChoice) {
          c.lobbyChoice=p.lobbyChoice;
          this.changed();
        }
        c.lost = false;
        if (p.resume) this.changed();
        c.rate = p.adaptive || mode !== 'legacy' ? c.rate ?? new PeerRate(mode) : null;
      }
      this.control.push({
        p: { type: T.Welcome, session: this.sessionId, src: SRC_HOST, playerId: p.playerId, slot: c ? c.slot : SRC_NONE, gameId: this.gameId, logLen: this.log.length, adaptive: true, hostId: this.hostId, verified,
          seals:c && this.started && this.game.simultaneous ? { turn:this.game.simultaneous.turn, mask:this.inbox.mask } : undefined },
        channel: answerOn, mode: controlFor(mode),
      });
      if (c && p.name && c.name !== p.name) {
        c.name = p.name;
        this.publishName(c.slot, p.name);
        this.changed();
      }
      this.kick();
      return;
    }
    if (p.session !== this.sessionId) return;
    const c = this.clients.get(p.src);
    if (!c || (p.type !== T.Propose && p.type !== T.Ack && p.type !== T.SyncReq)) return;
    this.quality.heard(c.slot, this.clock.now(), mode, reading, p.type === T.Propose ? 'order' : undefined);
    if (c.lost) {
      c.lost = false;
      this.setStatus(`${c.name} is back`);
    }
    // Hearing another order proves its uplink. Only confirmation of a reveal
    // proves the downlink and resets its consecutive missed replies.
    c.uplink = channel;
    if (p.type !== T.Ack && sharedChannels(this.link).includes(channel)) c.downlink = channel;
    switch (p.type) {
      case T.Propose: {
        // the client's own report of what it has is authoritative
        if (p.have !== NO_INDEX && p.have >= this.log.length - 1) c.misses = 0;
        c.acked = c.assumed = Math.min(p.have === NO_INDEX ? -1 : p.have, this.log.length - 1);
        if (this.game.simultaneous) {
          const prev = this.receipts.get(c.slot);
          if (prev && prev.pseq === p.pseq && sameBytes(prev.data, p.data)) {
            const mask = prev.turn === this.game.simultaneous.turn ? this.inbox.mask : (1 << this.players.length) - 1;
            this.sealed(c.slot, p.pseq, prev.turn, mask, profileId(mode), channel);
          } else if (!this.stage(c.slot, p.data, p.pseq, profileId(mode), channel)) {
            this.control.push({ p:{ type:T.Reject, session:this.sessionId, src:SRC_HOST, target:c.slot, pseq:p.pseq, code:1 }, channel:c.downlink ?? 0, mode:controlFor(mode) });
          }
          break;
        }
        if (p.pseq === c.lastPseq) {
          // duplicate: they missed our broadcast; the pump resends from c.acked+1
          this.debug(`dup propose from ${c.name}`);
        } else {
          const code = this.started && logPacketSize([{ data:p.data, index:this.log.length }]) <= this.link.mtu ? this.game.validate(c.slot, p.data) : 255;
          if (code) {
            this.control.push({ p: { type: T.Reject, session: this.sessionId, src: SRC_HOST, pseq: p.pseq, code, target: c.slot }, channel: 0, mode: controlFor(mode) });
          } else {
            c.lastPseq = p.pseq;
            this.append(c.slot, p.pseq, p.data);
            return;
          }
        }
        break;
      }
      case T.Ack:
        const previousAck = c.acked;
        c.receipt = { through: p.have, profile: p.profile, channel: p.alternate ? this.link.recoveryChannel ?? 0 : 0 };
        if (!p.profile && (p.have === NO_INDEX || p.have < c.acked)) {
          // A receiver with a gap reports its actual contiguous prefix. Its
          // first explicit replay request may have collided with another ACK.
          c.acked = c.assumed = p.have === NO_INDEX ? -1 : p.have;
          c.misses = 0;
          if (c.acked !== previousAck) this.changed();
          break;
        }
        if (p.have !== NO_INDEX && p.have >= c.acked && p.profile) {
          c.downlink = c.receipt.channel;
          if (p.have >= this.log.length - 1) c.misses = 0;
        }
        c.acked = Math.max(c.acked, Math.min(p.have === NO_INDEX ? -1 : p.have, this.log.length - 1));
        c.assumed = Math.max(c.assumed, c.acked);
        if (c.acked !== previousAck) this.changed();
        break;
      case T.SyncReq:
        if (this.game.simultaneous?.turn) this.sealed(SRC_NONE, 0, this.game.simultaneous.turn, this.inbox.mask);
        c.acked = c.assumed = p.have === NO_INDEX ? -1 : Math.min(p.have, this.log.length - 1);
        c.misses = 0;
        this.changed();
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
          const p = ctl.p;
          const needed = () => {
            if (p.type !== T.Sealed) return true;
            const sameTurn = this.game.simultaneous?.turn === p.turn;
            if (p.target === SRC_NONE) return sameTurn && p.mask === this.inbox.mask;
            // A reveal confirms the exact bytes of every captain's order at
            // once. Preserve explicit feedback for guests using a fallback.
            const revealQueued = !sameTurn && this.log.length - 1 > this.sentUpTo;
            return !revealQueued || this.players.length < 3 ||
              p.channel !== channelForSlot(p.target, this.link.numChannels);
          };
          try {
            if (needed()) await this.send(p, ctl.channel, this.clientChannels, ctl.mode, ctl.earliest, needed);
          } catch (error) {
            if (!(error instanceof ChannelOccupied)) throw error;
            const other = sharedChannels(this.link).find(ch => ch !== ctl.channel);
            if (!ctl.retry && other !== undefined) this.control.unshift({ ...ctl, channel: other, retry: true });
          }
          continue;
        }
        const lag = this.lagging();
        const unsent = this.sentUpTo < this.log.length - 1;
        if (!lag.length && !unsent) break;
        const from = Math.min(this.sentUpTo, ...lag.map((c) => c.assumed)) + 1;
        const entries: LogEntry[] = [];
        let size = 3 + 4 + 1 + 2 + indexExtraBytes(from);
        for (let i = from; i < this.log.length; i++) {
          const add = 3 + this.log[i].data.length;
          if (size + add > this.link.mtu || entries.length >= 255) break;
          entries.push(this.log[i]);
          size += add;
        }
        if (!entries.length) throw new Error('Game update exceeds the frame size.');
        const end = entries[entries.length - 1].index;
        const hash = this.hashes[end];
        const awaiting = lag.filter(c => c.assumed < end && c.assumed >= from - 1);
        // After a miss, let the most delayed seat pick the frequency for this
        // replay. Other guests can already listen on both shared carriers.
        const next = awaiting.reduce<ClientInfo | undefined>((a, c) => !a || a.misses < c.misses ? c : a, undefined);
        const available = sharedChannels(this.link);
        const channel = retryChannel(next?.downlink !== undefined && available.includes(next.downlink) ? [next.downlink, ...available] : available, (next?.misses ?? 0) + 1);
        const mode = commonMode(awaiting.map(c => retryMode(c.rate?.next ?? 'legacy', c.misses + 1)));
        for (const peer of awaiting) peer.receipt = undefined;
        try { if (!await this.send({ type: T.Log, session: this.sessionId, src: SRC_HOST, hash, entries }, channel, this.clientChannels, mode, 0, () => true,
          () => awaiting.forEach(c => this.quality.sent(c.slot, 'update', channel, mode, c.misses + 1, this.link.frequencyHz?.(channel))))) return;
        } catch (error) {
          if (!(error instanceof ChannelOccupied)) throw error;
          for (const c of awaiting) {
            if (++c.misses >= 8) c.lost = true;
          }
          this.setStatus('Channel occupied. Trying another frequency…');
          // A wholly undelivered broadcast is still in the log for rejoin.
          if (awaiting.every(c => c.lost)) return;
          continue;
        }
        this.sentUpTo = Math.max(this.sentUpTo, end);
        const waitingFor = () => awaiting.filter(c => !c.lost && c.assumed < end);
        const ack = this.airtime(ackBytes(end), controlFor(mode));
        // Dedicated uplinks reply in parallel. Allow later time slots only for
        // guests that may actually need to answer on a shared carrier.
        const lastShared = Math.max(1, ...awaiting.filter(c => channel !== 0 || this.link.numChannels === 1
          || c.misses > 0 || sharedChannels(this.link).includes(c.uplink ?? -1)).map(c => c.slot));
        const quiet = ack + 780 + (lastShared - 1) * (ack + 540);
        await this.waitForFeedback(() => !waitingFor().length || !!this.control.length, quiet, quiet + 2 * ack + 700, this.clientChannels);
        if (this.closed) return;
        for (const peer of awaiting) {
          const confirmed = peer.acked >= end;
          if (!confirmed && this.control.length) continue;
          this.quality.receipt(peer.slot, confirmed);
          if (!confirmed) peer.rate?.observe(mode, 0);
          else if (peer.receipt?.through === end && peer.receipt.channel === channel && peer.receipt.profile === profileId(mode)) {
            if (awaiting.length === 1) peer.rate?.recovered(mode);
            peer.rate?.observe(mode, 1);
          }
        }
        if (this.control.length) continue;
        for (const c of waitingFor()) {
          c.misses++;
          this.debug(`no ack from ${c.name} (${c.misses})`);
          if (c.misses >= 8) {
            c.lost = true;
            this.setStatus(`Lost contact with ${c.name}. Move phones closer. Their phone can request an update.`);
          } else {
            this.setStatus(`No reply from ${c.name}. Retrying the round update…`);
          }
        }
        if (!this.lagging().length) this.setStatus('');
      }
    } finally {
      this.pumping = false;
    }
  }
}
