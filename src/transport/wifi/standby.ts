// A live second route, negotiated exclusively through the existing channel.
// The host numbers generations. Promote only after a nonce round trip over the
// backup itself. Never close the primary merely because preparation failed.
const prefix = 'standby:';
type Signal = {
  generation: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  cancel?: boolean;
};
export class Standby {
  private pc = new RTCPeerConnection({ iceServers: [] });
  private channel = this.pc.createDataChannel('decklink', { negotiated: true, id: 1, ordered: true });
  private nonce = crypto.randomUUID();
  private pending: RTCIceCandidateInit[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private finished = false;
  private requested = false;
  private challenge?: string;
  private remotePromotion = false;
  private queue = Promise.resolve();
  ready = false;
  constructor(
    readonly generation: string,
    private host: boolean,
    private link: RTCDataChannel,
    private changed: () => void,
    private opened: (pc: RTCPeerConnection, channel: RTCDataChannel) => void,
    private failed: (reason: string) => void,
  ) {
    this.channel.onopen = () => this.sendControl('probe:' + this.nonce);
    this.channel.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > 80 || this.finished) return;
      if (data.startsWith('probe:')) this.sendControl('ack:' + data.slice(6));
      else if (data === 'ack:' + this.nonce) {
        clearTimeout(this.timer);
        this.ready = true;
        this.changed();
        if (this.remotePromotion) this.promote();
        else if (this.requested) this.activate();
      } else if (data === 'ack:' + this.challenge && this.challenge && this.requested) {
        this.sendControl('promote');
        this.promote();
      } else if (data === 'promote') {
        this.remotePromotion = true;
        if (this.ready) this.promote();
      }
    };
    this.channel.onclose = this.channel.onerror = () => this.fail('Backup channel closed.');
    this.pc.onconnectionstatechange = this.pc.oniceconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed' || this.pc.iceConnectionState === 'failed')
        this.fail('Backup ICE failed.');
    };
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate?.type === 'host') this.signal({ candidate: candidate.toJSON() });
    };
    this.timer = setTimeout(() => this.fail('Backup verification timed out.'), 20000);
    if (host) void this.describe().catch(() => this.fail('Backup offer failed.'));
  }
  private signal(message: Omit<Signal, 'generation'>) {
    if (this.finished) return;
    try {
      this.link.send(prefix + JSON.stringify({ ...message, generation: this.generation }));
    } catch {
      this.fail('Backup signaling interrupted.');
    }
  }
  private async describe() {
    const sdp = this.host ? await this.pc.createOffer() : await this.pc.createAnswer();
    this.signal({ description: sdp });
    await this.pc.setLocalDescription(sdp);
  }
  static parse(data: string): Signal | undefined {
    if (!data.startsWith(prefix) || data.length > 32768) return;
    try {
      const msg = JSON.parse(data.slice(prefix.length));
      if (typeof msg.generation === 'string' && msg.generation.length === 36) return msg;
    } catch {
      /* Ignore unrelated control messages. */
    }
  }
  receive(message: Signal) {
    this.queue = this.queue
      .then(async () => {
        if (this.finished || message.generation !== this.generation) return;
        if (message.cancel) return this.fail('Peer replaced its backup.');
        const d = message.description;
        if (d && !this.pc.remoteDescription && d.type === (this.host ? 'answer' : 'offer')) {
          await this.pc.setRemoteDescription(d);
          if (!this.host) await this.describe();
        } else if (message.candidate?.candidate?.includes(' typ host') && this.pending.length < 32)
          this.pending.push(message.candidate);
        if (this.pc.remoteDescription)
          for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c);
      })
      .catch(() => this.fail('Backup description or candidate rejected.'));
  }
  private sendControl(text: string) {
    try {
      this.channel.send(text);
    } catch {
      this.fail('Backup probe failed.');
    }
  }
  activate() {
    if (this.finished) return;
    this.requested = true;
    if (!this.ready) return;
    // Retries belong to the same promotion. A cancellation discards its nonce.
    this.challenge ??= crypto.randomUUID();
    this.sendControl('probe:' + this.challenge);
  }
  recheck() {
    if (this.finished || !this.ready || this.requested) return;
    this.ready = false;
    this.nonce = crypto.randomUUID();
    this.timer = setTimeout(() => this.fail('Backup recheck timed out.'), 15000);
    this.sendControl('probe:' + this.nonce);
  }
  cancelActivation() {
    this.requested = false;
    this.challenge = undefined;
  }
  private promote() {
    if (this.finished || this.channel.readyState !== 'open') return;
    this.detach();
    this.opened(this.pc, this.channel);
  }
  private fail(reason: string) {
    if (this.finished) return;
    if (this.link.readyState === 'open') {
      try {
        this.link.send(prefix + JSON.stringify({ generation: this.generation, cancel: true }));
      } catch {
        /* Primary also gone. */
      }
    }
    this.close();
    this.failed(reason);
  }
  private detach() {
    this.finished = true;
    clearTimeout(this.timer);
    this.channel.onopen = this.channel.onmessage = this.channel.onclose = this.channel.onerror = null;
    this.pc.onconnectionstatechange = this.pc.oniceconnectionstatechange = this.pc.onicecandidate = null;
  }
  close() {
    this.detach();
    this.pc.close();
  }
}
