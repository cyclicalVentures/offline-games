/**
 * Session-layer packet format (bit-packed). Every packet starts with a 3-byte header:
 *   magic(3)=0b101 | type(5) | session(12) | src(4)
 * src: 0 = host, 1..14 = player slots, 15 = not yet assigned.
 */
import { BitReader, BitWriter } from './bits';

export const MAGIC = 0b101;
export const SRC_HOST = 0;
export const SRC_NONE = 15;
/** Log entries proposed by the session itself (lobby/start) use this slot. */
export const SLOT_SYSTEM = 15;
export const NO_INDEX = 0xffff; // "have nothing yet"

export enum T {
  Join = 1,
  Welcome = 2,
  Propose = 3,
  Log = 4,
  Ack = 5,
  SyncReq = 6,
  Reject = 7,
}

export interface Header {
  type: T;
  session: number;
  src: number;
}

export interface LogEntry {
  index: number;
  slot: number;
  pseq: number;
  data: Uint8Array;
}

export type Packet =
  | (Header & { type: T.Join; nonce: number; gameId: number; name: string })
  | (Header & { type: T.Welcome; nonce: number; slot: number; gameId: number; logLen: number })
  | (Header & { type: T.Propose; pseq: number; have: number; data: Uint8Array })
  | (Header & { type: T.Log; hash: number; entries: LogEntry[] })
  | (Header & { type: T.Ack; have: number })
  | (Header & { type: T.SyncReq; have: number })
  | (Header & { type: T.Reject; pseq: number; code: number });

const enc = new TextEncoder();
const dec = new TextDecoder();

export function encodePacket(p: Packet): Uint8Array {
  const w = new BitWriter();
  w.write(MAGIC, 3).write(p.type, 5).write(p.session & 0xfff, 12).write(p.src & 0xf, 4);
  switch (p.type) {
    case T.Join: {
      const name = enc.encode(p.name).subarray(0, 16);
      w.write(p.nonce, 16).write(p.gameId, 8).write(name.length, 5).writeBytes(name);
      break;
    }
    case T.Welcome:
      w.write(p.nonce, 16).write(p.slot, 4).write(p.gameId, 8).write(p.logLen, 16);
      break;
    case T.Propose:
      w.write(p.pseq, 8).write(p.have, 16).write(p.data.length, 8).writeBytes(p.data);
      break;
    case T.Log: {
      w.write(p.hash >>> 0, 32).write(p.entries.length, 8);
      if (p.entries.length) w.write(p.entries[0].index, 16);
      for (const e of p.entries) w.write(e.slot, 4).write(e.pseq, 8).write(e.data.length, 8).writeBytes(e.data);
      break;
    }
    case T.Ack:
    case T.SyncReq:
      w.write(p.have, 16);
      break;
    case T.Reject:
      w.write(p.pseq, 8).write(p.code, 8);
      break;
  }
  return w.finish();
}

/** Returns null for anything that isn't one of our packets (e.g. Modem Lab test frames). */
export function decodePacket(b: Uint8Array): Packet | null {
  if (b.length < 3) return null;
  try {
    const r = new BitReader(b);
    if (r.read(3) !== MAGIC) return null;
    const type = r.read(5) as T;
    const session = r.read(12);
    const src = r.read(4);
    const h = { session, src };
    switch (type) {
      case T.Join: {
        const nonce = r.read(16);
        const gameId = r.read(8);
        const n = r.read(5);
        return { ...h, type, nonce, gameId, name: dec.decode(r.readBytes(n)) };
      }
      case T.Welcome:
        return { ...h, type, nonce: r.read(16), slot: r.read(4), gameId: r.read(8), logLen: r.read(16) };
      case T.Propose: {
        const pseq = r.read(8);
        const have = r.read(16);
        const n = r.read(8);
        return { ...h, type, pseq, have, data: r.readBytes(n) };
      }
      case T.Log: {
        const hash = r.read(32);
        const count = r.read(8);
        const entries: LogEntry[] = [];
        if (count) {
          let index = r.read(16);
          for (let i = 0; i < count; i++) {
            const slot = r.read(4);
            const pseq = r.read(8);
            const n = r.read(8);
            entries.push({ index: index++, slot, pseq, data: r.readBytes(n) });
          }
        }
        return { ...h, type, hash, entries };
      }
      case T.Ack:
      case T.SyncReq:
        return { ...h, type, have: r.read(16) };
      case T.Reject:
        return { ...h, type, pseq: r.read(8), code: r.read(8) };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Bytes needed to encode the given log entries in one Log packet. */
export function logPacketSize(entries: { data: Uint8Array }[]): number {
  const bits = 24 + 32 + 8 + (entries.length ? 16 : 0) + entries.reduce((a, e) => a + 20 + e.data.length * 8, 0);
  return Math.ceil(bits / 8);
}
