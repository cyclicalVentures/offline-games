import { controlFor, profileBaud, profileFromId, profileId, type WireMode } from '../modem/params';
import { retryChannel, sharedChannels } from './acoustic-channels';
import { newPlayerId } from '../player';
import type { FrameReading } from './link';
import type { GuestCheckpoint } from './guest-checkpoint';
import { fnv1a } from '../games/state-hash';
import type { PeerConnection } from '../play/room';
import { readBatch, sameBytes } from '../play/turn-batch';
import { ackBytes, indexExtraBytes, type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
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
  private hostId = 0;
  private startFingerprint?: number;
  private savedOrder: GuestCheckpoint['order'] = null;
  private retrySavedOrder = false;
  onCheckpoint: ((value: GuestCheckpoint) => void) | null = null;
  get catchingUp() { return this.joinState !== 'joined' || this.have + 1 < this.hostLogLen; }
  get awaitingOrder() { return !!this.savedOrder; }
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
  private syncJob: Promise<void> | null = null;
  private preferredChannel: number | null = null;
  private readonly rates = new Map<number, PeerRate>();
  private get guestCount() { return Math.max(1, this.players.length - 1); }
  private ackMode: WireMode = 'bpsk';
  private get receiptSlotMs() { return this.airtime(ackBytes(this.have), this.ackMode) + 540; }
  private get sealBytes() { return (this.game.simultaneous?.turn ?? 0) >= 255 ? 11 : 7; }

  private seatsOn(channel: number) {
    return this.players.filter(p => p.slot > 0 && (sharedChannels(this.link).includes(channel) || channelForSlot(p.slot, this.link.numChannels) === channel));
  }

  /** A dedicated uplink can transmit as soon as the host is quiet. Seats sharing
   * a carrier take turns measured from a host broadcast, including on fallback. */
  private async sendProposal(packet: Packet, channel: number, mode: WireMode, retry: boolean, complete: () => boolean, onAir: () => void): Promise<boolean> {
    const allSeats = this.seatsOn(channel);
    const send = () => this.send(packet, channel, sharedChannels(this.link), mode, 0, () => !complete(), onAir);
    if (allSeats.length <= 1) return send();
    const slotMs = this.airtime(packet.type === T.Propose ? 7 + indexExtraBytes(packet.have) + packet.data.length : 12, mode)
      + this.airtime(this.sealBytes, controlFor(mode)) + 850;
    // A peer can miss the timing anchor that its neighbor heard. Vary a retry's
    // phase so two unsynchronized seats cannot collide at the same point forever.
    const phase = retry ? Math.random() * slotMs : 0;
    while (!this.closed && !complete()) {
      // A host receipt tells hidden callers which other seats still need a
      // slot. A lone remaining order can go as soon as the host is quiet.
      const mask = this.seals.turn === this.game.simultaneous?.turn ? this.seals.mask : 0;
      const seats = allSeats.filter(p => p.slot === this.slot || !(mask & (1 << p.slot)));
      if (seats.length <= 1) return send();
      const start = seats.findIndex(p => p.slot === this.slot) * slotMs;
      const cycle = seats.length * slotMs;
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
    return retryChannel([this.confirmedUplink, ...shared.slice().reverse(), assigned], attempt);
  }

  private modeFor(channel: number): WireMode {
    const limit = this.link.uplinkBaudLimit?.(channel, this.guestCount) ?? 600;
    return this.rates.get(channel)?.nextWithin(limit) ?? 'legacy';
  }

  get myChannel(): number {
    const channel = channelForSlot(this.slot, this.link.numChannels);
    return this.link.supportsChannel?.(channel) === false ? 0 : channel;
  }

  private get confirmedUplink() {
    const channel = this.preferredChannel;
    return channel !== null && this.link.supportsChannel?.(channel) !== false ? channel : this.myChannel;
  }

  restore(saved: GuestCheckpoint, playerId: number) {
    if (!saved.hostId || !saved.session || saved.slot < 1 || saved.playerId !== playerId || saved.gameId !== this.gameId)
      throw new Error('This seat belongs to another game or phone.');
    this.slot = saved.slot;
    this.sessionId = saved.session;
    this.hostId = saved.hostId;
    this.startFingerprint = saved.start ?? (saved.log?.[0] ? fnv1a(saved.log[0].data) : undefined);
    this.pseq = saved.pseq;
    this.savedOrder = saved.order;
    this.retrySavedOrder = !!this.savedOrder;
    try {
      for (const entry of saved.log) {
        if (entry.index !== this.have + 1) throw new Error();
        this.applyEntry({ ...entry, data: Uint8Array.from(entry.data) });
        this.have = entry.index;
      }
      if (this.game.hash() !== saved.hash) throw new Error();
    } catch {
      // Keep the identity and sealed intent. Ask the original host for a clean replay.
      this.resetLocal();
    }
  }

  private persist() {
    if (!this.onCheckpoint || this.closed || !this.hostId || this.joinState !== 'joined') return;
    this.onCheckpoint({ session: this.sessionId, hostId: this.hostId, playerId: this.playerId,
      slot: this.slot, gameId: this.gameId, pseq: this.pseq, order: this.savedOrder,
      hash: this.game.hash(), start:this.startFingerprint, log: this.log.map(e => ({ ...e, data: [...e.data] })) });
  }

  private reconcileOrder() {
    const order = this.savedOrder;
    if (!order || this.catchingUp) return;
    if (order.turn !== this.game.simultaneous?.turn || this.locked.includes(this.slot) ||
      !Array.isArray(order.data) || this.game.validate(this.slot, Uint8Array.from(order.data))) {
      this.savedOrder = null;
      this.retrySavedOrder = false;
    } else if (this.retrySavedOrder && !this.outstanding) {
      this.retrySavedOrder = false;
      void this.submit(Uint8Array.from(order.data)).catch(() => this.setStatus('Order unconfirmed. Request an update.'));
    }
  }

  async reconnect() {
    if (this.joinState === 'joining') return;
    if (this.joinState !== 'joined') { await this.join(this.playerId); return; }
    this.retrySavedOrder = !!this.savedOrder;
    if (this.link.medium === 'wifi') await this.join(this.playerId);
    else await this.requestSync();
  }

  /** Join a hosted game. Pass a saved player ID to rejoin the same slot after a reload. */
  async join(playerId = newPlayerId()): Promise<boolean> {
    this.playerId = playerId;
    this.joinState = 'joining';
    const common = sharedChannels(this.link);
    this.link.listen(common);
    const resume = this.hostId ? {hostId: this.hostId, have: this.have < 0 ? NO_INDEX : this.have, hash: this.game.hash(), start:this.startFingerprint} : undefined;
    this.setStatus(resume ? 'Calling your host to rejoin…' : 'Calling the host…');
    const lanes = Array.from({ length: this.link.numChannels - 1 }, (_, i) => i + 1)
      .filter(ch => this.link.supportsChannel?.(ch) !== false);
    for (let attempt = 0; attempt < 12 && !this.closed && this.joinState === 'joining'; attempt++) {
      // After a collision, hidden callers need different lanes and different
      // start times. Keep recurring appointments on both known frequencies.
      const phase = attempt % 3;
      const mode = phase === 0 ? 'bpsk' : attempt < 3 ? 'bpsk-150' : 'bpsk-75';
      const lane = attempt === 0 ? playerId % Math.max(1, lanes.length) : Math.floor(Math.random() * lanes.length);
      // The host closes unused discovery lanes after muster. A returning seat
      // already knows which uplink the host monitors throughout the match.
      const channel = phase === 0 ? (resume ? this.confirmedUplink : lanes[lane] ?? 0) : phase === 1 ? common[common.length - 1] : 0;
      if (attempt) {
        const windowMs = Math.min(5000, (1 + attempt / 2) * this.airtime(14, mode));
        const delay = Math.random() * windowMs;
        await this.waitForFeedback(() => this.joinState !== 'joining', delay, delay, []);
        if (this.closed || this.joinState !== 'joining') break;
      }
      try { await this.send(
        { type: T.Join, session: resume ? this.sessionId : 0, src: SRC_NONE, playerId: this.playerId, gameId: this.gameId, name: this.name, adaptive: true, lobbyChoice:this.lobbyChoice, resume },
        channel, sharedChannels(this.link), mode, 0, () => this.joinState === 'joining',
      ); } catch (error) { if (error instanceof ChannelOccupied) continue; throw error; }
      // A returning guest may still be behind the host's extended turn header.
      const welcome = resume ? (this.game.simultaneous ? 30 : 26) + indexExtraBytes(resume.have) :
        this.game.simultaneous ? 25 : 20;
      const reply = this.airtime(welcome, controlFor(mode)) + 780;
      await this.waitForFeedback(() => this.joinState !== 'joining', reply, reply * Math.max(2, lanes.length), common);
      if (this.closed) return false;
      if (this.joinState === 'joining') this.setStatus('No reply. Trying another signal…');
    }
    if (this.joinState === 'joining') {
      this.joinState = 'failed';
      this.setStatus('No reply. Move closer and check that the other phone is hosting.');
      return false;
    }
    if (this.joinState === 'full') {
      this.setStatus(resume ? 'Your saved seat is unavailable. Ask the host to resume your game.' : 'That game is full or already started.');
      return false;
    }
    this.setStatus(this.have + 1 < this.hostLogLen ? 'Catching up…' : this.started ? '' : waitingForHost);
    if (this.hostLogLen > this.have + 1) void this.requestSync();
    return true;
  }

  /** Ask the host to resend everything after what we have. */
  requestSync(fromScratch = false): Promise<void> {
    if (fromScratch) this.resetLocal();
    this.syncJob ??= this.fetchMissing().finally(() => { this.syncJob = null; });
    return this.syncJob;
  }

  private async fetchMissing() {
    const shared = sharedChannels(this.link);
    const choices = [this.myChannel, ...shared.slice().reverse()];
    for (let attempt = 1; attempt <= 8 && !this.closed; attempt++) {
      const before = this.have;
      const channel = retryChannel(choices, attempt);
      const mode = controlFor(retryMode(this.modeFor(channel), attempt));
      try {
        await this.send({ type: T.SyncReq, session: this.sessionId, src: this.slot,
          have: before < 0 ? NO_INDEX : before }, channel, shared, mode);
      } catch (error) { if (error instanceof ChannelOccupied) continue; throw error; }
      if (this.have + 1 >= this.hostLogLen) return;
      // A contiguous reply restarts the host's normal acknowledged log transfer.
      const quiet = this.airtime(this.sealBytes, mode) + 1000;
      await this.waitForFeedback(() => this.have > before, quiet, quiet + this.airtime(this.link.mtu, 'bpsk-75'), shared);
      if (this.have > before) return;
    }
    if (!this.closed) this.setStatus('Lost contact with the host. Move closer and request an update.');
  }

  /** Propose an event; resolves once the host commits it (or rejects / we give up). */
  async submit(data: Uint8Array): Promise<SubmitResult> {
    if (this.outstanding || !this.started || this.catchingUp || logPacketSize([{ data, index:this.have + 1 }]) > this.link.mtu)
      return { ok: false, reason: 'rejected', code: 254 };
    if (this.savedOrder && !sameBytes(data, Uint8Array.from(this.savedOrder.data)))
      return { ok:false, reason:'rejected', code:254 };
    this.pseq = this.savedOrder?.pseq ?? ((this.pseq + 1) & 0xff);
    const o: PendingProposal = { pseq: this.pseq, turn:this.game.simultaneous?.turn ?? 0,
      heard:null, after:this.have, data:data.slice(), result:null };
    this.outstanding = o;
    if (o.turn) this.savedOrder = {turn:o.turn, pseq:o.pseq, data:[...o.data]};
    this.persist();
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
          const packetBytes = 7 + indexExtraBytes(this.have) + o.data.length;
          // A guest cannot hear a slower neighbor finishing its order. Use
          // the last group rate to cover that difference on a larger table.
          const groupDelay = this.guestCount > 1
            ? Math.max(0, this.airtime(packetBytes, this.ackMode) - this.airtime(packetBytes, mode))
            : 0;
          const bytes = this.sealBytes;
          const reply = Math.max(this.airtime(bytes, controlFor(mode)), this.guestCount > 1 ? this.airtime(bytes, this.ackMode) : 0) + groupDelay + 730;
          const busyBudget = reply + this.guestCount * (this.airtime(bytes, 'bpsk-75') + 700);
          await this.waitForFeedback(() => !!o.result, reply, busyBudget, sharedChannels(this.link));
          // A targeted receipt names the channel and profile it decoded. A
          // matching reveal alone identifies a rate only on an unambiguous attempt.
          const heard = o.heard;
          let confirmed: WireMode | null = null;
          if (heard && tried.get(heard.channel)?.has(heard.mode)) {
            this.preferredChannel = heard.channel;
            this.rates.get(heard.channel)?.recovered(heard.mode);
            confirmed = heard.mode;
          } else if (!heard && o.result?.ok && tried.size === 1 && tried.get(channel)?.size === 1) {
            this.preferredChannel = channel;
            this.rates.get(channel)?.recovered(mode);
            confirmed = mode;
          }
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
      if (this.started && this.have + 1 >= this.hostLogLen) this.setStatus('');
      return o.result;
    } finally {
      if (o.result) this.savedOrder = null;
      this.outstanding = null;
      this.persist();
      this.changed();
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
      if (this.hostId && (p.hostId !== this.hostId || p.session !== this.sessionId || (p.slot !== SRC_NONE && p.slot !== this.slot))) return;
      if (p.slot === SRC_NONE) {
        this.joinState = 'full';
      } else {
        if (this.sessionId !== p.session || (this.hostId && this.have >= 0 && p.verified !== this.have)) {
          this.resetLocal();
          this.quality.clear();
        }
        this.hostContact = 'heard';
        this.quality.heard(SRC_HOST, this.clock.now(), mode, reading);
        this.slot = p.slot;
        this.rates.clear();
        this.preferredChannel = null;
        if (p.adaptive || mode !== 'legacy') {
          // A slow welcome describes the host broadcast. The guest's own
          // assigned carrier has yet to be measured.
          for (const ch of new Set([...sharedChannels(this.link), this.myChannel]))
            this.rates.set(ch, new PeerRate(ch === receivedChannel ? mode : undefined));
        }
        this.seals = p.seals ?? { turn:0, mask:0 };
        this.sessionId = p.session;
        this.hostId = p.hostId ?? 0;
        this.hostLogLen = p.logLen;
        this.joinState = 'joined';
        this.reconcileOrder();
        this.persist();
        this.debug(`welcomed as slot ${p.slot}, session ${p.session}`);
      }
      this.notifier.notify();
      this.changed();
      return;
    }
    if (this.joinState !== 'joined' || p.session !== this.sessionId || p.src !== SRC_HOST) return;
    if (p.type !== T.Sealed && p.type !== T.Log && p.type !== T.Reject) return;
    this.quality.heard(SRC_HOST, this.clock.now(), mode, reading, p.type === T.Log ? 'update' : undefined);
    if (this.hostContact === 'lost') this.hostContact = 'heard';
    if (p.type === T.Sealed && this.game.simultaneous) {
      if (!this.started || (this.game.simultaneous.turn && p.turn > this.game.simultaneous.turn)) void this.requestSync();
      if (p.turn === this.game.simultaneous.turn) this.slotsOpenAt = this.clock.now() + 500;
      if (p.turn > this.seals.turn) this.seals = { turn:p.turn, mask:p.mask };
      else if (p.turn === this.seals.turn) this.seals.mask |= p.mask;
      const order = this.outstanding;
      if (p.target === this.slot && order && order.pseq === p.pseq && order.turn === p.turn && (p.mask & (1 << this.slot))) {
        const heardMode = profileFromId(p.profile);
        if (heardMode) order.heard = { channel:p.channel, mode:heardMode };
        order.result = { ok:true };
      }
      if (this.savedOrder) {
        if (!this.outstanding && p.turn === this.savedOrder.turn) this.retrySavedOrder = true;
        this.reconcileOrder(); this.persist();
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
    const last = p.entries[p.entries.length - 1].index;
    this.hostLogLen = Math.max(this.hostLogLen, last + 1);
    let needAck = false;
    for (const e of p.entries) {
      if (e.slot !== this.slot) needAck = true;
      if (e.index > this.have) this.pending.set(e.index, e);

    }
    while (this.pending.has(this.have + 1)) {
      const e = this.pending.get(this.have + 1)!;
      this.pending.delete(e.index);
      if (e.slot === SLOT_SYSTEM && e.data[0] === SYS_REVEAL && this.game.simultaneous &&
          this.outstanding?.turn === this.game.simultaneous.turn && e.data[1] !== 0) {
        const inputs = readBatch(e.data.subarray(1), this.players.length, this.game.simultaneous.inputBytes);
        this.outstanding.result = sameBytes(inputs[this.slot], this.outstanding.data) ? { ok:true } : { ok:false, reason:'rejected', code:1 };
      }
      this.applyEntry(e);
      if (e.index === 0) this.startFingerprint = fnv1a(e.data);
      this.have = e.index;
      if (e.slot === this.slot) {
        const proposal = this.outstanding;
        if (!proposal) this.pseq = e.pseq; // Recover the proposal sequence on rejoin.
        else if (e.index > proposal.after && e.pseq === proposal.pseq && proposal.data.length === e.data.length
          && e.data.every((byte, index) => byte === proposal.data[index])) proposal.result = { ok: true };
      }
    }
    if (this.pending.size) needAck = true; // gap: tell host what we have
    if (this.have === last && this.game.hash() !== p.hash) {
      this.debug(`DESYNC at ${last}: ${this.game.hash().toString(16)} vs ${p.hash.toString(16)}`);
      this.setStatus(replaying);
      void this.requestSync(true);
      return;
    }
    this.reconcileOrder();
    this.persist();
    this.ackMode = controlFor(mode);
    const repeated = last <= this.lastAckThrough;
    const replyChannel = repeated || (this.guestCount === 1 && receivedChannel !== 0)
      ? receivedChannel : this.confirmedUplink;
    this.slotsOpenAt = this.clock.now() + Math.max(1, this.seatsOn(replyChannel).length) * this.receiptSlotMs + 500;
    if (this.started && ['Catching up…', waitingForHost, replaying].includes(this.status) && this.have + 1 >= this.hostLogLen) this.status = '';
    this.changed();
    this.notifier.notify();
    if (needAck) {
      this.lastAckThrough = last;
      const earlier = this.seatsOn(replyChannel).filter(p => p.slot < this.slot).length;
      const earliest = this.clock.now() + earlier * this.receiptSlotMs;
      const seq = ++this.ackSequence;
      void this.send({ type: T.Ack, session: this.sessionId, src: this.slot, have: this.have < 0 ? NO_INDEX : this.have, profile: last === this.have ? profileId(mode) : 0, ...(receivedChannel ? { alternate: true } : {}) }, replyChannel,
        sharedChannels(this.link), this.ackMode, earliest, () => seq === this.ackSequence).catch(e => this.setStatus(e instanceof Error ? e.message : 'Receipt failed.'));
    }
  }
}
