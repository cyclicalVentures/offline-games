import { controlFor, profileBaud, profileFromId, profileId, type WireMode } from '../modem/params';
import { retryChannel, sharedChannels } from './acoustic-channels';
import { newPlayerId } from '../player';
import type { FrameReading } from './link';
import type { PeerConnection } from '../play/room';
import { readBatch, sameBytes } from '../play/turn-batch';
import { type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
import { PeerRate, retryMode, transferWithFeedback } from './rate-control';
import { ChannelOccupied, channelForSlot, SessionBase, SYS_REVEAL } from './session-base';

export type SubmitResult = { ok: true } | { ok: false; reason: 'rejected'; code: number } | { ok: false; reason: 'timeout' };

const waitingForHost = 'Waiting for the host to start…';
const replaying = 'Out of sync. Asking the host to replay the rounds.';
interface PendingProposal {
  pseq: number;
  turn: number;
  after: number;
  data: Uint8Array;
  heard: { channel: number; mode: WireMode } | null;
  result: SubmitResult | null;
}

export class ClientSession extends SessionBase {
  playerId = 0;
  joinState: 'idle' | 'joining' | 'joined' | 'full' | 'failed' = 'idle';
  /** Highest contiguous index applied. */
  have = -1;
  private seals = { turn:0, mask:0 };
  get locked() {
    if (this.seals.turn !== this.game.simultaneous?.turn) return [];
    return this.players.filter(p => this.seals.mask & (1 << p.slot)).map(p => p.slot);
  }
  private pending = new Map<number, LogEntry>();
  private pseq = 0;
  private outstanding: PendingProposal | null = null;
  private hostLogLen = 0;
  private hostContact: PeerConnection['status'] = 'heard';
  get connections() {
    if (this.joinState !== 'joined') return [];
    return [this.quality.read(SRC_HOST, this.players[SRC_HOST]?.name ?? 'Host', this.clock.now(), this.hostContact)];
  }
  private slotsOpenAt = 0;
  private ackSequence = 0;
  private lastAckThrough = -1;
  private hostChannel = 0;
  private syncAttempts = 0;
  private preferredChannel: number | null = null;
  private readonly rates = new Map<number, PeerRate>();
  private get guestCount() { return Math.max(1, this.players.length - 1); }
  private ackMode: WireMode = 'bpsk';
  private get receiptSlotMs() { return this.airtime(5, this.ackMode) + 540; }

  private seatsOn(channel: number) {
    return this.players.filter(p => p.slot > 0 && (sharedChannels(this.link).includes(channel) || channelForSlot(p.slot, this.link.numChannels) === channel));
  }

  /** A dedicated uplink can transmit as soon as the host is quiet. Seats sharing
   * a carrier take turns measured from a host broadcast, including on fallback. */
  private async sendProposal(packet: Packet, channel: number, mode: WireMode, retry: boolean, complete: () => boolean, onAir: () => void): Promise<boolean> {
    const seats = this.seatsOn(channel);
    if (seats.length <= 1) return this.send(packet, channel, sharedChannels(this.link), mode, 0, () => !complete(), onAir);
    const slotMs = this.airtime(packet.type === T.Propose ? 7 + packet.data.length : 12, mode)
      + this.airtime(7, controlFor(mode)) + 850;
    // A peer can miss the timing anchor that its neighbor heard. Vary a retry's
    // phase so two unsynchronized seats cannot collide at the same point forever.
    const phase = retry ? Math.random() * slotMs : 0;
    const start = seats.findIndex(p => p.slot === this.slot) * slotMs;
    const cycle = seats.length * slotMs;
    while (!this.closed && !complete()) {
      const anchor = this.slotsOpenAt;
      const elapsed = this.clock.now() - anchor - phase;
      const offset = elapsed < 0 ? elapsed : elapsed % cycle;
      const wait = offset < start ? start - offset : offset > start + 280 ? cycle + start - offset : 0;
      if (wait > 0) { await this.notifier.wait(wait); continue; }
      const latest = this.clock.now() - offset + start + 650;
      if (await this.send(packet, channel, sharedChannels(this.link), mode, 0, () => anchor === this.slotsOpenAt && this.clock.now() <= latest && !complete(), onAir)) return true;
    }
    return false;
  }
  private proposalChannel(attempt: number) {
    const assigned = this.myChannel;
    const shared = sharedChannels(this.link);
    return retryChannel([this.preferredChannel ?? assigned, ...shared.slice().reverse(), assigned], attempt);
  }

  private modeFor(channel: number): WireMode {
    const limit = this.link.uplinkBaudLimit?.(channel, this.guestCount) ?? 600;
    return this.rates.get(channel)?.nextWithin(limit) ?? 'legacy';
  }

  get myChannel(): number {
    const channel = channelForSlot(this.slot, this.link.numChannels);
    return this.link.supportsChannel?.(channel) === false ? 0 : channel;
  }

  /** Join a hosted game. Pass a saved player ID to rejoin the same slot after a reload. */
  async join(playerId = newPlayerId()): Promise<boolean> {
    this.playerId = playerId;
    this.joinState = 'joining';
    this.link.listen(sharedChannels(this.link));
    this.setStatus('Calling the host…');
    for (let attempt = 0; attempt < 8 && !this.closed && this.joinState === 'joining'; attempt++) {
      const mode = retryMode('bpsk', attempt === 0 ? 1 : attempt + 2);
      // Unseated phones may call at the same instant without hearing one another.
      // Spread discovery across the band and retry on the known table carrier.
      const lanes = this.link.numChannels - 1;
      const candidate = lanes ? 1 + (playerId % lanes) : 0;
      const initial = this.link.supportsChannel?.(candidate) === false ? 0 : candidate;
      const channel = retryChannel([initial, ...sharedChannels(this.link).reverse()], attempt + 1);
      try { await this.send(
        { type: T.Join, session: 0, src: SRC_NONE, playerId: this.playerId, gameId: this.gameId, name: this.name, adaptive: true, lobbyChoice:this.lobbyChoice },
        channel, sharedChannels(this.link), mode, 0, () => this.joinState === 'joining',
      ); } catch (error) { if (error instanceof ChannelOccupied) continue; throw error; }
      const reply = this.airtime(14, controlFor(mode)) + 780;
      await this.waitForFeedback(() => this.joinState !== 'joining', reply, reply * Math.max(2, lanes), sharedChannels(this.link));
      if (this.closed) return false;
      if (this.joinState === 'joining') this.setStatus('No reply. Trying another signal…');
    }
    if (this.joinState === 'joining') {
      this.joinState = 'failed';
      this.setStatus('No reply. Move closer and check that the other phone is hosting.');
      return false;
    }
    if (this.joinState === 'full') {
      this.setStatus('That game is full or already started.');
      return false;
    }
    this.setStatus(this.have + 1 < this.hostLogLen ? 'Catching up…' : this.started ? '' : waitingForHost);
    if (this.hostLogLen > this.have + 1) void this.requestSync();
    return true;
  }

  /** Ask the host to resend everything after what we have. */
  requestSync(fromScratch = false): Promise<void> {
    if (fromScratch) this.resetLocal();
    return this.send(
      { type: T.SyncReq, session: this.sessionId, src: this.slot, have: this.have < 0 ? NO_INDEX : this.have },
      retryChannel([this.hostChannel, ...sharedChannels(this.link)], ++this.syncAttempts),
      sharedChannels(this.link), controlFor(retryMode(this.modeFor(this.hostChannel), this.syncAttempts)),
    ).then(() => {});
  }

  /** Propose an event; resolves once the host commits it (or rejects / we give up). */
  async submit(data: Uint8Array): Promise<SubmitResult> {
    if (this.outstanding || !this.started || this.have + 1 < this.hostLogLen || logPacketSize([{ data }]) > this.link.mtu)
      return { ok: false, reason: 'rejected', code: 254 };
    this.pseq = (this.pseq + 1) & 0xff;
    const o: PendingProposal = { pseq: this.pseq, turn:this.game.simultaneous?.turn ?? 0,
      heard:null, after:this.have, data:data.slice(), result:null };
    this.outstanding = o;
    const tried = new Map<number, Set<WireMode>>();
    let channel = this.myChannel;
    try {
      await transferWithFeedback<SubmitResult>({
        mode: attempt => {
          channel = this.proposalChannel(attempt);
          return retryMode(this.modeFor(channel), attempt);
        },
        attempts: 8, active: () => !this.closed,
        observe: (mode, delivered) => this.rates.get(delivered && o.heard ? o.heard.channel : channel)?.observe(mode, delivered),
        send: async (mode, attempt) => {
          // A late receipt may finish the order before its retry gets on air.
          // submit() still returns that result without counting another send.
          if (o.result) return false;
          this.hostContact = attempt === 1 ? 'pending' : 'retrying';
          const retry = tried.has(channel);
          if (!retry) tried.set(channel, new Set());
          tried.get(channel)!.add(mode);
          if (attempt > 1) this.setStatus(`No reply. Retrying on channel ${channel + 1} at ${profileBaud(mode)} baud (attempt ${attempt}).`);
          try { return await this.sendProposal({ type: T.Propose, session: this.sessionId, src: this.slot, pseq: o.pseq,
            have: this.have < 0 ? NO_INDEX : this.have, data: o.data }, channel, mode, retry, () => !!o.result,
            () => this.quality.sent(SRC_HOST, 'order', channel, mode, attempt, this.link.frequencyHz?.(channel)));
          } catch (error) { if (error instanceof ChannelOccupied) return 'busy'; throw error; }
        },
        receipt: async mode => {
          // Several orders may arrive together. The half-duplex host sends its
          // individual receipts in sequence on the table carrier.
          const reply = this.airtime(7, controlFor(mode)) + 730;
          const busyBudget = reply + this.guestCount * (this.airtime(7, 'bpsk-75') + 700);
          await this.waitForFeedback(() => !!o.result, reply, busyBudget, sharedChannels(this.link));
          // A targeted receipt names the channel and profile it decoded. A
          // matching reveal alone identifies a rate only on an unambiguous attempt.
          const heard = o.heard;
          let confirmed: WireMode | null = null;
          if (heard && tried.get(heard.channel)?.has(heard.mode)) {
            this.preferredChannel = heard.channel;
            this.rates.get(heard.channel)?.recovered(heard.mode);
            confirmed = heard.mode;
          } else if (!heard && tried.size === 1 && tried.get(channel)?.size === 1) confirmed = mode;
          if (!this.closed) this.quality.receipt(SRC_HOST, !!o.result);
          return o.result ? { value: o.result, mode: confirmed } : null;
        },
      });
      if (!o.result) {
        this.hostContact = 'lost';
        this.setStatus('Lost contact with host. Move closer and try again.');
        return { ok: false, reason: 'timeout' };
      }
      this.hostContact = 'heard';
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
    this.lastAckThrough = -1;
    this.ackSequence++;
    this.pending.clear();
    this.changed();
  }

  protected onPacket(p: Packet, receivedChannel: number, mode: WireMode, reading?: FrameReading) {
    if (p.type === T.Welcome) {
      if (this.joinState !== 'joining' || p.src !== SRC_HOST || p.playerId !== this.playerId || p.gameId !== this.gameId) return;
      if (p.slot === SRC_NONE) {
        this.joinState = 'full';
      } else {
        if (this.sessionId !== p.session) {
          this.resetLocal();
          this.quality.clear();
        }
        this.hostContact = 'heard';
        this.quality.heard(SRC_HOST, this.clock.now(), mode, reading);
        this.slot = p.slot;
        this.hostChannel = receivedChannel;
        this.rates.clear();
        this.preferredChannel = receivedChannel || null;
        if (p.adaptive || mode !== 'legacy') {
          for (const ch of new Set([...sharedChannels(this.link), this.myChannel])) this.rates.set(ch, new PeerRate(mode));
        }
        this.seals = p.seals ?? { turn:0, mask:0 };
        this.sessionId = p.session;
        this.hostLogLen = p.logLen;
        this.joinState = 'joined';
        this.debug(`welcomed as slot ${p.slot}, session ${p.session}`);
      }
      this.notifier.notify();
      this.changed();
      return;
    }
    if (this.joinState !== 'joined' || p.session !== this.sessionId || p.src !== SRC_HOST) return;
    if (p.type !== T.Sealed && p.type !== T.Log && p.type !== T.Reject) return;
    this.hostChannel = receivedChannel;
    if (p.type === T.Log) this.syncAttempts = 0;
    this.quality.heard(SRC_HOST, this.clock.now(), mode, reading, p.type === T.Log ? 'update' : undefined);
    if (this.hostContact === 'lost') this.hostContact = 'heard';
    if (p.type === T.Sealed && this.game.simultaneous) {
      if (p.turn === this.game.simultaneous.turn) this.slotsOpenAt = this.clock.now() + 500;
      if (p.turn > this.seals.turn) this.seals = { turn:p.turn, mask:p.mask };
      else if (p.turn === this.seals.turn) this.seals.mask |= p.mask;
      const order = this.outstanding;
      if (p.target === this.slot && order && order.pseq === p.pseq && order.turn === p.turn && (p.mask & (1 << this.slot))) {
        const heardMode = profileFromId(p.profile);
        if (heardMode) order.heard = { channel:p.channel, mode:heardMode };
        order.result = { ok:true };
      }
      this.changed();
      this.notifier.notify();
      return;
    }
    if (p.type === T.Reject) {
      if (p.target !== undefined && p.target !== this.slot) return;
      if (this.outstanding && this.outstanding.pseq === p.pseq) this.outstanding.result = { ok: false, reason: 'rejected', code: p.code };
      this.notifier.notify();
      return;
    }
    if (p.type !== T.Log || !p.entries.length) return;
    let needAck = false;
    for (const e of p.entries) {
      if (e.slot !== this.slot) needAck = true;
      if (e.index > this.have) this.pending.set(e.index, e);

    }
    while (this.pending.has(this.have + 1)) {
      const e = this.pending.get(this.have + 1)!;
      this.pending.delete(e.index);
      if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_REVEAL && this.game.simultaneous && this.outstanding?.turn === e.data[1]) {
        const inputs = readBatch(e.data.subarray(1), this.players.length, this.game.simultaneous.inputBytes);
        if (sameBytes(inputs[this.slot], this.outstanding.data)) this.outstanding.result = { ok:true };
      }
      this.applyEntry(e);
      this.have = e.index;
      if (e.slot === this.slot) {
        const proposal = this.outstanding;
        if (!proposal) this.pseq = e.pseq; // Recover the proposal sequence on rejoin.
        else if (e.index > proposal.after && e.pseq === proposal.pseq && proposal.data.length === e.data.length
          && e.data.every((byte, index) => byte === proposal.data[index])) proposal.result = { ok: true };
      }
    }
    if (this.pending.size) needAck = true; // gap: tell host what we have
    const last = p.entries[p.entries.length - 1].index;
    if (this.have === last && this.game.hash() !== p.hash) {
      this.debug(`DESYNC at ${last}: ${this.game.hash().toString(16)} vs ${p.hash.toString(16)}`);
      this.setStatus(replaying);
      void this.requestSync(true);
      return;
    }
    this.ackMode = controlFor(mode);
    this.slotsOpenAt = this.clock.now() + this.guestCount * this.receiptSlotMs + 500;
    if (this.started && ['Catching up…', waitingForHost, replaying].includes(this.status) && this.have + 1 >= this.hostLogLen) this.status = '';
    this.changed();
    this.notifier.notify();
    if (needAck) {
      const channel = receivedChannel !== 0 ? receivedChannel :
        last <= this.lastAckThrough ? 0 : (this.preferredChannel ?? this.myChannel);
      this.lastAckThrough = last;
      const earlier = this.seatsOn(channel).filter(p => p.slot < this.slot).length;
      const earliest = this.clock.now() + earlier * this.receiptSlotMs;
      const seq = ++this.ackSequence;
      void this.send({ type: T.Ack, session: this.sessionId, src: this.slot, have: this.have, profile: last === this.have ? profileId(mode) : 0, ...(receivedChannel ? { alternate: true } : {}) }, channel,
        sharedChannels(this.link), this.ackMode, earliest, () => seq === this.ackSequence).catch(e => this.setStatus(e instanceof Error ? e.message : 'Receipt failed.'));
    }
  }
}
