import { keepScreenAwake } from '../transport/wifi/awake';
import { pairWifi } from '../transport/wifi/pair';
import type { PeerSession } from '../transport/wifi/peer';

// Adapts a local tab channel to a hub of reliable, ordered WebRTC connections.
// Each channel is already paired by the QR handshake. Keep its control frames
// (strings) separate from application data (bounded binary chunks).
const chunk = 12 * 1024,
  limit = 2 * 1024 * 1024;
const marker = 0xbd;
type Envelope = {
  from: 'guest' | 'host';
  to?: string;
  peerId?: string;
  kind: string;
  payload?: { type?: string; clientId?: string; reason?: string };
};
type Wire = { type: 'hello' } | { type: 'channel'; name: string } | { type: 'event'; data: Envelope };
export function pieces(message: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(message));
  if (bytes.length > limit) throw Error('This table update is too large.');
  const frames = [];
  for (let at = 0; at < bytes.length; at += chunk) {
    const payload = bytes.subarray(at, at + chunk);
    const part = new Uint8Array(2 + payload.length);
    part[0] = marker;
    part[1] = Number(at + chunk >= bytes.length);
    part.set(payload, 2);
    frames.push(part);
  }
  return frames;
}
export class Messages {
  private bytes: Uint8Array[] = [];
  private length = 0;
  read(data: unknown): Wire | undefined {
    if (!(data instanceof ArrayBuffer)) return;
    const part = new Uint8Array(data);
    if (part[0] !== marker || part.length < 3 || part.length > chunk + 2 || part[1] > 1) return;
    this.length += part.length - 2;
    if (this.length > limit) throw Error('Bad update length.');
    this.bytes.push(part.subarray(2));
    if (!part[1]) return;
    const full = new Uint8Array(this.length);
    let at = 0;
    for (const b of this.bytes) {
      full.set(b, at);
      at += b.length;
    }
    this.length = 0;
    this.bytes = [];
    return JSON.parse(new TextDecoder().decode(full));
  }
}
interface Endpoint {
  peer: PeerSession;
  channel?: RTCDataChannel;
  id?: string;
  client?: string;
  ready?: boolean;
}
function send(end: Endpoint, packet: Wire) {
  const dc = end.channel;
  if (dc?.readyState !== 'open') return;
  if (dc.bufferedAmount > 4 * limit) {
    dc.close();
    return;
  }
  try {
    for (const part of pieces(packet)) dc.send(part);
  } catch {
    dc.close();
  }
}
export class TableLink {
  private peers = new Set<Endpoint>();
  private lifetime = new AbortController();
  private join?: Envelope;
  private retry = 0;
  private hidden = false;
  channel = '';
  onChannel?: (name: string) => void;
  onProblem?: (message: string) => void;
  onEvent?: (message: Envelope) => void;
  changed?: () => void;
  get full() {
    return this.peers.size >= (this.host ? this.maxGuests : 1);
  }
  get linked() {
    return [...this.peers].filter((e) => e.ready && e.peer.stage === 'linked').length;
  }
  get reconnecting() {
    return [...this.peers].some((e) => e.peer.stage === 'reconnecting');
  }
  constructor(
    readonly host: boolean,
    private validName: (s: string) => boolean,
    private maxGuests: number,
  ) {
    const { signal } = this.lifetime;
    keepScreenAwake(signal);
    const visibility = (hidden: boolean) => {
      if (this.hidden === hidden) return;
      this.hidden = hidden;
      for (const end of this.peers) end.peer.visibility(hidden);
      if (!hidden && !host) this.request();
    };
    document.addEventListener('visibilitychange', () => visibility(document.hidden), { signal });
    window.addEventListener('pagehide', (e) => (e.persisted ? visibility(true) : this.close()), { signal });
    window.addEventListener('pageshow', () => visibility(document.hidden), { signal });
  }
  private request() {
    clearInterval(this.retry);
    let tries = 0;
    const ask = () => {
      for (const end of this.peers) {
        if (end.peer.stage !== 'linked' || document.hidden) continue;
        if (!this.channel && ++tries > 12) {
          end.peer.close(true);
          end.peer.changed();
          this.onProblem?.('Check that both phones chose the same game, then pair again.');
          return;
        }
        send(end, { type: 'hello' });
      }
    };
    ask();
    this.retry = window.setInterval(ask, 1000);
  }
  private receive(end: Endpoint, packet: Wire) {
    if (packet.type === 'hello' && this.host && this.channel) {
      send(end, { type: 'channel', name: this.channel });
      end.ready = true;
      this.changed?.();
    } else if (
      packet.type === 'channel' &&
      !this.host &&
      typeof packet.name === 'string' &&
      this.validName(packet.name)
    ) {
      clearInterval(this.retry);
      if (this.channel && this.channel !== packet.name) {
        end.peer.close(true);
        end.peer.changed();
        return;
      }
      end.ready = true;
      if (!this.channel) {
        this.channel = packet.name;
        this.onChannel?.(this.channel);
      } else if (this.join) send(end, { type: 'event', data: this.join });
      this.changed?.();
    } else if (packet.type === 'event' && end.ready) {
      const msg = packet.data;
      if (this.host) {
        if (msg?.from !== 'guest' || !msg.peerId || typeof msg.peerId !== 'string' || msg.peerId.length > 64)
          return;
        if (end.id && end.id !== msg.peerId) return;
        const id = msg.payload?.clientId;
        if (id && (typeof id !== 'string' || id.length > 64 || (end.client && end.client !== id))) return;
        for (const other of this.peers)
          if (other !== end && (other.id === msg.peerId || (id && other.client === id))) return;
        end.id = msg.peerId;
        if (id) end.client = id;
      } else if (msg?.from !== 'host') return;
      this.onEvent?.(msg);
    }
  }
  publish(msg: Envelope) {
    if (this.host !== (msg.from === 'host')) return;
    if (!this.host && msg.payload?.type === 'JOIN_REQUEST') this.join = msg;
    for (const end of this.peers) {
      if (!end.ready || (this.host && msg.to && end.id !== msg.to)) continue;
      send(end, { type: 'event', data: msg });
    }
  }
  async pair() {
    if (this.full) throw Error('All connections are in use.');
    const peer = await pairWifi(this.host, this.lifetime.signal);
    if (this.lifetime.signal.aborted) {
      peer.close(true);
      return;
    }
    const end: Endpoint = { peer };
    this.peers.add(end);
    const refresh = () => {
      if (peer.stopped || peer.stage === 'failed') {
        if (this.peers.delete(end) && this.host && end.id)
          this.onEvent?.({ from: 'guest', kind: 'bye', peerId: end.id });
        if (!this.host) clearInterval(this.retry);
      } else if (peer.channel && peer.channel !== end.channel) {
        const dc = (end.channel = peer.channel);
        dc.binaryType = 'arraybuffer';
        end.ready = false;
        const messages = new Messages();
        dc.addEventListener('message', (e) => {
          if (peer.stopped || peer.channel !== dc) return;
          try {
            const msg = messages.read(e.data);
            if (msg) this.receive(end, msg);
          } catch {
            peer.close(true);
            refresh();
          }
        });
        if (!this.host) this.request();
      }
      this.changed?.();
    };
    peer.changed = refresh;
    refresh();
  }
  close() {
    this.lifetime.abort();
    clearInterval(this.retry);
    this.changed = undefined;
    this.onProblem = undefined;
    this.onEvent = undefined;
    for (const end of this.peers) end.peer.close(true);
    this.peers.clear();
  }
}
