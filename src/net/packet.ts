/**
 * Session-layer packet format (bit-packed). Every packet starts with a 3-byte header:
 *   magic(3)=0b101 | type(5) | session(12) | src(4)
 * src: 0 = host, 1..14 = player slots, 15 = not yet assigned.
 */
import { BitReader, BitWriter } from './bits';
import { MAX_NAME_BYTES } from '../player';

export const MAGIC = 0b101;
export const SRC_HOST = 0;
export const SRC_NONE = 15;
/** Log entries proposed by the session itself (lobby/start) use this slot. */
export const SLOT_SYSTEM = 15;
export const NO_INDEX = 0xffffffff;
const EXTENDED_ACK_INDEX = 0xfff;
const EXTENDED_INDEX = 0xfffe;
// Keep 0xffff on the wire for an empty log. Large replay positions have
// their own escape so position 65535 cannot be mistaken for a fresh guest.
export const indexExtraBytes = (i: number) => i >= EXTENDED_INDEX && i !== NO_INDEX ? 4 : 0;
export const ackBytes = (i: number) => i < EXTENDED_ACK_INDEX ? 5 : 7 + indexExtraBytes(i);
function writeIndex(w: BitWriter, i: number) {
  if (!Number.isInteger(i) || i < 0 || i > NO_INDEX) throw Error('Invalid replay position.');
  return indexExtraBytes(i) ? w.write(EXTENDED_INDEX, 16).write(i, 32) : w.write(i, 16);
}
function readIndex(r: BitReader) {
  const i = r.read(16);
  return i === 0xffff ? NO_INDEX : i === EXTENDED_INDEX ? r.read(32) : i;
}

