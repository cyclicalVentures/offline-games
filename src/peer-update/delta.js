// Shared by the publisher, the service worker and a phone on either end of
// a transfer. Only the chunk boundaries use this rolling value. All matches
// use SHA-256 and the assembled file must match the signed file digest.
const gear = new Uint32Array(256);
let seed = 0x71c24539;
for (let i = 0; i < gear.length; i++) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  gear[i] = seed;
}
export const PART_LIMIT = 12 * 1024;
export const ENTRY_SIZE = 34;

export function splitFile(bytes) {
  const pieces = [];
  let begin = 0;
  let rolling = 0;
  for (let i = 0; i < bytes.length; i++) {
    rolling = ((rolling << 1) + gear[bytes[i]]) >>> 0;
    const n = i + 1 - begin;
    if (n < PART_LIMIT && (n < 2048 || rolling >>> 20 !== 0)) continue;
    pieces.push(bytes.subarray(begin, i + 1));
    begin = i + 1;
    rolling = 0;
  }
  if (begin < bytes.length) pieces.push(bytes.subarray(begin));
  return pieces;
}

export async function hashBytes(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}

export async function describeFile(bytes) {
  return Promise.all(splitFile(bytes).map(async (part) => [part.length, await hashBytes(part)]));
}

// A phone asks for this compact table only if the whole file isn't on disk.
export function encodeParts(parts) {
  const bytes = new Uint8Array(parts.length * ENTRY_SIZE);
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [length, hash] of parts) {
    view.setUint16(at, length);
    at += 2;
    for (let i = 0; i < 64; i += 2) bytes[at++] = parseInt(hash.slice(i, i + 2), 16);
  }
  return bytes;
}

export function decodeParts(bytes, size) {
  if (!bytes.length || bytes.length % ENTRY_SIZE) throw Error('Incomplete update chunk list.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [];
  let length = 0;
  for (let at = 0; at < bytes.length; at += ENTRY_SIZE) {
    const n = view.getUint16(at);
    if (!n || n > PART_LIMIT || (n < 2048 && at + ENTRY_SIZE < bytes.length))
      throw Error('Invalid update chunk length.');
    length += n;
    const hash = Array.from(bytes.subarray(at + 2, at + ENTRY_SIZE), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
    parts.push([n, hash]);
  }
  if (length !== size) throw Error('Update chunk lengths do not match the file.');
  return parts;
}

export class Inventory {
  files = new Map();
  parts = new Map();
  async add(bytes) {
    const hash = await hashBytes(bytes);
    if (this.files.has(hash)) return;
    this.files.set(hash, bytes);
    const parts = splitFile(bytes);
    if (parts.length === 1) this.parts.set(hash, bytes);
    else await Promise.all(parts.map(async (part) => this.parts.set(await hashBytes(part), part)));
  }
  async scan(cachesToRead) {
    for (const cache of cachesToRead) {
      for (const key of await cache.keys()) {
        if (key.url.endsWith('/.offline-complete')) continue;
        const hit = await cache.match(key);
        if (hit) await this.add(new Uint8Array(await hit.arrayBuffer()));
      }
    }
    return this;
  }
}

// Only accept a complete file. Callers may persist each missing range
// independently and request the remaining bytes over a different transport.
export async function assemble(file, parts, inventory, read) {
  const hit = inventory.files.get(file.hash) ?? inventory.parts.get(file.hash);
  if (hit && hit.length === file.size) return hit;
  const out = new Uint8Array(file.size);
  let at = 0;
  for (const [size, hash] of parts) {
    let bytes = inventory.parts.get(hash) ?? inventory.files.get(hash);
    if (!bytes) {
      bytes = await read(at, size, hash);
      if (bytes.length !== size || (await hashBytes(bytes)) !== hash)
        throw Error('An update chunk failed verification. Retry the update.');
      inventory.parts.set(hash, bytes);
    }
    if (bytes.length !== size || at + size > out.length) throw Error('Wrong update chunk size.');
    out.set(bytes, at);
    at += size;
  }
  if (at !== file.size || (await hashBytes(out)) !== file.hash)
    throw Error('The updated file did not verify.');
  inventory.files.set(file.hash, out);
  return out;
}

// The release stamp is a UTC build time, not a sortable version suffix.
// Automatic sharing is confined to the same major and a nondecreasing core.
export function canAdvance(current, next) {
  if (!current || !Number.isSafeInteger(current.built) || !(next.built > current.built) ||
      current.version === next.version) return false;
  const core = v => /^([0-9]+)\.([0-9]+)\.([0-9]+)-/.exec(v)?.slice(1).map(Number);
  const a = core(current.version), b = core(next.version);
  return !!(a && b && a.every(Number.isSafeInteger) && b.every(Number.isSafeInteger) &&
    a[0] === b[0] && (b[1] > a[1] || (b[1] === a[1] && b[2] >= a[2])));
}
