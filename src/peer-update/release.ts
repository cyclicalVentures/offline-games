import { numericVersion } from '../pwa/version.js';
import { unzlibSync } from 'fflate';
import publisher from './publisher.json';

export const MANIFEST_LIMIT = 65535; // The offer carries the length in two bytes.
export interface Asset {
  path: string;
  size: number;
  hash: string;
  parts?: number;
  partsHash?: string;
}
export interface Release {
  format: 1;
  version: string;
  built: number;
  files: Asset[];
}
export { hashBytes as digest } from './delta.js';
export const verifyRelease = (envelope: Uint8Array) => verifyPublisher(envelope, publisher);
export async function verifyPublisher(envelope: Uint8Array, publicKey: JsonWebKey): Promise<Release> {
  if (envelope.length <= 64 || envelope.length > MANIFEST_LIMIT) throw new Error('Invalid update manifest.');
  const body = unzlibSync(envelope.subarray(64), { out: new Uint8Array(128 * 1024 + 1) });
  if (body.length > 128 * 1024) throw new Error('Update manifest too large.');
  const key = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'verify',
  ]);
  if (
    !(await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      envelope.slice(0, 64),
      new Uint8Array(body),
    ))
  )
    throw new Error('This update does not have the Offline Games release signature.');
  const r: Release = JSON.parse(new TextDecoder().decode(body));
  if (
    r.format !== 1 ||
    !/^\d+\.\d+\.\d+-[\w.-]{1,64}$/.test(r.version) ||
    !numericVersion(r.version) ||
    !Number.isSafeInteger(r.built) ||
    r.built <= 0 ||
    !Array.isArray(r.files) ||
    r.files.length > 1024 ||
    !r.files.some((f) => f.path === 'index.html') ||
    new Set(r.files.map((f) => f.path)).size !== r.files.length ||
    r.files.some(
      (f) =>
        !/^([\w-]+\/)*[\w-]+[\w.-]*$/.test(f.path) ||
        ['sw.js', 'peer-release.bin', 'version.json'].includes(f.path) ||
        !Number.isSafeInteger(f.size) ||
        f.size < 0 ||
        (f.parts !== undefined &&
          (!Number.isInteger(f.parts) ||
            f.parts < 2 ||
            !/^[a-f0-9]{64}$/.test(f.partsHash ?? '') ||
            f.parts > Math.ceil(f.size / 2048) ||
            f.parts * 12288 < f.size)) ||
        !/^[a-f0-9]{64}$/.test(f.hash),
    ) ||
    r.files.reduce((n, f) => n + f.size, 0) > 64 * 1024 * 1024
  )
    throw new Error('Unsupported update format.');
  return r;
}
export const urlAt = (scope: string, path: string) => new URL(path, scope).href;
export const cachePrefix = (scope: string) => 'last-light:' + scope + ':';
export async function installed(scope: string) {
  const found = [];
  for (const name of await caches.keys()) {
    if (!name.startsWith(cachePrefix(scope))) continue;
    const cache = await caches.open(name),
      marker = await cache.match(urlAt(scope, '.offline-complete'));
    if (marker) {
      const { built, version } = await marker.json();
      found.push({ cache, built: Number(built), version: String(version) });
    }
  }
  return found.sort((a, b) => b.built - a.built);
}
export async function sharing(scope: string) {
  const current = (await installed(scope))[0];
  const entry = await current?.cache.match(urlAt(scope, 'peer-release.bin'));
  if (!entry) throw new Error('Install a build with update sharing online first.');
  const envelope = new Uint8Array(await entry.arrayBuffer()),
    release = await verifyRelease(envelope);
  if (release.version !== current.version || release.built !== current.built)
    throw new Error('The saved build and its manifest do not match.');
  return { cache: current.cache, envelope, release };
}
export function assetResponse(f: Asset, bytes: Uint8Array) {
  const mime: Record<string, string> = {
    html: 'text/html',
    js: 'application/javascript',
    css: 'text/css',
    svg: 'image/svg+xml',
    json: 'application/json',
    webmanifest: 'application/manifest+json',
    woff2: 'font/woff2',
    webp: 'image/webp',
    png: 'image/png',
    wasm: 'application/wasm',
    md: 'text/plain',
    txt: 'text/plain',
  };
  return new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': mime[f.path.split('.').at(-1)!] ?? 'application/octet-stream' },
  });
}