export enum T {
  Join = 1,
  Welcome = 2,
  Propose = 3,
  Log = 4,
  Ack = 5,
  SyncReq = 6,
  Reject = 7,
  Sealed = 8,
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
  | (Header & { type: T.Join; playerId: number; gameId: number; name: string; adaptive?: true; lobbyChoice?:number; resume?: {hostId: number; have: number; hash: number; start?: number} })
  | (Header & { type: T.Welcome; playerId: number; slot: number; gameId: number; logLen: number; adaptive?: true; seals?: { turn: number; mask: number }; hostId?: number; verified?: number })
  | (Header & { type: T.Propose; pseq: number; have: number; data: Uint8Array })
  | (Header & { type: T.Log; hash: number; entries: LogEntry[] })
  | (Header & { type: T.Ack; have: number; profile: number; alternate?: true })
  | (Header & { type: T.SyncReq; have: number })
  | (Header & { type: T.Sealed; target: number; pseq: number; turn: number; mask: number; profile: number; channel: number })
  | (Header & { type: T.Reject; pseq: number; code: number; target?: number });

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

// Same escape as the sealed order and reveal headers. Zero means no open turn.
function writeTurn(w: BitWriter, turn: number) {
  if (!Number.isInteger(turn) || turn < 0 || turn > 0xffffffff) throw Error('Invalid turn.');
  return turn < 255 ? w.write(turn, 8) : w.write(255, 8).write(turn, 32);
}
function readTurn(r: BitReader) {
  const turn = r.read(8);
  return turn === 255 ? r.read(32) : turn;
}

/** Trim a name at a complete UTF-8 character. */
export function encodeName(name: string): Uint8Array {
  const buffer = new Uint8Array(MAX_NAME_BYTES);
  return buffer.subarray(0, enc.encodeInto(name, buffer).written);
}

export function encodePacket(p: Packet): Uint8Array {
  const w = new BitWriter();
  w.write(MAGIC, 3).write(p.type, 5).write(p.session & 0xfff, 12).write(p.src & 0xf, 4);
  switch (p.type) {
    case T.Join: {
      const name = encodeName(p.name);
      w.write(p.playerId, 32).write(p.gameId, 8).write(name.length, 5).writeBytes(name).write(p.adaptive ? 1 : 0, 1).write(p.lobbyChoice??0,2);
      if (p.resume) writeIndex(w.write(p.resume.hostId, 32), p.resume.have).write(p.resume.hash >>> 0, 32);
      if (p.resume?.start !== undefined) w.write(p.resume.start, 32);
      break;
    }
    case T.Welcome:
      if (p.logLen === NO_INDEX) throw Error('Invalid log length.');
      w.write(p.playerId, 32).write(p.slot, 4).write(p.gameId, 8);
      writeIndex(w, p.logLen).write(p.adaptive ? 1 : 0, 1);
      if (p.seals || p.hostId) writeTurn(w, p.seals?.turn ?? 0).write(p.seals?.mask ?? 0, 6);
      if (p.hostId) w.write(p.hostId, 32);
      if (p.verified !== undefined) writeIndex(w, p.verified);
      break;
    case T.Propose:
      writeIndex(w.write(p.pseq, 8), p.have).write(p.data.length, 8).writeBytes(p.data);
      break;
    case T.Log: {
      if (p.entries.length > 255 || (p.entries.length && p.entries[0].index + p.entries.length > NO_INDEX))
        throw Error('Invalid replay range.');
      w.write(p.hash >>> 0, 32).write(p.entries.length, 8);
      if (p.entries.length) writeIndex(w, p.entries[0].index);
      for (const e of p.entries) w.write(e.slot, 4).write(e.pseq, 8).write(e.data.length, 8).writeBytes(e.data);
      break;
    }
    case T.Ack:
      w.write(p.profile, 3).write(p.alternate ? 1 : 0, 1).write(Math.min(p.have, EXTENDED_ACK_INDEX), 12);
      if (p.have >= EXTENDED_ACK_INDEX) writeIndex(w, p.have);
      break;
    case T.SyncReq:
      writeIndex(w, p.have);
      break;
    case T.Sealed:
      w.write(p.target, 4).write(p.pseq, 8);
      writeTurn(w, p.turn).write(p.mask, 6).write(p.profile, 3).write(p.channel, 3);
      break;
    case T.Reject:
      w.write(p.pseq, 8).write(p.code, 8);
      if (p.target !== undefined) w.write(p.target, 4);
      break;
  }
  return w.finish();
}

// Discovery frames already had padding here. Old readers see the same fields and size.
function capability(r: BitReader): { adaptive?: true } {
  return r.remainingBits && r.read(1) ? { adaptive: true } : {};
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
        const playerId = r.read(32);
        if (!playerId) return null;
        const gameId = r.read(8);
        const n = r.read(5);
        if (n > MAX_NAME_BYTES) return null;
        const name=dec.decode(r.readBytes(n)), caps=capability(r), choice=r.read(2);
        const resume = session ? { hostId: r.read(32), have: readIndex(r), hash: r.read(32), ...(r.remainingBits >= 32 ? {start:r.read(32)} : {}) } : undefined;
        return { ...h, type, playerId, gameId, name, ...caps, ...(choice?{lobbyChoice:choice}:{}), ...(resume ? {resume} : {}) };
      }
      case T.Welcome: {
        const playerId = r.read(32);
        if (!playerId) return null;
        const welcome = { ...h, type, playerId, slot:r.read(4), gameId:r.read(8), logLen:readIndex(r), ...capability(r) } as const;
        if (welcome.logLen === NO_INDEX) return null;
        const seals = r.remainingBits >= 14 ? {turn:readTurn(r), mask:r.read(6)} : undefined;
        const hostId = r.remainingBits >= 32 ? r.read(32) : undefined;
        const verified = r.remainingBits >= 16 ? readIndex(r) : undefined;
        return { ...welcome, ...(seals?.turn ? {seals} : {}), ...(hostId ? {hostId} : {}), ...(verified !== undefined ? {verified} : {}) };
      }
      case T.Propose: {
        const pseq = r.read(8);
        const have = readIndex(r);
        const n = r.read(8);
        return { ...h, type, pseq, have, data: r.readBytes(n) };
      }
      case T.Log: {
        const hash = r.read(32);
        const count = r.read(8);
        const entries: LogEntry[] = [];
        if (count) {
          let index = readIndex(r);
          if (index + count > NO_INDEX) return null;
          for (let i = 0; i < count; i++) {
            const slot = r.read(4);
            const pseq = r.read(8);
            const n = r.read(8);
            entries.push({ index: index++, slot, pseq, data: r.readBytes(n) });
          }
        }
        return { ...h, type, hash, entries };
      }
      case T.Ack: {
        const profile = r.read(3), alternate = r.read(1), short = r.read(12);
        return { ...h, type, profile, ...(alternate ? { alternate: true as const } : {}), have: short === EXTENDED_ACK_INDEX ? readIndex(r) : short };
      }
      case T.SyncReq:
        return { ...h, type, have: readIndex(r) };
      case T.Sealed:
        return { ...h, type, target:r.read(4), pseq:r.read(8), turn:readTurn(r), mask:r.read(6), profile:r.read(3), channel:r.read(3) };
      case T.Reject:
        return { ...h, type, pseq: r.read(8), code: r.read(8), ...(r.remainingBits >= 4 ? { target: r.read(4) } : {}) };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Bytes needed to encode the given log entries in one Log packet. */
export function logPacketSize(entries: { data: Uint8Array; index?: number }[]): number {
  const bits = 24 + 32 + 8 + (entries.length ? 16 + 8 * indexExtraBytes(entries[0].index ?? 0) : 0) + entries.reduce((a, e) => a + 20 + e.data.length * 8, 0);
  return Math.ceil(bits / 8);
}
