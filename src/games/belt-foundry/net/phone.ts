import { loadPlayerId } from '../../../settings';
import { recordWifi } from '../../../transport/wifi/diagnostics';
import { onRevocation, trusted, type PairOptions } from '../../../transport/wifi/identity';
import { pairWifi } from '../../../transport/wifi/pair';
import type { PeerSession } from '../../../transport/wifi/peer';
import type { Line, Page, PairRequest, Partner } from './device';
import { Joiner, chunks } from './wire';

const GAME = 'belt-foundry';

/** The lobby's channel for one match offers less than a real data channel. */
type Stream = Pick<RTCDataChannel, 'readyState' | 'binaryType' | 'bufferedAmount'> & {
  send(bytes: Uint8Array<ArrayBuffer>): void;
  addEventListener(type: 'message', call: (e: MessageEvent) => void): void;
  close(): void;
};
type Phone = Pick<
  PeerSession,
  'identity' | 'stage' | 'stopped' | 'problem' | 'remoteAway' | 'changed' | 'visibility' | 'close'
> & {
  channel: Stream | null;
  /** Missing when the lobby lends us a channel and keeps the connection to itself. */
  pc?: RTCPeerConnection | null;
};
const lobby = import.meta.glob<{
  pairGame(host: boolean, signal: AbortSignal, options: PairOptions): Promise<Phone>;
}>('../../../lobby/room.ts');

/** Opens the shared pairing screen and waits for the other phone to prove who it is. */
export async function pairPhone({ host, name, match, check, signal }: PairRequest): Promise<Line> {
  const load = Object.values(lobby)[0];
  const connect = load ? (await load()).pairGame : pairWifi;
  const phone: Phone = await connect(host, signal, {
    local: { game: GAME, name, match, revision: 0, client: String(loadPlayerId()) },
    check: (other) => check({ id: other.id, name: other.name, match: other.match }),
    sound: (other) => trusted(other.id),
  });
  if (!phone.identity || signal.aborted) {
    phone.close();
    throw Error('Pairing was interrupted. Try again.');
  }
  return new PhoneLine(phone, phone.identity);
}

let asleep = false;
export const browserPage: Page = {
  get hidden() {
    return document.hidden || asleep;
  },
  watch(change) {
    const life = new AbortController();
    const { signal } = life;
    const sleep = (on: boolean) => () => {
      asleep = on;
      change();
    };
    document.addEventListener('visibilitychange', change, { signal });
    window.addEventListener('pagehide', sleep(true), { signal });
    window.addEventListener('pageshow', sleep(false), { signal });
    return () => life.abort();
  },
};

/** Both ends open this lane by number, because the shared link turns away channels it does not know. */
const LANE = 7;
const LANE_FULL = 16 * 1024;

/** A match's messages over the shared Wi-Fi link, which moves to its backup connection by itself. */
class PhoneLine implements Line {
  up = false;
  route = 0;
  receive: Line['receive'] = () => {};
  changed = () => {};
  readonly partner: Partner;
  private life = new AbortController();
  private channel: Stream | null = null;
  private pc: RTCPeerConnection | null = null;
  private lane: RTCDataChannel | null = null;
  private blocked = false;

  constructor(
    private readonly phone: Phone,
    { id, name, match }: Partner,
  ) {
    this.partner = { id, name, match };
    const { signal } = this.life;
    onRevocation(signal, (forgotten) => {
      if (forgotten !== id) return;
      this.blocked = true;
      phone.close();
      this.follow();
    });
    const stop = browserPage.watch(() => phone.visibility(browserPage.hidden));
    signal.addEventListener('abort', stop);
    // This page will not come back. Say so, or the other phone waits for it.
    window.addEventListener('pagehide', (e) => !e.persisted && phone.close(true), { signal });
    phone.changed = () => this.follow();
    if (browserPage.hidden) phone.visibility(true);
    this.follow();
  }

  get away() {
    return this.phone.remoteAway;
  }
  get lost() {
    return this.blocked || this.phone.stopped || this.phone.stage === 'failed';
  }
  get problem() {
    if (this.blocked) return 'This phone was removed from your remembered phones.';
    return this.lost ? this.phone.problem || 'The connection ended. Pair again.' : '';
  }
  get fast() {
    return this.up && this.lane?.readyState === 'open';
  }
  get backlog() {
    return this.channel?.bufferedAmount ?? 0;
  }

  private follow() {
    const { phone } = this;
    if (phone.channel && phone.channel !== this.channel) this.attach(phone.channel);
    const up =
      !this.lost &&
      !phone.remoteAway &&
      !browserPage.hidden &&
      phone.stage === 'linked' &&
      this.channel?.readyState === 'open';
    if (up && !this.up) {
      this.route++;
      this.openLane();
      recordWifi('Belt route ready');
    }
    this.up = up;
    this.changed();
  }

  private attach(channel: Stream) {
    this.channel = channel;
    this.up = false;
    channel.binaryType = 'arraybuffer';
    const joiner = new Joiner();
    channel.addEventListener('message', ({ data }) => {
      // The link's own control messages are text.
      if (channel !== this.channel || this.lost || !(data instanceof ArrayBuffer)) return;
      let message: Uint8Array | null;
      try {
        message = joiner.add(new Uint8Array(data));
      } catch {
        this.fail(channel);
        return;
      }
      if (message) this.receive(message, false);
    });
  }
  /** Messages are missing. A new route starts over with a complete view. */
  private fail(channel: Stream) {
    recordWifi('Belt channel failed');
    channel.close();
    this.follow();
  }

  private openLane() {
    const pc = this.phone.pc ?? null;
    if (!pc || pc === this.pc) return;
    this.pc = pc;
    try {
      const lane = pc.createDataChannel('belt-positions', {
        negotiated: true,
        id: LANE,
        ordered: false,
        maxRetransmits: 0,
      });
      lane.binaryType = 'arraybuffer';
      lane.onmessage = ({ data }) => {
        if (lane === this.lane && data instanceof ArrayBuffer && !this.lost)
          this.receive(new Uint8Array(data), true);
      };
      lane.onopen = lane.onclose = () => lane === this.lane && this.changed();
      this.lane = lane;
    } catch {
      // Positions use the reliable channel instead.
      this.lane = null;
    }
  }

  send(message: Uint8Array) {
    const { channel } = this;
    if (channel?.readyState !== 'open') return;
    try {
      for (const chunk of chunks(message)) channel.send(chunk);
    } catch {
      this.fail(channel);
    }
  }
  sendFast(message: Uint8Array) {
    const { lane } = this;
    if (lane?.readyState !== 'open' || lane.bufferedAmount > LANE_FULL) return;
    try {
      lane.send(new Uint8Array(message));
    } catch {
      // The next position replaces this one.
    }
  }

  async close() {
    if (this.life.signal.aborted) return;
    this.life.abort();
    this.phone.changed = () => {};
    const { channel } = this;
    // A goodbye needs a moment to leave.
    if (channel?.readyState === 'open')
      for (let i = 0; i < 6 && (i < 2 || channel.bufferedAmount); i++)
        await new Promise((resolve) => setTimeout(resolve, 30));
    this.lane?.close();
    this.phone.close(true);
  }
}
