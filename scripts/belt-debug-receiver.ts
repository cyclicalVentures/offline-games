/** Dedicated TLS upload receiver. No discovery, read route, telemetry or access log. */
import { createHash, createPrivateKey, randomUUID, sign, timingSafeEqual, type KeyObject } from 'node:crypto';
import {
  closeSync, constants, fsyncSync, linkSync, lstatSync, openSync, readdirSync, readFileSync, realpathSync,
  statfsSync, unlinkSync, writeFileSync,
} from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, gzipSync, gunzipSync, inflateRawSync } from 'node:zlib';
import { records, MAX_BYTES, MAX_PACKED } from '../src/games/belt-foundry/debug/format';

export const RESERVE = 500 * 1024 * 1024;
export const STORE_LIMIT = 200_000_000;
const ttl = 14 * 86400_000;
const name = /^[0-9a-f]{64}\.ndjson\.gz$/;
const digest = (input: Buffer | string) => createHash('sha256').update(input).digest();
interface Config {
  directory: string;
  origin: string;
  tokenHash: string;
  signingKey: KeyObject;
  available?: () => number;
}

// Only one gzip member, no filenames, comments, extensions, concatenation or
// trailing padding. Limit actual inflation even if ISIZE has been forged.
export function unpack(body: Buffer) {
  if (body.length < 20 || body.length > MAX_PACKED || body.readUInt32LE(0) !== 0x00088b1f ||
      body.readUInt32LE(body.length - 4) > MAX_BYTES) throw Error('Bad gzip');
  const payload = body.subarray(10, -8);
  const { buffer, engine } = inflateRawSync(payload, { maxOutputLength: MAX_BYTES, info: true }) as unknown as {
    buffer: Buffer; engine: { bytesWritten: number };
  };
  if (engine.bytesWritten !== payload.length || buffer.length !== body.readUInt32LE(body.length - 4)
      || crc32(buffer) !== body.readUInt32LE(body.length - 8)) throw Error('Bad trailer');
  return buffer;
}

