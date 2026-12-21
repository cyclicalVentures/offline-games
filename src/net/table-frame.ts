import { BitReader, BitWriter } from './bits';

export const MAX_NAME_BYTES = 16;
export const MAX_TEXT_BYTES = 120;
export const SPEED_BLOCKS = 3;
export const SPEED_BLOCK_BYTES = 64;

export enum Signal { Join = 1, Welcome, Receipt, RollCall, Text, SpeedBlock, SpeedRequest, SpeedReport }
export type SpeedSignal = Signal.SpeedBlock | Signal.SpeedRequest | Signal.SpeedReport;
type Address = { from: number; to: number; token: number };
export type TableFrame = Address & (
  { type: Exclude<Signal, SpeedSignal>; body: string } | { type: SpeedSignal; body: Uint8Array }
);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const SIGNATURE = 0x73;

export function encodeTableFrame(frame: Address & { type: Signal; body: string | Uint8Array }): Uint8Array {
  const body = typeof frame.body === 'string' ? encoder.encode(frame.body) : frame.body;
  return new BitWriter().write(SIGNATURE, 8).write(frame.type, 8).write(frame.from, 16)
    .write(frame.to, 16).write(frame.token, 16).writeBytes(body).finish();
}

export function parseTableFrame(bytes: Uint8Array): TableFrame | null {
  if (bytes.length < 8 || bytes[0] !== SIGNATURE) return null;
  const reader = new BitReader(bytes.subarray(1));
  const type = reader.read(8) as Signal;
  const from = reader.read(16);
  const to = reader.read(16);
  const token = reader.read(16);
  if (!from || !token || type < Signal.Join || type > Signal.SpeedReport) return null;
  const body = bytes.subarray(8);
  if (type === Signal.SpeedBlock || type === Signal.SpeedRequest || type === Signal.SpeedReport) {
    if (!to) return null;
    if (type === Signal.SpeedBlock && (body.length !== 1 + SPEED_BLOCK_BYTES || body[0] >= SPEED_BLOCKS)) return null;
    if (type === Signal.SpeedRequest && body.length !== 0) return null;
    if (type === Signal.SpeedReport && (body.length !== 1 || body[0] >= (1 << SPEED_BLOCKS))) return null;
    return { type, from, to, token, body };
  }
  const limit = type === Signal.Text ? MAX_TEXT_BYTES : (type === Signal.Join || type === Signal.Welcome) ? MAX_NAME_BYTES : 0;
  if (body.length > limit || (limit > 0 && !body.length)) return null;
  try { return { type, from, to, token, body: decoder.decode(body) }; }
  catch { return null; }
}
