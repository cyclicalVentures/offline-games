import { MODE_LABEL, profileBaud, type WireMode } from '../modem/params';
import type { PeerConnection } from '../play/room';
import type { FrameReading } from './link';

interface Heard {
  at: number;
  mode: WireMode;
  reading?: FrameReading;
}

interface PeerHistory {
  heard?: Heard;
  send?: PeerConnection['lastSend'];
  data?: PeerConnection['lastData'];
  replies: boolean[];
}

/** Observations stay on this phone. Unidentified frames cannot be attributed to a captain. */
export class ConnectionQuality {
  private peers = new Map<number, PeerHistory>();

  private history(slot: number) {
    let peer = this.peers.get(slot);
    if (!peer) {
      peer = { replies: [] };
      this.peers.set(slot, peer);
    }
    return peer;
  }

  heard(slot: number, at: number, mode: WireMode, reading?: FrameReading, data?: 'order' | 'update') {
    const peer = this.history(slot);
    peer.heard = { at, mode, reading };
    if (data && reading?.wireBytes !== undefined) {
      peer.data = { kind: data, bytes: reading.bytes, wireBytes: reading.wireBytes, coding: reading.coding };
    }
  }

  sent(slot: number, kind: 'order' | 'update', channel: number, mode: WireMode, attempt: number, carrierHz?: number) {
    this.history(slot).send = { kind, channel, carrierHz, modulation: MODE_LABEL[mode], baud: profileBaud(mode), attempt };
  }

  receipt(slot: number, confirmed: boolean) {
    const { replies } = this.history(slot);
    replies.push(confirmed);
    if (replies.length > 8) replies.shift();
  }

  clear() { this.peers.clear(); }

  read(slot: number, name: string, now: number, status: PeerConnection['status']): PeerConnection {
    const peer = this.peers.get(slot);
    const signal = peer?.heard;
    const replies = peer?.replies ?? [];
    return {
      slot, name, status: signal || status === 'lost' ? status : 'waiting',
      signal: signal ? {
        ageMs: Math.max(0, now - signal.at), modulation: MODE_LABEL[signal.mode],
        baud: signal.reading?.baud ?? profileBaud(signal.mode),
        carrierHz: signal.reading?.carrierHz,
        snrDb: signal.reading?.snrDb,
      } : undefined,
      attempts: replies.length,
      confirmed: replies.filter(Boolean).length,
      lastData: peer?.data, lastSend: peer?.send,
    };
  }
}