export function receiver({ directory, origin, tokenHash, signingKey, available }: Config) {
  const dir = lstatSync(directory);
  const url = new URL(origin);
  if (!isAbsolute(directory) || directory !== realpathSync(directory) || !dir.isDirectory() ||
      (dir.mode & 0o7777) !== 0o700 || dir.uid !== process.getuid?.() || origin !== url.origin ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) ||
      !/^[a-f0-9]{64}$/.test(tokenHash) || signingKey.type !== 'private' || signingKey.asymmetricKeyType !== 'ed25519')
    throw Error('Invalid private receiver configuration');
  const expected = Buffer.from(tokenHash, 'hex');
  const free = available ?? (() => { const s = statfsSync(directory); return s.bavail * s.bsize; });

  function prune() {
    const kept: { path: string; bytes: number }[] = [];
    for (const file of readdirSync(directory)) {
      const temp = /^\.tmp-[0-9a-f-]{36}$/.test(file);
      if (!name.test(file) && !temp) continue;
      const path = join(directory, file);
      const s = lstatSync(path);
      if (!s.isFile() || s.uid !== dir.uid || (s.mode & 0o7777) !== 0o600) throw Error('Unexpected storage entry');
      if (Date.now() - s.mtimeMs >= (temp ? 3600_000 : ttl)) unlinkSync(path);
      else kept.push({ path, bytes: s.size });
    }
    return kept;
  }
  prune();
  let windowStart = Date.now(), attempts = 0, requests = 0, active = 0;
  function persist(id: string, raw: Buffer) {
    const kept = prune(), path = join(directory, id + '.ndjson.gz');
    const old = kept.find(f => f.path === path);
    if (old) {
      if (old.bytes > MAX_PACKED) throw Error('Stored file oversized');
      const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        if (!gunzipSync(readFileSync(fd), { maxOutputLength: MAX_BYTES }).equals(raw)) throw Error('Mismatch');
      } finally { closeSync(fd); }
    } else {
      const packed = gzipSync(raw, { level: 4, chunkSize: 65536 });
      const used = kept.reduce((n, f) => n + f.bytes, 0);
      // Reject new data without evicting a single unexpired receipt. Budget
      // the full write and a margin for block rounding and directory growth.
      if (packed.length > MAX_PACKED || used + packed.length > STORE_LIMIT || kept.length >= 100 ||
          free() < RESERVE + packed.length + 1024 * 1024) return;
      const temp = join(directory, '.tmp-' + randomUUID());
      const fd = openSync(temp, 'wx', 0o600);
      try {
        try { writeFileSync(fd, packed); fsyncSync(fd); } finally { closeSync(fd); }
        if (free() < RESERVE) return;
        linkSync(temp, path);
      } finally { unlinkSync(temp); }
    }
    const dirFd = openSync(directory, 'r');
    try { fsyncSync(dirFd); } finally { closeSync(dirFd); }
    return { id, signature: sign(null, Buffer.from('belt-log-v1:' + id), signingKey).toString('base64url') };
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const finish = (code: number, body = '') => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Content-Length': Buffer.byteLength(body), Connection: 'close' });
      res.end(body);
    };
    if (Date.now() - windowStart >= 60_000) { windowStart = Date.now(); attempts = requests = 0; }
    if (++requests > 60) return finish(429);
    if (req.url !== '/v1/belt/log' || !['OPTIONS','POST'].includes(req.method ?? '')) return finish(404);
    if (req.headers.origin !== origin) return finish(403);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') {
      const headers = String(req.headers['access-control-request-headers'] ?? '').toLowerCase().split(',');
      if (req.headers['access-control-request-method'] !== 'POST' ||
          !headers.every(v => ['authorization','content-type','x-bundle-id'].includes(v.trim()))) return finish(403);
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Bundle-Id');
      return finish(204);
    }
    if (++attempts > 12 || active >= 2) return finish(429);
    const token = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!timingSafeEqual(digest(token ?? ''), expected) || !token ||
        (req.headersDistinct?.authorization?.length ?? 1) !== 1) return finish(401);
    const id = req.headers['x-bundle-id'];
    if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) return finish(400);
    if (req.headers['content-type'] !== 'application/gzip' || req.headers['content-encoding']) return finish(415);
    const declared = Number(req.headers['content-length']);
    if (req.headers['transfer-encoding'] || !Number.isSafeInteger(declared)) return finish(411);
    if (declared < 20 || declared > MAX_PACKED) return finish(413);
    if (req.headers.expect && req.headers.expect.toLowerCase() !== '100-continue') return finish(417);
    active++;
    try {
      if (req.headers.expect) res.writeContinue();
      const body = Buffer.allocUnsafe(declared);
      let offset = 0;
      for await (const part of req) {
        if (offset + part.length > declared) return finish(413);
        offset += part.copy(body, offset);
      }
      if (offset !== declared) return finish(400);
      let raw: Buffer;
      try {
        raw = unpack(body);
        if (digest(raw).toString('hex') !== id) return finish(400);
        const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw);
        for (const _ of records(text, raw.length)) { /* validate without retaining events */ }
      } catch { return finish(400); }
      try {
        const receipt = persist(id, raw);
        return receipt ? finish(200, JSON.stringify(receipt)) : finish(507);
      } catch { return finish(503); }
    } finally { active--; }
  }
  return { handle, prune };
}

export function tlsServer(service: ReturnType<typeof receiver>, key: Buffer, cert: Buffer) {
  const dispatch = (req: IncomingMessage, res: ServerResponse) => { void service.handle(req, res).catch(() => res.destroy()); };
  const server = createServer({
    key, cert, minVersion: 'TLSv1.2', handshakeTimeout: 8000, headersTimeout: 10_000,
    requestTimeout: 900_000, connectionsCheckingInterval: 2500, maxHeaderSize: 8192,
  }, dispatch);
  // Node otherwise automatically accepts an Expect body before checking auth.
  server.on('checkContinue', dispatch);
  server.on('checkExpectation', dispatch);
  server.on('clientError', (_, socket) => socket.destroy());
  server.maxConnections = 8;
  server.maxRequestsPerSocket = 1;
  server.setTimeout(45_000, socket => socket.destroy());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const need = (key: string) => {
    const value = process.env['BELT_DEBUG_' + key];
    if (!value) throw Error('Missing BELT_DEBUG_' + key);
    return value;
  };
  const origin = need('ORIGIN');
  if (new URL(origin).protocol !== 'https:') throw Error('Production requires HTTPS');
  const service = receiver({
    directory: need('DIR'), origin, tokenHash: need('TOKEN_SHA256'),
    signingKey: createPrivateKey(readFileSync(need('SIGN_KEY'))),
  });
  const server = tlsServer(service, readFileSync(need('TLS_KEY')), readFileSync(need('TLS_CERT')));
  server.listen(8443, '127.0.0.1');
  setInterval(service.prune, 3600_000).unref();
}
