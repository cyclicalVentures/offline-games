import { afterEach, expect, it } from 'vitest';
import { createHash, generateKeyPairSync, randomBytes, verify } from 'node:crypto';
import { truncateSync, chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { gzipSync, gunzipSync } from 'node:zlib';
import { receiver, RESERVE, STORE_LIMIT, unpack } from '../../scripts/belt-debug-receiver';
import { MAX_BYTES, MAX_PACKED } from '../../src/games/belt-foundry/debug/format';
import { selectedPair } from '../../src/games/belt-foundry/debug/connection';
import { destination } from '../../src/games/belt-foundry/debug/send';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
const good = [
  { format: 1, build: 'development', schema: 16, rules: '16.35', seed: 7, mode: 'warp', role: 'host',
    practice: false, minutes: 0, players: ['human'], start: 0, time: 700 },
  [0,700,'start',0,[0]], [20,2700,'saved',20,0,2,[0]],
].map(v => JSON.stringify(v)).join('\n') + '\n';

function testReceiver(available = () => 1024 ** 3) {
  const directory = mkdtempSync(join(tmpdir(),'log-intake-'));
  dirs.push(directory);
  const origin = 'https://example.invalid';
  const token = randomBytes(32).toString('hex');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const config = { directory, origin, available, tokenHash: hash(token), signingKey: privateKey };
  const service = receiver(config);
  const handle = async ({ method = 'POST', url = '/v1/belt/log', from = origin, value = token, raw = good,
    id = hash(raw), bytes = gzipSync(raw), declared = bytes.length, type = 'application/gzip', uploadIp = '127.0.0.1' }: {
      method?: string; url?: string; from?: string; value?: string; raw?: string;
      id?: string; bytes?: Buffer; declared?: number; type?: string; uploadIp?: string;
    } = {}) => {
    const req = Object.assign(Readable.from([bytes]), {
      method, url, socket: { remoteAddress: uploadIp }, headers: { 'x-forwarded-for': uploadIp, origin: from, 'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type,x-bundle-id', authorization: 'Bearer ' + value, 'x-bundle-id': id, 'content-type': type, 'content-length': declared },
    });
    let code = 0, body = '';
    const headers: Record<string, string> = {};
    const res = {
      writeHead: (n: number) => { code = n; },
      setHeader: (key: string, value: string) => { headers[key] = value; },
      end: (result: string) => { body = result; },
    };
    await service.handle(req as unknown as IncomingMessage, res as unknown as ServerResponse);
    return { code, body, headers };
  };
  return { handle, publicKey, directory, config, service };
}

it('keeps one private, bounded, signed artifact for repeated canonical data', async () => {
  const { handle, directory, publicKey } = testReceiver();
  const sent = await handle();
  expect(sent.code).toBe(200);
  const receipt = JSON.parse(sent.body);
  expect(receipt.id).toBe(hash(good));
  expect(verify(null, Buffer.from('belt-log-v1:' + receipt.id), publicKey, Buffer.from(receipt.signature, 'base64url'))).toBe(true);
  expect((await handle({ bytes: gzipSync(good, { level: 0 }) })).body).toBe(sent.body);
  const file = join(directory, hash(good) + '.ndjson.gz');
  expect(readdirSync(directory)).toHaveLength(1);
  expect(statSync(file).mode & 0o777).toBe(0o600);
  expect(gunzipSync(readFileSync(file)).toString()).toBe(good);
});
it('keeps the selected match endpoints and counters unchanged after uploading and retrying on different networks', async () => {
  const { handle, directory } = testReceiver();
  const report = new Map<string, Record<string, unknown>>([
    ['wire', { type: 'transport', selectedCandidatePairId: 'match' }],
    ['match', { type: 'candidate-pair', state: 'succeeded', localCandidateId: 'here', remoteCandidateId: 'there',
      currentRoundTripTime: 0.036, bytesSent: 1000, bytesReceived: 240, packetsSent: 17, packetsReceived: 8 }],
    ['here', { address: '192.0.2.8', candidateType: 'host', protocol: 'udp', port: 8000 }],
    ['there', { address: '2001:db8::4', candidateType: 'srflx', protocol: 'udp', port: 9000 }],
  ]);
  const first = [4, 1100, 'peer', 1, 1, ...selectedPair(report, 6)!];
  report.set('here', { address: 'game.local', candidateType: 'host', protocol: 'udp' });
  report.set('there', { address: '198.51.100.7', candidateType: 'relay', protocol: 'tcp' });
  const relay = [8, 1500, 'peer', 1, 2, ...selectedPair(report, 0)!];
  report.set('here', { address: null, candidateType: 'host', protocol: 'udp' });
  report.delete('there');
  const hidden = [12, 1900, 'peer', 1, 3, ...selectedPair(report, 0)!];
  const raw = [
    { ...JSON.parse(good.split('\n')[0]), format: 2, names: ['Host', 'Guest'], players: ['human', 'human'] },
    [0,700,'start',0,[0,0]], first, relay, hidden, [20,2700,'saved',20,0,2,[0,0]],
  ].map(v => JSON.stringify(v)).join('\n') + '\n';
  const sent = await handle({ raw, uploadIp: '203.0.113.10' });
  expect(sent.code).toBe(200);
  expect((await handle({ raw, uploadIp: '203.0.113.11' })).body).toBe(sent.body);
  expect(readdirSync(directory)).toEqual([hash(raw) + '.ndjson.gz']);
  const stored = gunzipSync(readFileSync(join(directory, hash(raw) + '.ndjson.gz'))).toString();
  expect(stored).toBe(raw);
  expect(stored).not.toContain('203.0.113.');
  expect(stored.split('\n').slice(2,5).map(row => JSON.parse(row))).toEqual([
    [4,1100,'peer',1,1,['192.0.2.8',8000,'host','udp','ip'],['2001:db8::4',9000,'srflx','udp','ip'],[36,1000,240,17,8,6]],
    [8,1500,'peer',1,2,['game.local',0,'host','udp','hostname'],['198.51.100.7',0,'relay','tcp','ip'],[36,1000,240,17,8,0]],
    [12,1900,'peer',1,3,[null,0,'host','udp','hidden'],[null,0,'unknown','unknown','hidden'],[36,1000,240,17,8,0]],
  ]);
});
it('rejects missing credentials, wrong origins, arbitrary paths and public reads', async () => {
  const { handle, directory } = testReceiver();
  expect((await handle({ method: 'GET' })).code).toBe(404);
  expect((await handle({ method: 'GET', url: '/v1/belt/log/' + hash(good) })).code).toBe(404);
  expect((await handle({ url: '/v1/belt/log?token=test' })).code).toBe(404);
  expect((await handle({ value: '' })).code).toBe(401);
  expect((await handle({ value: 'x'.repeat(32) })).code).toBe(401);
  const other = await handle({ from: 'https://example.invalid.evil.invalid' });
  expect(other.code).toBe(403);
  expect(other.headers).not.toHaveProperty('Access-Control-Allow-Origin');
  expect((await handle({ method: 'OPTIONS' })).headers['Access-Control-Allow-Origin']).toBe('https://example.invalid');
  expect((await handle({ id: '../secret' })).code).toBe(400);
  expect((await handle({ id: '0'.repeat(64) })).code).toBe(400);
  expect((await handle({ type: 'text/html' })).code).toBe(415);
  expect(readdirSync(directory)).toHaveLength(0);
});
it('rejects compressed and decoded oversize, malformed, unknown and identifying data', async () => {
  const { handle, directory } = testReceiver();
  expect((await handle({ declared: MAX_PACKED + 1 })).code).toBe(413);
  expect((await handle({ bytes: Buffer.alloc(MAX_PACKED + 1), declared: 0 })).code).toBe(413);
  expect((await handle({ raw: 'x'.repeat(MAX_BYTES + 1) })).code).toBe(400);
  for (const raw of [
    good.replace('"format":1','"format":1,"client":"PII"'), good.replace('"host"', '"guest"'),
    good + '[1,2,"chat","opaque"]\n', good + '[1,2,"order",0,1,1,{"type":"rename","ship":1,"name":"PII"},"ok",[]]\n',
    good.replace('"seed":7','"seed":"extra","seed":7'),
  ]) expect((await handle({ raw })).code).toBe(400);
  expect(readdirSync(directory)).toHaveLength(0);
});
it('limits attempts, private directory modes, count and age', async () => {
  const { handle, service, config, directory } = testReceiver();
  for (let i = 0; i < 12; i++) expect((await handle({ value: '' })).code).toBe(401);
  expect((await handle()).code).toBe(429);
  for (let i = 0; i < 100; i++) writeFileSync(join(directory, hash('x' + i) + '.ndjson.gz'), '', { mode: 0o600 });
  expect(service.prune()).toHaveLength(100);
  expect(readdirSync(directory)).toHaveLength(100);
  const other = join(directory,'unrelated');
  writeFileSync(other, 'ignored');
  utimesSync(other,0,0);
  utimesSync(join(directory, hash('x0') + '.ndjson.gz'), 0, 0);
  expect(service.prune()).toHaveLength(99);
  expect(readFileSync(other,'utf8')).toBe('ignored');
  chmodSync(directory, 0o755);
  expect(() => receiver(config)).toThrow();
});
it('does not enable upload on insecure, redirected or unconfigured targets', () => {
  const key = randomBytes(32).toString('base64url');
  for (const url of ['', 'http://example.invalid/v1/belt/log', 'https://example.invalid/v1/belt/log?anything', 'https://x@example.invalid/v1/belt/log'])
    expect(destination(url, key)).toBeUndefined();
  expect(destination('https://example.invalid/v1/belt/log', key)).toBeDefined();
});

it('keeps the 500 MiB reserve and all live receipts, rejects over-budget writes', async () => {
  let space = RESERVE;
  const { handle, directory } = testReceiver(() => space);
  expect((await handle()).code).toBe(507);
  expect(readdirSync(directory)).toEqual([]);
  space += 32 * 1024 * 1024;
  const saved = await handle();
  space = RESERVE - 1;
  expect((await handle()).body).toBe(saved.body);
  space = 1024 ** 3;
  for (let i = 0; i < 8; ++i) {
    const file = join(directory, hash('cap' + i) + '.ndjson.gz');
    writeFileSync(file,'',{ mode: 0o600 });
    truncateSync(file,STORE_LIMIT / 8);
  }
  expect((await handle({raw:good.replace('"seed":7','"seed":8')})).code).toBe(507);
  expect(readdirSync(directory)).toHaveLength(9);
  expect((await handle()).body).toBe(saved.body);
});

it('checks one gzip member, checksum, honest size and bounded inflation even with forged ISIZE', () => {
  const ok = gzipSync(good);
  const damaged = Buffer.from(ok);
  damaged[damaged.length - 8] ^= 1;
  const bomb = gzipSync(Buffer.alloc(MAX_BYTES + 1));
  bomb.writeUInt32LE(32,bomb.length - 4);
  for (const bytes of [damaged, bomb, Buffer.concat([ok,ok]), Buffer.concat([ok, Buffer.alloc(1)]), ok.subarray(0,30)]) {
    expect(() => unpack(bytes)).toThrow();
  }
});

it('accepts an exact decimal 25 MB document and rejects one more byte', async () => {
  const { handle } = testReceiver();
  const row = JSON.stringify([1,1,'site',Array(11).fill(0), Array(128).fill('a'.repeat(128)), [], []]) + '\n';
  const short = '[1,1,"close"]\n';
  let raw = good + row.repeat(Math.floor((MAX_BYTES - good.length) / row.length) - 1);
  const extra = (MAX_BYTES - raw.length) % short.length;
  raw += short.repeat(Math.floor((MAX_BYTES - raw.length) / short.length) - extra) + short.replace('[1','[10').repeat(extra);
  expect(Buffer.byteLength(raw)).toBe(25_000_000);
  expect(MAX_PACKED).toBe(25_000_000);
  expect((await handle({raw})).code).toBe(200);
  expect((await handle({raw: raw.replace('[1,1,','[10,1,')})).code).toBe(400);
});
