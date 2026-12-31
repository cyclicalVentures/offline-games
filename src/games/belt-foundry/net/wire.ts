import { deflateSync, inflateSync } from 'fflate';
import {
  BLUEPRINTS,
  CONTRACT,
  COURIER,
  MINER,
  PROSPECTOR,
  GOODS,
  MAX_RIVALS,
  MODULES,
  PRACTICE_STARTER,
  RECIPES,
  STARTER,
  TICK_RATE,
  canonical,
  hashText,
  isDifficulty,
  isPirateLevel,
  type LobbyView,
  type PauseView,
  type PoseFrame,
  type Receipt,
  type Seat,
  type SessionPhase,
  type Tick,
} from '../shared';
import { RULES } from './authority';
import type { Patch } from './patch';

/** A short text for everything in a catalogue that decides a match. Names and descriptions do not. */
export const fingerprint = (catalogue: unknown) =>
  hashText(
    canonical(
      JSON.parse(
        JSON.stringify(catalogue, (key, value: unknown) =>
          key === 'name' || key === 'about' ? undefined : value,
        ),
      ),
    ),
  );
/**
 * Both phones must agree on this before they play. It changes by itself with
 * any price, part or recipe, so two builds never mix. Wording may differ.
 */
export const VERSION = [
  CONTRACT,
  RULES,
  fingerprint([TICK_RATE, GOODS, RECIPES, MODULES, BLUEPRINTS, STARTER, PRACTICE_STARTER, PROSPECTOR, MINER, COURIER]),
].join('.');

/** What the whole table can see besides the match itself. */
export interface Table {
  phase: SessionPhase;
  lobby: LobbyView;
  pause: PauseView | null;
  /** The newest tick stored on the host phone. */
  saved: Tick;
}

export type GuestMessage =
  /** Asks for a seat. Every new route starts with one, and `token` names it. */
  | { t: 'hello'; token: string; version: string; name: string; debugNotice?: true }
  | { t: 'command'; epoch: number; envelope: unknown }
  /** The newest view and position the guest holds. Also shows that it is alive. */
  | { t: 'seen'; epoch: number; rev: number; pose: Tick }
  /** A change did not fit. Send everything again. */
  | { t: 'resync'; epoch: number }
  | { t: 'ready'; epoch: number; on: boolean }
  | { t: 'pause'; epoch: number }
  | { t: 'resume'; epoch: number }
  | { t: 'bye' };

export type HostMessage =
  /** The route came back. Say hello again. */
  | { t: 'again' }
  | { t: 'welcome'; token: string; epoch: number; match: string; seat: Seat; next: number; table: Table }
  | { t: 'refused'; token: string; problem: string }
  | { t: 'table'; epoch: number; table: Table }
  /** Changes against revision `rev - 1`. Revision 1 is always a complete view. */
  | { t: 'view'; epoch: number; rev: number; saved: Tick; patch: Patch }
  | { t: 'receipt'; epoch: number; receipt: Receipt }
  /** Nothing new. The host is still there. */
  | { t: 'beat'; epoch: number }
  | { t: 'bye'; problem: string };

type Fields = Record<string, unknown>;
const isRecord = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const text = (v: unknown, most: number) => typeof v === 'string' && v.length <= most;
const isTable = (v: unknown) =>
  isRecord(v) &&
  text(v.phase, 16) &&
  isRecord(v.lobby) &&
  (v.lobby.recording === undefined || typeof v.lobby.recording === 'boolean') &&
  Array.isArray(v.lobby.seats) &&
  isRecord(v.lobby.options) &&
  (v.lobby.options.pirates === undefined || isPirateLevel(v.lobby.options.pirates)) &&
  (v.lobby.options.difficulties === undefined ||
    (Array.isArray(v.lobby.options.difficulties) && v.lobby.options.difficulties.length <= MAX_RIVALS && v.lobby.options.difficulties.every(isDifficulty))) &&
  count(v.saved);

const fromGuest: Record<GuestMessage['t'], (m: Fields) => boolean> = {
  hello: (m) => (m.debugNotice === undefined || m.debugNotice === true) && text(m.token, 64) && text(m.version, 64) && text(m.name, 64),
  // The host reads the envelope itself and answers a broken one.
  command: (m) => count(m.epoch) && isRecord(m.envelope),
  seen: (m) => count(m.epoch) && count(m.rev) && Number.isSafeInteger(m.pose),
  resync: (m) => count(m.epoch),
  ready: (m) => count(m.epoch) && typeof m.on === 'boolean',
  pause: (m) => count(m.epoch),
  resume: (m) => count(m.epoch),
  bye: () => true,
};
const fromHost: Record<HostMessage['t'], (m: Fields) => boolean> = {
  again: () => true,
  welcome: (m) =>
    text(m.token, 64) &&
    count(m.epoch) &&
    text(m.match, 64) &&
    count(m.seat) &&
    count(m.next) &&
    isTable(m.table),
  refused: (m) => text(m.token, 64) && text(m.problem, 400),
  table: (m) => count(m.epoch) && isTable(m.table),
  view: (m) => count(m.epoch) && count(m.rev) && count(m.saved) && Array.isArray(m.patch),
  receipt: (m) => count(m.epoch) && isRecord(m.receipt) && text(m.receipt.id, 64),
  beat: (m) => count(m.epoch),
  bye: (m) => text(m.problem, 400),
};
const read =
  <M>(checks: Record<string, (m: Fields) => boolean>) =>
  (value: unknown): M | null =>
    isRecord(value) && typeof value.t === 'string' && Object.hasOwn(checks, value.t) && checks[value.t](value)
      ? (value as M)
      : null;
