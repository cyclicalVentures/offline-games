import type { Link } from '../../net/link';
import { pairWifi } from './pair';
import type { PeerSession } from './peer';

/** The host fans frames out to its paired captains. Guests have a single direct route to the host. */
export class WifiLink implements Link {
  readonly medium = 'wifi';
  readonly numChannels = 4;
  readonly mtu = 16384;
  onFrame: Link['onFrame'] = null;
  private peers = new Set<PeerSession>();
  onRecovered?: () => void;
  private pending = false;
  private abort = new AbortController();
  constructor(
    private host: boolean,
    private changed: () => void,
  ) {}
  get connected() {
    return [...this.peers].filter((p) => p.stage === 'linked' && p.channel?.readyState === 'open').length;
  }
  get reconnecting() {
    return [...this.peers].some((peer) => peer.stage === 'reconnecting');
  }
  visibility(hidden: boolean) {
    for (const peer of this.peers) peer.visibility(hidden);
  }
  async pair() {
    if (this.pending || this.connected >= (this.host ? 3 : 1)) return;
    this.pending = true;
    try {
      const peer = await pairWifi(this.host, this.abort.signal);
      for (const old of this.peers) {
        if (!this.host && old.stage === 'reconnecting') {
          this.peers.delete(old);
          old.close();
        }
      }
      this.peers.add(peer);
      let channel = peer.channel!;
      this.listenTo(peer, channel);
      let interrupted = false;
      peer.changed = () => {
        if (peer.stopped) this.peers.delete(peer);
        if (peer.stage === 'reconnecting') interrupted = true;
        if (peer.channel && peer.channel !== channel) {
          interrupted = true;
          channel = peer.channel;
          this.listenTo(peer, channel);
        }
        if (peer.stage === 'linked' && interrupted) {
          interrupted = false;
          this.onRecovered?.();
        }
        this.changed();
      };
    } finally {
      this.pending = false;
      this.changed();
    }
  }
  private listenTo(peer: PeerSession, channel: RTCDataChannel) {
    channel.binaryType = 'arraybuffer';
    channel.addEventListener('message', (event) => {
      if (peer.stopped || peer.channel !== channel || !(event.data instanceof ArrayBuffer)) return;
      const b = new Uint8Array(event.data);
      if (b.length > 1 && b.length <= this.mtu + 1 && b[0] < this.numChannels)
        this.onFrame?.(b.subarray(1), b[0]);
    });
  }
  async send(frame: Uint8Array, channel: number, start?: (duration: number) => void) {
    if (frame.length > this.mtu) throw new Error('Wi-Fi frame too large.');
    const packet = new Uint8Array(frame.length + 1);
    packet[0] = channel;
    packet.set(frame, 1);
    start?.(0);
    for (const peer of this.peers) {
      const channel = peer.channel;
      if (channel?.readyState !== 'open' || peer.stage !== 'linked') continue;
      try { channel.send(packet); }
      catch { channel.close(); }
    }
  }
  listen() {}
  isBusy() {
    return false;
  }
  airtimeMs() {
    return 1;
  }
  close() {
    this.abort.abort();
    for (const peer of this.peers) peer.close(true);
    this.peers.clear();
    this.onFrame = null;
  }
}
