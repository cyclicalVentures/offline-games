import { controlFor, profileFromId, profileId, type WireMode } from '../modem/params';
import { newPlayerId } from '../player';
import { readBatch, sameBytes } from '../play/turn-batch';
import { type LogEntry, logPacketSize, NO_INDEX, type Packet, SLOT_SYSTEM, SRC_HOST, SRC_NONE, T } from './packet';
import { PeerRate, transferWithFeedback } from './rate-control';
import { channelForSlot, SessionBase, SYS_REVEAL } from './session-base';

export type SubmitResult = { ok: true } | { ok: false; reason: 'rejected'; code: number } | { ok: false; reason: 'timeout' };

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
  private outstanding: { pseq: number; turn: number; heardMode: WireMode | null; after: number; data: Uint8Array; result: SubmitResult | null } | null = null;
  private hostLogLen = 0;
  private slotsOpenAt = 0;
  private ackSequence = 0;
  private get sharedCrew() {
    return this.link.numChannels === 1 ? Math.max(1, this.players.length - 1) : 1;
  }
  private ackMode: WireMode = 'bpsk';
  private get receiptSlotMs() { return this.airtime(6, this.ackMode) + 800; }

  /** Each host log synchronizes a receipt window, followed by repeating uplink slots.
   * Wait outside the transmit queue so a newly arrived log can be acknowledged first. */
  private async sendProposal(packet: Packet, mode: WireMode, attempt: number, complete: () => boolean): Promise<boolean> {
    if (this.sharedCrew === 1) return this.send(packet, this.myChannel, [0, this.myChannel], mode);
    const slotMs = this.airtime(12, 'bpsk-150') + this.airtime(7, 'bpsk-150') + 1350;
    // A peer can miss the timing anchor that its neighbor heard. Vary a retry's
    // phase so two unsynchronized seats cannot collide at the same point forever.
    const phase = attempt === 1 ? 0 : Math.random() * slotMs;
    while (!this.closed && !complete()) {
      const anchor = this.slotsOpenAt;
      const elapsed = this.clock.now() - anchor - phase;
      const cycle = this.sharedCrew * slotMs;
      const offset = elapsed < 0 ? elapsed : elapsed % cycle;
      const start = (this.slot - 1) * slotMs;
      const wait = offset < start ? start - offset : offset > start + 280 ? cycle + start - offset : 0;
      if (wait > 0) { await this.notifier.wait(wait); continue; }
      if (await this.send(packet, this.myChannel, [0], mode, 0, () => anchor === this.slotsOpenAt && !complete())) return true;
    }
    return complete();
  }
  private uplink: PeerRate | null = null;
  private get controlMode(): WireMode { return controlFor(this.uplink?.next ?? 'legacy'); }

  get myChannel(): number {
    return channelForSlot(this.slot, this.link.numChannels);
  }

  /** Join a hosted game. Pass a saved player ID to rejoin the same slot after a reload. */
  async join(playerId = newPlayerId()): Promise<boolean> {
    this.playerId = playerId;
    this.joinState = 'joining';
    this.link.listen([0]);
    this.setStatus('Calling the host…');
    const joinChannel = channelForSlot(1, this.link.numChannels);
    for (let attempt = 0; attempt < 8 && !this.closed && this.joinState === 'joining'; attempt++) {
      const mode = attempt % 2 === 0 ? 'bpsk' : 'bpsk-150';
      await this.send(
        { type: T.Join, session: 0, src: SRC_NONE, playerId: this.playerId, gameId: this.gameId, name: this.name, adaptive: true },
        joinChannel,
        [0, joinChannel], mode,
      );
      const deadline = this.clock.now() + this.airtime(14, mode) + 1800;
      while (!this.closed && this.joinState === 'joining' && this.clock.now() < deadline) await this.notifier.wait(deadline - this.clock.now());
      if (this.closed) return false;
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
    this.setStatus(this.have + 1 < this.hostLogLen ? 'Catching up…' : this.started ? '' : 'Joined! Waiting for host to start…');
    if (this.hostLogLen > this.have + 1) void this.requestSync();
    return true;
  }

  /** Ask the host to resend everything after what we have. */
  requestSync(fromScratch = false): Promise<void> {
    if (fromScratch) this.resetLocal();
    return this.send(
      { type: T.SyncReq, session: this.sessionId, src: this.slot, have: this.have < 0 ? NO_INDEX : this.have },
      this.myChannel,
      [0, this.myChannel], this.controlMode,
    ).then(() => {});
  }

  /** Propose an event; resolves once the host commits it (or rejects / we give up). */
  async submit(data: Uint8Array): Promise<SubmitResult> {
    if (this.outstanding || !this.started || this.have + 1 < this.hostLogLen || logPacketSize([{ data }]) > this.link.mtu)
      return { ok: false, reason: 'rejected', code: 254 };
    this.pseq = (this.pseq + 1) & 0xff;
    const o = { pseq: this.pseq, turn:this.game.simultaneous?.turn ?? 0, heardMode:null as WireMode | null, after: this.have, data: data.slice(), result: null as SubmitResult | null };
    this.outstanding = o;
    const tried = new Set<WireMode>();
    try {
      await transferWithFeedback<SubmitResult>({
        mode: () => this.uplink?.next ?? 'legacy', attempts: 8, active: () => !this.closed,
        observe: (mode, delivered) => this.uplink?.observe(mode, delivered),
        send: async (mode, attempt) => {
          if (o.result) return true;
          tried.add(mode);
          if (attempt > 1) this.setStatus(`Host didn't confirm, resending (${attempt})…`);
          return this.sendProposal({ type: T.Propose, session: this.sessionId, src: this.slot, pseq: o.pseq,
            have: this.have < 0 ? NO_INDEX : this.have, data: o.data }, mode, attempt, () => !!o.result);
        },
        receipt: async mode => {
          const sharedWindow = this.sharedCrew > 1 ? this.sharedCrew * this.receiptSlotMs : 0;
          const deadline = this.clock.now() + sharedWindow + this.airtime(20 + data.length, this.controlMode) + 2000;
          while (!this.closed && !o.result && this.clock.now() < deadline) await this.notifier.wait(deadline - this.clock.now());
          if (!this.closed && !o.result) await this.clock.sleep(200 + Math.random() * 800);
          // The host echoes the committed order. After a retry at a different rate,
          // the echo proves delivery, but cannot identify which transmission arrived.
          const heard = o.heardMode;
          const confirmed = heard ? (tried.has(heard) ? heard : null) : (tried.size === 1 ? mode : null);
          return o.result ? { value: o.result, mode: confirmed } : null;
        },
      });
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

  protected onPacket(p: Packet, _channel: number, mode: WireMode) {
    if (p.type === T.Welcome) {
      if (this.joinState !== 'joining' || p.playerId !== this.playerId || p.gameId !== this.gameId) return;
      if (p.slot === SRC_NONE) {
        this.joinState = 'full';
      } else {
        if (this.sessionId !== p.session) this.resetLocal();
        this.uplink = p.adaptive || mode !== 'legacy' ? new PeerRate(mode) : null;
        this.seals = p.seals ?? { turn:0, mask:0 };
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
    if (p.type === T.Sealed && this.game.simultaneous) {
      if (this.sharedCrew > 1 && p.turn === this.game.simultaneous.turn) this.slotsOpenAt = this.clock.now() + 500;
      if (p.turn > this.seals.turn) this.seals = { turn:p.turn, mask:p.mask };
      else if (p.turn === this.seals.turn) this.seals.mask |= p.mask;
      const order = this.outstanding;
      if (p.target === this.slot && order && order.pseq === p.pseq && order.turn === p.turn && (p.mask & (1 << this.slot))) {
        order.heardMode = profileFromId(p.profile) ?? null;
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
      this.setStatus('Out of sync. Re-downloading the game…');
      void this.requestSync(true);
      return;
    }
    this.ackMode = controlFor(mode);
    if (this.sharedCrew > 1) this.slotsOpenAt = this.clock.now() + this.sharedCrew * this.receiptSlotMs + 500;
    if (this.started && (this.status === 'Catching up…' || this.status.startsWith('Joined!')) && this.have + 1 >= this.hostLogLen) this.status = '';
    this.changed();
    this.notifier.notify();
    if (needAck) {
      const earlier = this.players.filter(p => p.slot > 0 && p.slot < this.slot && channelForSlot(p.slot, this.link.numChannels) === this.myChannel).length;
      const earliest = this.clock.now() + earlier * this.receiptSlotMs;
      const seq = ++this.ackSequence;
      void this.send({ type: T.Ack, session: this.sessionId, src: this.slot, have: this.have, profile: last === this.have ? profileId(mode) : 0 }, this.myChannel,
        [0, this.myChannel], this.ackMode, earliest, () => seq === this.ackSequence).catch(e => this.setStatus(e instanceof Error ? e.message : 'Receipt failed.'));
    }
  }
}