/** Null for anything a guest could not have meant. */
export const readGuest = read<GuestMessage>(fromGuest);
export const readHost = read<HostMessage>(fromHost);

const PLAIN = 1;
const PACKED = 2;
const POSES = 3;
/** Shorter messages do not shrink enough to be worth it. */
const WORTH_PACKING = 300;
const MOST_BYTES = 8 * 1024 * 1024;

export function encode(message: GuestMessage | HostMessage): Uint8Array {
  const body = new TextEncoder().encode(JSON.stringify(message));
  if (body.length < WORTH_PACKING) return concat([[PLAIN], body]);
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, body.length);
  return concat([[PACKED], size, deflateSync(body, { level: 4 })]);
}
/** The message inside, or the positions if it is a position frame. Throws on anything damaged. */
export function decode(bytes: Uint8Array): { value: unknown } | { poses: PoseFrame } {
  const body = bytes.subarray(1);
  if (bytes[0] === POSES) return { poses: decodePoses(bytes) };
  if (bytes[0] === PLAIN) return { value: JSON.parse(new TextDecoder().decode(body)) };
  if (bytes[0] !== PACKED || body.length < 5) throw Error('Unknown message.');
  const size = new DataView(body.buffer, body.byteOffset, 4).getUint32(0);
  if (size > MOST_BYTES) throw Error('Oversized message.');
  const out = inflateSync(body.subarray(4), { out: new Uint8Array(size) });
  if (out.length !== size) throw Error('Damaged message.');
  return { value: JSON.parse(new TextDecoder().decode(out)) };
}
function concat(parts: ArrayLike<number>[]) {
  const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const HEAD = 9;
const EACH = 18;
export function encodePoses({ epoch, tick, poses }: PoseFrame): Uint8Array {
  const bytes = new Uint8Array(HEAD + poses.length * EACH);
  const view = new DataView(bytes.buffer);
  bytes[0] = POSES;
  view.setUint32(1, epoch);
  view.setUint32(5, tick);
  poses.forEach(([ship, sighting, x, y, heading], i) => {
    const at = HEAD + i * EACH;
    view.setUint32(at, ship);
    view.setUint32(at + 4, sighting);
    view.setInt32(at + 8, x);
    view.setInt32(at + 12, y);
    view.setUint16(at + 16, heading);
  });
  return bytes;
}
export function decodePoses(bytes: Uint8Array): PoseFrame {
  if (bytes[0] !== POSES || bytes.length < HEAD || (bytes.length - HEAD) % EACH)
    throw Error('Damaged positions.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const poses: PoseFrame['poses'] = [];
  for (let at = HEAD; at < bytes.length; at += EACH)
    poses.push([
      view.getUint32(at),
      view.getUint32(at + 4),
      view.getInt32(at + 8),
      view.getInt32(at + 12),
      view.getUint16(at + 16),
    ]);
  return { epoch: view.getUint32(1), tick: view.getUint32(5), poses };
}

/** Data channels move about 16 KiB at a time safely between every pair of browsers. */
const CHUNK = 12 * 1024;
const MARKER = 0xbf;
export function* chunks(message: Uint8Array): Generator<Uint8Array<ArrayBuffer>> {
  for (let at = 0; at < message.length; at += CHUNK) {
    const part = message.subarray(at, at + CHUNK);
    const frame = new Uint8Array(2 + part.length);
    frame[0] = MARKER;
    frame[1] = Number(at + CHUNK >= message.length);
    frame.set(part, 2);
    yield frame;
  }
}
/** Puts the pieces of one route back together. */
export class Joiner {
  private parts: Uint8Array[] = [];
  private length = 0;
  /** The complete message once its last piece is in. */
  add(frame: Uint8Array): Uint8Array | null {
    if (frame.length < 3 || frame.length > CHUNK + 2 || frame[0] !== MARKER || frame[1] > 1)
      throw Error('Damaged piece.');
    this.length += frame.length - 2;
    if (this.length > MOST_BYTES) throw Error('Oversized message.');
    this.parts.push(frame.subarray(2));
    if (!frame[1]) return null;
    const message = this.parts.length === 1 ? this.parts[0] : concat(this.parts);
    this.parts = [];
    this.length = 0;
    return message;
  }
}
