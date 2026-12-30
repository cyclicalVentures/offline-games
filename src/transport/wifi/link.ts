import { decodePacket, T, SRC_NONE, SRC_HOST } from '../../net/packet';
import { onRevocation, type Claim, type Verified } from './identity';
import type { Link } from '../../net/link';
import { pairGame } from '../../lobby/room';
import type { GameChannel, GamePeer } from '../../lobby/session';

/** The host fans frames out to its paired captains. Guests have a single direct route to the host. */
export class WifiLink implements Link {
  readonly medium = 'wifi';
  readonly numChannels = 4;
  readonly mtu = 16384;
  onFrame: Link['onFrame'] = null;
  private peers = new Set<GamePeer>();
  onRecovered?: () => void;
  private pending = false;
  private slots = new WeakMap<GamePeer, number>();
  problem = '';
  private abort = new AbortController();
  constructor(
    private host: boolean,
    private changed: () => void,
    private game?: Claim,
  ) {
    if (game)
      onRevocation(this.abort.signal, (id) => {
        for (const peer of this.peers)
          if (peer.identity?.id === id) {
            peer.close(true);
            peer.changed();
          }
      });
  }
  private check = (phone: Verified) => {
    const id = Number(phone.client);
    if (
      !Number.isInteger(id) ||
      id < 1 ||
      id > 0xffffffff ||
      String(id) !== phone.client ||
      phone.client === this.game?.client
    )
      throw Error('Choose a different player phone.');
    if (
      (this.game?.match && phone.match && this.game.match !== phone.match) ||
      (!this.host && this.game?.match && !this.game.match.startsWith(phone.client + '-')) ||
      (this.host && this.game && phone.match && !phone.match.startsWith(this.game.client + '-'))
    )
      throw Error('Open the same saved game on both phones.');
    const pin = localStorage.getItem('offline-games.player-key.' + phone.client);
    if (pin && pin !== phone.id) throw Error('This player ID belongs to another phone.');
  };
  get connected() {
    return [...this.peers].filter(
      (p) => p.stage === 'linked' && !p.remoteAway && p.channel?.readyState === 'open',
    ).length;
  }
  get reconnecting() {
    return [...this.peers].some((peer) => peer.stage === 'reconnecting' || peer.remoteAway);
  }
  visibility(hidden: boolean) {
    for (const peer of this.peers) peer.visibility(hidden);
  }
  async pair() {
    if (this.pending || this.connected >= (this.host ? 3 : 1)) return;
    this.pending = true;
    try {
      const peer = await pairGame(
        this.host,
        this.abort.signal,
        this.game && { local: this.game, check: this.check },
      );
      this.problem = '';
      if (peer.identity) {
        try {
          this.check(peer.identity);
          localStorage.setItem('offline-games.player-key.' + peer.identity.client, peer.identity.id);
        } catch (e) {
          peer.close();
          throw e;
        }
      }
      for (const old of this.peers) {
        if (!this.host || (peer.identity && old.identity?.id === peer.identity.id)) {
          this.peers.delete(old);
          old.close();
        }
      }
      this.peers.add(peer);
      let channel = peer.channel!;
      this.listenTo(peer, channel);
      let interrupted = false;
      peer.changed = () => {
        if (!this.peers.has(peer)) return;
        if (peer.stopped) {
          this.peers.delete(peer);
          this.problem = peer.problem;
          this.changed();
          return;
        }
        if (peer.stage === 'reconnecting' || peer.remoteAway) interrupted = true;
        if (peer.channel && peer.channel !== channel) {
          interrupted = true;
          channel = peer.channel;
          this.listenTo(peer, channel);
        }
        if (peer.stage === 'linked' && !peer.remoteAway && interrupted) {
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
  private rejectSeat(peer: GamePeer) {
    peer.problem = 'Saved seat unavailable. Check the host and game, then pair again.';
    peer.close();
    peer.changed();
  }
  private listenTo(peer: GamePeer, channel: GameChannel) {
    channel.binaryType = 'arraybuffer';
    channel.addEventListener('message', (event) => {
      if (peer.stopped || peer.channel !== channel || !(event.data instanceof ArrayBuffer)) return;
      const b = new Uint8Array(event.data);
      if (b.length <= 1 || b.length > this.mtu + 1 || b[0] >= this.numChannels) return;
      const packet = peer.identity ? decodePacket(b.subarray(1)) : null;
      if (peer.identity) {
        if (!packet) return;
        const id = Number(peer.identity.client);
        if (this.host) {
          if (packet.type === T.Join ? packet.playerId !== id : packet.src !== this.slots.get(peer)) return;
        } else if (packet.src !== SRC_HOST || (packet.type === T.Welcome && packet.hostId !== id)) return;
      }
      this.onFrame?.(b.subarray(1), b[0]);
      if (packet?.type === T.Welcome && !this.host && packet.slot === SRC_NONE) this.rejectSeat(peer);
    });
  }
  async send(frame: Uint8Array, channel: number, start?: (duration: number) => void) {
    if (frame.length > this.mtu) throw new Error('Wi-Fi frame too large.');
    const packet = new Uint8Array(frame.length + 1);
    packet[0] = channel;
    packet.set(frame, 1);
    start?.(0);
    const control = this.game && this.host ? decodePacket(frame) : null;
    for (const peer of this.peers) {
      const channel = peer.channel;
      if (channel?.readyState !== 'open' || peer.stage !== 'linked') continue;
      if (control?.type === T.Welcome) {
        if (String(control.playerId) !== peer.identity?.client) continue;
        if (control.slot !== SRC_NONE) this.slots.set(peer, control.slot);
      } else if (this.game && this.host && !this.slots.has(peer)) continue;
      try {
        channel.send(packet);
        if (control?.type === T.Welcome && control.slot === SRC_NONE) this.rejectSeat(peer);
      } catch {
        channel.close();
      }
    }
  }
  listen() {}
  isBusy() {
    return false;
  }
  airtimeMs() {
    return 1;
  }
  close(announce = true) {
    this.abort.abort();
    for (const peer of this.peers) peer.close(announce);
    this.peers.clear();
    this.onFrame = null;
  }
}
