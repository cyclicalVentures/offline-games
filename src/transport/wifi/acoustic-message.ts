import { fromBase32 } from './signaling';

// What travels by sound. Two phones that already know each other only miss what
// is new for this connection: the one-time user name and password, the full
// fingerprint of the encrypted channel and the local addresses. Everything else
// in a browser's description is the same every time and is written back in on
// arrival. Names, keys and game state never travel here.

export const Kind = { call: 0x51, open: 0x52, answer: 0x53, here: 0x54 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
const tagSize = 4;
const nameChars = 4,
  passChars = 24,
  secretBytes = ((nameChars + passChars) * 6) / 8,
  printBytes = 32;
const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** How many addresses of each sort go along. One that works on either side is enough. */
const most = { v4: 4, name: 2, v6: 2 };

type Address = { sort: 'v4' | 'name' | 'v6'; bytes: number[]; port: number; cost: number; rank: number };

function v6Bytes(text: string) {
  const [head, tail, more] = text.split('::');
  const words = (s?: string) => (s ? s.split(':') : []).map((w) => (/^[0-9a-f]{1,4}$/i.test(w) ? parseInt(w, 16) : NaN));
  const a = words(head),
    b = words(tail);
  const gap = tail === undefined ? 0 : 8 - a.length - b.length;
  const all = [...a, ...Array<number>(Math.max(0, gap)).fill(0), ...b];
  if (more !== undefined || all.length !== 8 || all.some(Number.isNaN)) return;
  return all.flatMap((w) => [w >> 8, w & 255]);
}
function address(line: string): Address | undefined {
  // TCP lines from a browser only ever dial out, so two browsers cannot use them.
  const m = line.match(/^a=candidate:\S+ 1 udp (\d+) (\S+) (\d+) typ host(?:\s|$)/i);
  if (!m) return;
  const [, rank, host, port] = m;
  const rest = { port: +port, rank: +rank, cost: +(line.match(/ network-cost (\d+)/)?.[1] ?? 0) };
  if (!(rest.port > 0 && rest.port < 65536)) return;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const bytes = host.split('.').map(Number);
    return bytes.every((b) => b < 256) ? { sort: 'v4', bytes, ...rest } : undefined;
  }
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.local$/.test(host))
    return { sort: 'name', bytes: host.slice(0, 36).replace(/-/g, '').match(/../g)!.map((x) => parseInt(x, 16)), ...rest };
  const bytes = host.includes(':') ? v6Bytes(host) : undefined;
  return bytes && { sort: 'v6', bytes, ...rest };
}

/** The changing part of a browser's description, or nothing when it has something this form cannot carry. */
export function shrink(description: RTCSessionDescriptionInit): Uint8Array<ArrayBuffer> | undefined {
  const sdp = description.sdp ?? '';
  const value = (key: string) => sdp.match(new RegExp('^a=' + key + ':(\\S+)\\s*$', 'm'))?.[1];
  const secret = (value('ice-ufrag') ?? '') + (value('ice-pwd') ?? '');
  const print = sdp.match(/^a=fingerprint:sha-256 ([0-9a-f]{2}(?::[0-9a-f]{2}){31})\s*$/im)?.[1];
  const setup = value('setup');
  if (
    value('ice-ufrag')?.length !== nameChars ||
    secret.length !== nameChars + passChars ||
    [...secret].some((c) => !base64.includes(c)) ||
    !print ||
    value('mid') !== '0' ||
    value('sctp-port') !== '5000' ||
    (description.type === 'offer' ? setup !== 'actpass' : setup !== 'active' && setup !== 'passive')
  )
    return;
  // Wi-Fi first: a phone lists its mobile network too, at a higher cost.
  const found = sdp
    .split(/\r?\n/)
    .flatMap((line) => address(line) ?? [])
    .sort((a, b) => a.cost - b.cost || b.rank - a.rank);
  const pick = (sort: Address['sort'], n: number) => found.filter((a) => a.sort === sort).slice(0, n);
  const v4 = pick('v4', most.v4),
    names = pick('name', most.name);
  // A long address costs a quarter of a second. It is only needed on a network
  // where this phone has no short one: the other phone then dials it from its own.
  const v6 = pick('v6', most.v6).filter((a) => ![...v4, ...names].some((b) => b.cost <= a.cost));
  const all = [...v4, ...names, ...v6];
  if (!all.length) return;
  const bytes = [v4.length | (names.length << 3) | (v6.length << 5) | (setup === 'passive' ? 128 : 0)];
  let bits = 0,
    held = 0;
  for (const c of secret) {
    held = (held << 6) | base64.indexOf(c);
    bits += 6;
    if (bits >= 8) bytes.push((held >> (bits -= 8)) & 255);
    held &= 255;
  }
  bytes.push(...print.split(':').map((x) => parseInt(x, 16)));
  for (const a of all) bytes.push(...a.bytes, a.port >> 8, a.port & 255);
  return Uint8Array.from(bytes);
}

