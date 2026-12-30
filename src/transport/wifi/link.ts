import { linkState, type WifiView } from '../../lobby/state';
import { decodePacket, T, SRC_NONE, SRC_HOST } from '../../net/packet';
import type { Claim, Verified } from './identity';
import type { Link } from '../../net/link';
import { GameNetwork } from '../../lobby/game';
import type { GameRoute } from '../../lobby/route';

interface Seat { peer: GameRoute; slot?: number }
/** The host fans frames out to its paired captains. Guests have a single direct route to the host. */
export class WifiLink implements Link, WifiView {
  readonly medium = 'wifi';
  readonly numChannels = 4;
  readonly mtu = 16384;
  onFrame: Link['onFrame'] = null;
  onRecovered?: () => void;
  private network: GameNetwork<Seat>;
  constructor(
    private host: boolean,
    changed: () => void,
    private game?: Claim,
  ) {
    this.network = new GameNetwork<Seat>(host, {
      options: game && (() => ({ local: game, check: this.check })),
      attach: (peer) => {
        if (peer.identity)
          localStorage.setItem('offline-games.player-key.' + peer.identity.client, peer.identity.id);
        const seat = { peer };
        this.listenTo(seat);
        return seat;
      },
      refresh: (_, recovered) => { if (recovered) this.onRecovered?.(); },
      changed,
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
  get connected() { return this.network.connected; }
  get full() { return this.network.full; }
  seatState(slot: number) {
    const seat = [...this.network.peers].find((s) => !this.host || s.slot === slot);
    if (seat) return linkState(false, [seat.peer]);
    return this.state === 'reconnecting' ? 'reconnecting' : 'lost';
  }
  get state() { return this.network.state; }
  get problem() { return this.network.problem; }
  pair() { return this.network.pair(); }
  private rejectSeat(seat: Seat) {
    this.network.drop(seat, 'Saved seat unavailable. Check the host and game, then pair again.');
  }
  private listenTo(seat: Seat) {
    const { peer } = seat;
    peer.receive = (b) => {
      if (b.length <= 1 || b.length > this.mtu + 1 || b[0] >= this.numChannels) return;
      const packet = peer.identity ? decodePacket(b.subarray(1)) : null;
      if (peer.identity) {
        if (!packet) return;
        const id = Number(peer.identity.client);
        if (this.host) {
          if (packet.type === T.Join ? packet.playerId !== id : packet.src !== seat.slot) return;
        } else if (packet.src !== SRC_HOST || (packet.type === T.Welcome && packet.hostId !== id)) return;
      }
      this.onFrame?.(b.subarray(1), b[0]);
      if (packet?.type === T.Welcome && !this.host && packet.slot === SRC_NONE) this.rejectSeat(seat);
    };
  }
  async send(frame: Uint8Array, channel: number, start?: (duration: number) => void) {
    if (frame.length > this.mtu) throw new Error('Wi-Fi frame too large.');
    const packet = new Uint8Array(frame.length + 1);
    packet[0] = channel;
    packet.set(frame, 1);
    start?.(0);
    const control = this.game && this.host ? decodePacket(frame) : null;
    for (const seat of this.network.peers) {
      const { peer } = seat;
      if (!peer.up) continue;
      if (control?.type === T.Welcome) {
        if (String(control.playerId) !== peer.identity?.client) continue;
        if (control.slot !== SRC_NONE) seat.slot = control.slot;
      } else if (this.game && this.host && seat.slot === undefined) continue;
      peer.send(packet);
      if (control?.type === T.Welcome && control.slot === SRC_NONE) this.rejectSeat(seat);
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
    this.network.close(announce);
    this.onFrame = null;
  }
}
