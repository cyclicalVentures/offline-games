import { openGameLane } from '../transport/wifi/game-lane';
import type { GameChannel, GamePeer } from './session';

/** One game stream. The lobby owns visibility, revocation, heartbeat and
 * promotion. A generation changes only when the new route is usable. */
export class GameRoute {
  route = 0;
  changed = () => {};
  receive = (_bytes: Uint8Array, _fast: boolean) => {};
  private channel?: GameChannel;
  private lane?: ReturnType<typeof openGameLane>;
  private online = false;
  private closed = false;
  constructor(
    private peer: GamePeer,
    private fastLane?: { label: string; id: number },
  ) {
    peer.changed = () => this.follow();
    this.follow();
  }

  get identity() { return this.peer.identity; }
  get away() { return this.peer.remoteAway; }
  get lost() { return this.closed || this.peer.stopped; }
  get disconnected() { return this.peer.disconnected; }
  get problem() { return this.peer.problem; }
  get up() { return !this.lost && this.peer.ready && this.channel === this.peer.channel; }
  get fast() { return this.up && !!this.lane?.ready; }
  get backlog() { return this.channel?.bufferedAmount ?? 0; }

  async gameStats() {
    const pc = this.peer.pc;
    if (!this.up || !pc?.getStats) return;
    const report = await pc.getStats();
    if (this.up && this.peer.pc === pc) return report;
  }

  private follow() {
    const dc = this.peer.channel;
    if (dc && dc !== this.channel && !this.lost) {
      this.online = false;
      this.channel = dc;
      dc.binaryType = 'arraybuffer';
      dc.addEventListener('message', ({ data }) => {
        if (dc === this.channel && this.up && data instanceof ArrayBuffer)
          this.receive(new Uint8Array(data), false);
      });
      this.lane?.close();
      const { pc } = this.peer;
      if (this.fastLane && pc) this.lane = openGameLane(
        pc, this.fastLane,
        (bytes) => { if (dc === this.channel && this.up) this.receive(bytes, true); },
        () => { if (dc === this.channel && !this.lost) this.changed(); },
      );
    }
    if (this.up && !this.online) this.route++;
    this.online = this.up;
    this.changed();
  }

  sendFast(bytes: Uint8Array) {
    if (this.up) this.lane?.send(bytes);
  }
  send(bytes: Uint8Array<ArrayBuffer>) {
    if (!this.up) return;
    try { this.channel!.send(bytes); } catch { this.fail(); }
  }
  fail() { this.channel?.close(); }
  close(announce = false) {
    if (this.closed) return;
    this.closed = true;
    this.peer.changed = this.changed = () => {};
    this.lane?.close();
    this.peer.close(announce);
  }
  async drain() {
    // Give a final game message time to leave before releasing the seat.
    for (let i = 0; this.up && i < 6 && (i < 2 || this.backlog); i++)
      await new Promise((resolve) => setTimeout(resolve, 30));
    this.close(true);
  }
}