/** Writes the full description back, as both browser engines accept it. */
export function grow(bytes: Uint8Array, type: 'offer' | 'answer'): RTCSessionDescriptionInit | undefined {
  const flags = bytes[0];
  const count = { v4: flags & 7, name: (flags >> 3) & 3, v6: (flags >> 5) & 3 };
  const fixed = 1 + secretBytes + printBytes;
  if (
    !(count.v4 + count.name + count.v6) ||
    (type === 'offer' && flags & 128) ||
    bytes.length !== fixed + count.v4 * 6 + (count.name + count.v6) * 18
  )
    return;
  let secret = '';
  for (let i = 1; i <= secretBytes; i += 3) {
    const three = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    for (const shift of [18, 12, 6, 0]) secret += base64[(three >> shift) & 63];
  }
  const hex = (part: Uint8Array) => Array.from(part, (b) => b.toString(16).padStart(2, '0'));
  const print = hex(bytes.subarray(1 + secretBytes, fixed)).join(':').toUpperCase();
  const lines: string[] = [];
  let at = fixed;
  const take = (n: number) => bytes.subarray(at, (at += n));
  for (const [sort, n] of Object.entries(count))
    for (let i = 0; i < n; i++) {
      const raw = take(sort === 'v4' ? 4 : 16);
      const host =
        sort === 'v4'
          ? raw.join('.')
          : sort === 'name'
            ? hex(raw).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-') + '.local'
            : hex(raw).join('').match(/.{4}/g)!.map((w) => parseInt(w, 16).toString(16)).join(':');
      const [high, low] = take(2);
      const port = (high << 8) | low;
      if (!port) return;
      // Same order as the sender's: an earlier address is tried first.
      const rank = 126 * 2 ** 24 + (65535 - lines.length) * 256 + 255;
      lines.push(`a=candidate:${lines.length + 1} 1 udp ${rank} ${host} ${port} typ host`);
    }
  const sdp = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...lines,
    'a=ice-ufrag:' + secret.slice(0, nameChars),
    'a=ice-pwd:' + secret.slice(nameChars),
    'a=ice-options:trickle',
    'a=fingerprint:sha-256 ' + print,
    'a=setup:' + (type === 'offer' ? 'actpass' : flags & 128 ? 'passive' : 'active'),
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');
  return { type, sdp };
}

/** Who a message is between. Phones only learn each other's id over an encrypted link they both proved. */
export interface Between {
  host?: string;
  guest?: string;
  /** For an answer: the call it belongs to. */
  call?: Uint8Array;
}
async function mark(kind: number, body: Uint8Array, { host = '', guest = '', call }: Between) {
  const who = new TextEncoder().encode(['Offline Games sound 1', kind, host, guest, ''].join('\n'));
  const all = new Uint8Array(who.length + (call?.length ?? 0) + body.length);
  all.set(who);
  if (call) all.set(call, who.length);
  all.set(body, who.length + (call?.length ?? 0));
  return new Uint8Array(await crypto.subtle.digest('SHA-256', all)).subarray(0, tagSize);
}

/** Adds four bytes that only phones knowing both ids can make or recognize. They differ in every message. */
export async function seal(kind: Kind, body: Uint8Array, between: Between) {
  const message = new Uint8Array(1 + body.length + tagSize);
  message[0] = kind;
  message.set(body, 1);
  message.set(await mark(kind, body, between), 1 + body.length);
  return message;
}
export function kindOf(message: Uint8Array): Kind | undefined {
  return message.length > 1 + tagSize ? Object.values(Kind).find((k) => k === message[0]) : undefined;
}
export const bodyOf = (message: Uint8Array) => message.subarray(1, -tagSize);
/** The first of these pairs the message was made for. */
export async function sealedFor<T extends Between>(message: Uint8Array, choices: readonly T[]) {
  for (const between of choices) {
    const tag = await mark(message[0], bodyOf(message), between);
    if (tag.every((b, i) => b === message[message.length - tagSize + i])) return between;
  }
}
export const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

// The older form: the whole compressed QR text in numbered parts. Phones with
// version 0.10.0 or earlier know only this one.
export const oldHeader = 13,
  oldPart = 192;
const oldMost = 8;
export const offer = 1,
  answer = 2,
  receipt = 128;
export function fragments(code: string, id: string, kind: number) {
  const raw = fromBase32(code.slice(4));
  const count = Math.ceil(raw.length / oldPart);
  if (!count || count > oldMost) throw Error('Too many Wi-Fi addresses for sound. Use QR.');
  return Array.from({ length: count }, (_, i) => {
    const data = raw.subarray(i * oldPart, (i + 1) * oldPart);
    const frame = new Uint8Array(oldHeader + data.length);
    frame.set([0x44, 0x31, kind, i, count, ...id.match(/../g)!.map((x) => parseInt(x, 16))]);
    frame.set(data, oldHeader);
    return frame;
  });
}
export function parseFragment(b: Uint8Array) {
  const kind = b[2],
    index = b[3],
    total = b[4];
  if (
    b[0] !== 0x44 ||
    b[1] !== 0x31 ||
    ![offer, answer, offer | receipt, answer | receipt].includes(kind) ||
    total > oldMost ||
    index >= total ||
    b.length < oldHeader ||
    b.length > oldHeader + oldPart ||
    (kind & receipt
      ? b.length !== oldHeader
      : b.length === oldHeader || (index !== total - 1 && b.length !== oldHeader + oldPart))
  )
    return;
  const id = Array.from(b.slice(5, oldHeader), (v) => v.toString(16).padStart(2, '0')).join('');
  return { kind, index, total, id };
}

/** An offer number for the older form that tells a phone which knows this one: a short call works too. */
export async function markedId(host: string) {
  const random = crypto.getRandomValues(new Uint8Array(4));
  return hexOf([...random, ...(await mark(0, random, { host }))]);
}
export async function hasMark(id: string, hosts: readonly string[]) {
  const b = Uint8Array.from(id.match(/../g)!, (x) => parseInt(x, 16));
  for (const host of hosts) if (same(await mark(0, b.subarray(0, 4), { host }), b.subarray(4))) return true;
  return false;
}
const hexOf = (b: number[]) => b.map((v) => v.toString(16).padStart(2, '0')).join('');
