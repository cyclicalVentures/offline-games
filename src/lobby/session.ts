import { checkPhone, type Claim, type PairOptions, type Verified } from '../transport/wifi/identity';
import type { PeerSession } from '../transport/wifi/peer';

// Only the launcher owns the physical session. Games get one ordered binary
// stream on one authenticated phone, with a fresh address in each direction.
export interface GameChannel {
  binaryType: BinaryType;
  readonly readyState: RTCDataChannelState;
  readonly bufferedAmount: number;
  addEventListener(type: 'message', fn: (e: MessageEvent) => void): void;
  send(bytes: Uint8Array<ArrayBuffer>): void;
  close(): void;
}
export type GamePeer = Pick<
  PeerSession,
  'identity' | 'ready' | 'stage' | 'remoteAway' | 'stopped' | 'changed' | 'visibility' | 'close' | 'problem'
> & {
  channel: GameChannel | null;
  readonly disconnected?: boolean;
  /** The connection below, for a second lane that may lose things. */
  readonly pc?: RTCPeerConnection | null;
};

export const gameFrame = 1,
  updateFrame = 2;
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
export const address = (s: unknown): s is string =>
  typeof s === 'string' && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(s);
export function frame(kind: number, to: string, data: Uint8Array) {
  if (!address(to) || data.length > 16385) throw Error('Invalid lobby frame.');
  const b = new Uint8Array(37 + data.length);
  b[0] = kind;
  b.set(encoder.encode(to), 1);
  b.set(data, 37);
  return b;
}
export function unpack(data: ArrayBuffer) {
  if (data.byteLength <= 37 || data.byteLength > 37 + 16385) return;
  const to = decoder.decode(new Uint8Array(data, 1, 36));
  if (address(to)) return { kind: new Uint8Array(data)[0], to, body: data.slice(37) };
}

class Stream implements GameChannel {
  private events = new EventTarget();
  binaryType: BinaryType = 'arraybuffer';
  constructor(private game: Session) {}
  get readyState(): RTCDataChannelState {
    return this.game.stopped ? 'closed' : (this.game.root.channel?.readyState ?? 'closed');
  }
  get bufferedAmount() {
    return this.game.root.channel?.bufferedAmount ?? 0;
  }
  send(bytes: Uint8Array) {
    if (this.game.channel !== this || this.readyState !== 'open') throw Error('Game stream closed.');
    this.game.root.channel!.send(frame(gameFrame, this.game.remote, bytes));
  }
  close() {
    this.game.end('Game stream interrupted. Rejoin this game.');
  }
  message(bytes: ArrayBuffer) {
    this.events.dispatchEvent(new MessageEvent('message', { data: bytes }));
  }
  addEventListener(type: 'message', fn: (e: MessageEvent) => void) {
    this.events.addEventListener(type, fn as EventListener);
  }
}

class Session implements GamePeer {
  stopped = false;
  problem = '';
  changed = () => {};
  channel = new Stream(this);
  constructor(
    readonly root: PeerSession,
    readonly local: string,
    readonly remote: string,
    readonly identity: Verified,
    private remove: () => void,
  ) {}
  get ready() {
    return !this.stopped && this.root.ready;
  }
  get disconnected() {
    return this.root.stopped;
  }
  get stage() {
    return this.stopped ? 'failed' : this.root.stage;
  }
  get remoteAway() {
    return this.root.remoteAway;
  }
  get pc() {
    return this.root.pc;
  }
  visibility() {} // Lifecycle signals are sent once, by the owning lobby.
  close() {
    if (this.stopped) return;
    this.stopped = true;
    this.remove();
  }
  end(reason: string) {
    this.problem = reason;
    this.close();
    this.changed();
  }
}

interface Pending {
  id: string;
  host: boolean;
  options: PairOptions;
  other?: string;
  phone?: Verified;
  finish: (result: Error | Session) => void;
}
type Control = {
  type: string;
  id: string;
  to?: string;
  game?: string;
  host?: boolean;
  claim?: Claim;
  /** Why this phone turned the other one away, in words for its player. */
  reason?: string;
};
const declined = 'Game declined. Check the phone, role and save.';

