// Exchange the next offer and answer while the paired channel is still alive.
// Keep the remote candidates in memory until a phone needs to reconnect. This
// lets either phone start connectivity checks without a server or another QR.
const prefix = 'standby:';
type Signal = { description: RTCSessionDescriptionInit } | { candidate: RTCIceCandidateInit };

export class Standby {
  private pc = new RTCPeerConnection({ iceServers: [] });
  private channel = this.pc.createDataChannel('decklink', { negotiated: true, id: 1, ordered: true });
  private candidates: RTCIceCandidateInit[] = [];
  private active = false;
  private finished = false;

  constructor(
    private host: boolean,
    private link: RTCDataChannel,
    opened: (pc: RTCPeerConnection, channel: RTCDataChannel) => void,
    private failed: () => void,
  ) {
    this.channel.onopen = () => {
      if (this.finished) return;
      this.detach();
      opened(this.pc, this.channel);
    };
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed') this.fail();
    };
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate?.type === 'host') this.send({ candidate: candidate.toJSON() });
    };
    this.link.addEventListener('message', this.receive);
    if (host) void this.describe().catch(() => this.fail());
  }

  private send(message: Signal) {
    if (this.link.readyState !== 'open') return;
    try { this.link.send(prefix + JSON.stringify(message)); }
    catch { this.fail(); }
  }

  private async describe() {
    const description = this.host ? await this.pc.createOffer() : await this.pc.createAnswer();
    await this.pc.setLocalDescription(description);
    this.send({ description });
  }

  private receive = async ({ data }: MessageEvent) => {
    if (typeof data !== 'string' || !data.startsWith(prefix) || data.length > 32768) return;
    try {
      const message: Signal = JSON.parse(data.slice(prefix.length));
      if ('description' in message) {
        if (message.description.type !== (this.host ? 'answer' : 'offer') || this.pc.remoteDescription) return;
        await this.pc.setRemoteDescription(message.description);
        if (!this.host) await this.describe();
      } else if (message.candidate?.candidate?.includes(' typ host') && this.candidates.length < 32) {
        this.candidates.push(message.candidate);
      }
      this.connect();
    } catch { this.fail(); }
  };

  private connect() {
    if (!this.active || !this.pc.remoteDescription || this.finished) return;
    for (const c of this.candidates.splice(0)) {
      // A phone can drop an interface after the codes were exchanged.
      void this.pc.addIceCandidate(c).catch(() => {});
    }
  }

  activate() {
    this.active = true;
    this.connect();
  }

  private fail() {
    if (this.finished) return;
    this.close();
    this.failed();
  }

  private detach() {
    this.finished = true;
    this.link.removeEventListener('message', this.receive);
    this.channel.onopen = null;
    this.pc.onconnectionstatechange = this.pc.onicecandidate = null;
  }

  close() {
    this.detach();
    this.pc.close();
  }
}
