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
  async pair() {
    if (this.pending || this.connected >= (this.host ? 3 : 1)) return;
    this.pending = true;
    try {
      const peer = await pairWifi(this.host, this.abort.signal),
        channel = peer.channel!;
      for (const old of this.peers) {
        if (!this.host && old.stage === 'reconnecting') old.close();
      }
      this.peers.add(peer);
      let interrupted = false;
      peer.changed = () => {
        if (peer.stage === 'reconnecting') interrupted = true;
        if (peer.stage === 'linked' && interrupted) {
          interrupted = false;
          this.onRecovered?.();
        }
        this.changed();
      };
      channel.binaryType = 'arraybuffer';
      channel.addEventListener('message', (event) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        const b = new Uint8Array(event.data);
        if (b.length > 1 && b.length <= this.mtu + 1 && b[0] < this.numChannels)
          this.onFrame?.(b.subarray(1), b[0]);
      });
      channel.addEventListener(
        'close',
        () => {
          this.peers.delete(peer);
          this.changed();
        },
        { once: true },
      );
    } finally {
      this.pending = false;
      this.changed();
    }
  }
  async send(frame: Uint8Array, channel: number, start?: (duration: number) => void) {
    if (frame.length > this.mtu) throw new Error('Wi-Fi frame too large.');
    const packet = new Uint8Array(frame.length + 1);
    packet[0] = channel;
    packet.set(frame, 1);
    start?.(0);
    for (const peer of this.peers) if (peer.channel?.readyState === 'open') peer.channel.send(packet);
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