// An invitation is not admission. Both users must open complementary roles
// in the same title, check the other's seat, and acknowledge both nonces.
export class MatchPort {
  private pending?: Pending;
  private session?: Session;
  /** The port is free again. */
  idle = () => {};
  constructor(
    private root: PeerSession,
    private send: (message: Control) => void,
  ) {}
  get busy() {
    return !!(this.pending || this.session);
  }
  /** A match is using it right now. */
  get playing() {
    return !!this.session;
  }
  /** A `patient` one waits for the other phone until it is called off. */
  open(host: boolean, options: PairOptions, signal: AbortSignal, patient = false) {
    signal.throwIfAborted();
    if (this.busy) throw Error('This phone is already in a game.');
    return new Promise<GamePeer>((resolve, reject) => {
      const cancel = () => finish(Error('Pairing cancelled.'));
      const id = crypto.randomUUID();
      const invite = () => this.send({ type: 'invite', id, host, game: options.local.game });
      const retry = setInterval(invite, 1200);
      const timeout = patient
        ? undefined
        : setTimeout(
            () => finish(Error('No game reply. Choose the same game and save on both phones.')),
            45000,
          );
      const finish = (result: Error | Session) => {
        if (this.pending?.id !== id) return;
        const to = this.pending.other;
        this.pending = undefined;
        clearInterval(retry);
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        if (result instanceof Error) {
          if (to) this.send({ type: 'close', id, to, reason: result.message.slice(0, 200) });
          reject(result);
        } else resolve(result);
      };
      signal.addEventListener('abort', cancel, { once: true });
      this.pending = { id, host, options, finish };
      invite();
    });
  }
  control(m: Control) {
    if (!address(m.id)) return;
    const s = this.session;
    if (s && m.id === s.remote && m.to === s.local && m.type === 'close') {
      s.end('The other player left this game. The Wi-Fi lobby is still connected.');
      return;
    }
    // An accept can be the last frame lost on the old physical channel.
    // Re-send it only to the exact peer and invite already admitted.
    if (s && m.type === 'invite' && m.id === s.remote && m.game === s.identity.game) {
      this.send({ type: 'accept', id: s.local, to: s.remote });
      return;
    }
    const p = this.pending;
    if (!p) return;
    const { id, host, options } = p;
    if (m.type === 'invite') {
      if (m.host !== !host || m.game !== options.local.game) return;
      if (p.other !== m.id) {
        p.other = m.id;
        p.phone = undefined;
        this.send({ type: 'invite', id, host, game: options.local.game });
      }
      this.send({ type: 'join', id, to: m.id, claim: options.local });
      return;
    }
    if (m.to !== id || m.id !== p.other) return;
    try {
      const key = this.root.identity!.id;
      checkPhone(key);
      if (m.type === 'close')
        throw Error(typeof m.reason === 'string' && m.reason ? m.reason.slice(0, 200) : declined);
      if (m.type === 'join') {
        const c = m.claim;
        if (
          !c ||
          c.game !== options.local.game ||
          typeof c.name !== 'string' ||
          c.name.length > 64 ||
          typeof c.client !== 'string' ||
          c.client.length > 64 ||
          typeof c.match !== 'string' ||
          c.match.length > 128 ||
          !Number.isSafeInteger(c.revision) ||
          c.revision < 0
        )
          throw Error('Invalid game invitation.');
        const phone = { ...c, id: key };
        options.check(phone);
        p.phone = phone;
        this.send({ type: 'accept', id, to: m.id });
      }
      if (m.type === 'accept' && p.phone) {
        options.check(p.phone);
        this.session = new Session(this.root, id, m.id, p.phone, () => {
          this.session = undefined;
          this.send({ type: 'close', id, to: m.id });
          this.idle();
        });
        p.finish(this.session);
      }
    } catch (e) {
      p.finish(e instanceof Error ? e : Error('Game pairing failed.'));
    }
  }
  data(to: string, body: ArrayBuffer) {
    if (this.session?.local === to) this.session.channel.message(body);
  }
  refresh(replaced: boolean) {
    if (this.root.stopped) {
      const reason = this.root.problem || 'Lobby disconnected. Reconnect from Games, then open your save.';
      this.pending?.finish(Error(reason));
      this.session?.end(reason);
    } else if (this.session) {
      if (replaced) this.session.channel = new Stream(this.session);
      this.session.changed();
    }
  }
  // Reconcile a close lost during standby promotion.
  get route() {
    return this.session?.local ?? this.pending?.id;
  }
  reconcile(remote?: string) {
    if (this.session && this.session.remote !== remote)
      this.session.end('The other phone left this game. Rejoin from your save.');
  }
}
