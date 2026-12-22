import type { Link } from '../net/link';
import { PeerRate } from '../net/rate-control';
import { controlFor, profileId, profileFromId, type WireMode } from '../modem/params';
import { ChunkStore } from './chunks';
import {
  assetResponse,
  cachePrefix,
  digest,
  installed,
  MANIFEST_LIMIT,
  sharing,
  urlAt,
  verifyRelease,
  type Release,
} from './release';

const HELLO = 1,
  OFFER = 2,
  GET = 3,
  DATA = 4,
  DONE = 5,
  MANIFEST = 65535,
  HEADER = 16;
function packet(type: number, session: number, file = 0, offset = 0, length = 0, bytes = new Uint8Array(0)) {
  const b = new Uint8Array(HEADER + bytes.length),
    v = new DataView(b.buffer);
  b.set([76, 85, 1, type]);
  v.setUint32(4, session);
  v.setUint16(8, file);
  v.setUint32(10, offset);
  v.setUint16(14, length);
  b.set(bytes, HEADER);
  return b;
}
function parse(b: Uint8Array) {
  if (b.length < HEADER || b[0] !== 76 || b[1] !== 85 || b[2] !== 1) return;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    type: b[3],
    session: v.getUint32(4),
    file: v.getUint16(8),
    offset: v.getUint32(10),
    length: v.getUint16(14),
    body: b.slice(HEADER),
  };
}
type Frame = NonNullable<ReturnType<typeof parse>>;
export interface TransferStatus {
  text: string;
  done?: number;
  total?: number;
  version?: string;
}
type Progress = (s: TransferStatus) => void;
interface WorkerReply {
  version: string;
  cache?: string;
}
async function updateWorker(message: Record<string, unknown> = {}): Promise<WorkerReply> {
  const worker = navigator.serviceWorker.controller;
  if (!worker) throw new Error('Open the installed game to activate the verified update.');
  return new Promise((resolve, reject) => {
    const ports = new MessageChannel();
    const timer = setTimeout(() => {
      ports.port1.close();
      reject(new Error('The update is saved. Reopen the game to finish.'));
    }, 30000);
    ports.port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      ports.port1.close();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.postMessage({ type: 'last-light-peer-ready', ...message }, [ports.port2]);
  });
}
const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const channels = (link: Link) => [
  0,
  ...(link.recoveryChannel !== undefined && link.supportsChannel?.(link.recoveryChannel) !== false
    ? [link.recoveryChannel]
    : []),
];
const sizeFor = (link: Link, mode: WireMode) =>
  Math.min(
    link.mtu - HEADER,
    link.medium === 'wifi' ? 12 * 1024 : mode === 'bpsk-75' ? 20 : mode === 'bpsk-150' ? 40 : 88,
  );

export async function sendBuild(scope: string, link: Link, signal: AbortSignal, progress: Progress) {
  const source = await sharing(scope),
    identity = new TextEncoder().encode(await digest(source.envelope));
  signal.throwIfAborted();
  let session: number | undefined,
    lastFile = -1,
    fileBytes = new Uint8Array(),
    serving = false;
  progress({ text: 'Ready to send ' + source.release.version + '. Open Receive on the other phone.' });
  link.listen(channels(link));
  return new Promise<void>((resolve, reject) => {
    const stop = (err?: unknown) => {
      link.onFrame = null;
      signal.removeEventListener('abort', abort);
      if (err) reject(err);
      else resolve();
    };
    const abort = () => stop(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    link.onFrame = (bytes, channel, mode = 'qpsk') => {
      const m = parse(bytes);
      if (!m || serving || (m.type !== HELLO && m.session !== session)) return;
      serving = true;
      void (async () => {
        if (link.medium !== 'wifi') await delay(400);
        signal.throwIfAborted();
        if (m.type === HELLO) {
          session = m.session;
          await link.send(
            packet(OFFER, m.session, MANIFEST, 0, source.envelope.length, identity),
            channel,
            undefined,
            mode,
          );
        } else if (m.type === GET) {
          if (
            m.body.length !== 9 ||
            !identity.subarray(0, 8).every((v, i) => v === m.body[i + 1]) ||
            m.length < 1 ||
            m.length > link.mtu - HEADER
          )
            return;
          if (m.file !== MANIFEST && m.file >= source.release.files.length) return;
          if (m.file !== lastFile) {
            if (m.file === MANIFEST) fileBytes = new Uint8Array(source.envelope);
            else {
              const asset = source.release.files[m.file],
                response = await source.cache.match(urlAt(scope, asset.path));
              if (!response) throw new Error(asset.path + ' is missing from this phone.');
              fileBytes = new Uint8Array(await response.arrayBuffer());
            }
            lastFile = m.file;
          }
          if (m.offset >= fileBytes.length) return;
          const requestedMode = profileFromId(m.body[0]);
          if (!requestedMode) return;
          const data = fileBytes.slice(m.offset, m.offset + m.length);
          await link.send(
            packet(DATA, m.session, m.file, m.offset, data.length, data),
            channel,
            undefined,
            requestedMode,
          );
          progress({
            text:
              m.file === MANIFEST
                ? 'Sending the signed file list.'
                : 'Sending ' + source.release.files[m.file].path,
            done: m.offset + data.length,
            total: fileBytes.length,
          });
        } else if (m.type === DONE) {
          progress({ text: 'The other phone verified the update.' });
          stop();
        }
      })()
        .catch(stop)
        .finally(() => {
          serving = false;
        });
    };
  });
}
export async function receiveBuild(scope: string, link: Link, signal: AbortSignal, progress: Progress) {
  const db = await ChunkStore.open(scope),
    session = crypto.getRandomValues(new Uint32Array(1))[0],
    paths = channels(link),
    rate = new PeerRate();
  link.listen(paths);
  let sourceTag = new Uint8Array(8);
  let answer: ((m: Frame) => void) | undefined,
    channelIndex = 0;
  link.onFrame = (bytes) => {
    const m = parse(bytes);
    if (m?.session === session) answer?.(m);
  };
  async function exchange(file: number, offset: number, remaining: number, discover = false): Promise<Frame> {
    for (let tries = 0; tries < 12; tries++) {
      signal.throwIfAborted();
      const mode = rate.next,
        length = discover ? 0 : Math.min(remaining, sizeFor(link, mode));
      const req = packet(
        discover ? HELLO : GET,
        session,
        file,
        offset,
        length,
        discover ? new Uint8Array() : Uint8Array.of(profileId(mode), ...sourceTag),
      );
      let receive!: (m: Frame | null) => void;
      const received = new Promise<Frame | null>((r) => {
        receive = r;
      });
      const abort = () => receive(null);
      signal.addEventListener('abort', abort, { once: true });
      answer = (m) => {
        if (
          discover
            ? m.type === OFFER && m.body.length === 64 && m.length > 64 && m.length <= MANIFEST_LIMIT
            : m.type === DATA &&
              m.file === file &&
              m.offset === offset &&
              m.body.length === length &&
              m.length === length
        )
          receive(m);
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        if (link.medium !== 'wifi') await delay(400);
        await link.send(req, paths[channelIndex], undefined, controlFor(mode));
        signal.throwIfAborted();
        // Include the burst at the requested return rate and microphone turnaround.
        const timeout =
          link.medium === 'wifi'
            ? 1800
            : 1000 +
              link.airtimeMs(HEADER + (discover ? 64 : length), discover ? controlFor(mode) : mode) * 1.4;
        timer = setTimeout(() => receive(null), timeout);
        const result = await received;
        signal.throwIfAborted();
        rate.observe(mode, result ? 1 : 0);
        if (result) return result;
        progress({ text: 'Waiting for the other phone. Retrying the last chunk…' });
        if (tries % 2 === 1) channelIndex = (channelIndex + 1) % paths.length;
      } finally {
        clearTimeout(timer);
        answer = undefined;
        signal.removeEventListener('abort', abort);
      }
    }
    throw new Error('Link interrupted. Your chunks are saved. Reconnect and choose Receive.');
  }
  try {
    progress({ text: 'Listening for a phone sharing an update…' });
    const offer = await exchange(MANIFEST, 0, 0, true),
      id = new TextDecoder().decode(offer.body);
    sourceTag = offer.body.slice(0, 8);
    if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid update identifier.');
    async function confirm() {
      // A lost final receipt cannot undo a build that has already been committed.
      try {
        if (link.medium !== 'wifi') await delay(400);
        await link.send(packet(DONE, session), paths[channelIndex], undefined, controlFor(rate.next));
      } catch {
        /* The other phone can confirm the installed version on reconnect. */
      }
    }
    async function alreadyInstalled(version: string) {
      const running = document.querySelector<HTMLMetaElement>('meta[name="last-light-build"]')?.content;
      const ready = running === version ? undefined : (await updateWorker()).version;
      await db.finishRelease(id);
      await confirm();
      progress({
        text: ready ? 'Build ' + ready + ' is ready offline.' : 'Both phones already have ' + version + '.',
        version: ready,
      });
    }
    const existing = await installed(scope);
    const localManifest = await existing[0]?.cache.match(urlAt(scope, 'peer-release.bin'));
    if (localManifest) {
      const bytes = new Uint8Array(await localManifest.arrayBuffer());
      if (
        bytes.length === offer.length &&
        (await digest(bytes)) === id &&
        (await verifyRelease(bytes)).version === existing[0].version
      ) {
        await alreadyInstalled(existing[0].version);
        return;
      }
    }
    async function collect(index: number, size: number, label: string, base: number, total: number) {
      const key = id + '/' + index;
      let offset = await db.offset(key);
      if (offset > size) {
        await db.remove(key);
        offset = 0;
      }
      while (offset < size) {
        progress({ text: label, done: base + offset, total });
        const m = await exchange(index, offset, size - offset);
        await db.append(key, offset, m.body);
        offset = await db.offset(key);
      }
      return db.bytes(key, size);
    }
    const envelope = await collect(
      MANIFEST,
      offer.length,
      'Receiving the signed file list.',
      0,
      offer.length,
    );
    let release: Release;
    try {
      if ((await digest(envelope)) !== id) throw new Error('The file list was damaged in transit.');
      release = await verifyRelease(envelope);
    } catch (error) {
      await db.remove(id + '/' + MANIFEST);
      throw error;
    }
    if (existing[0] && existing[0].built >= release.built) {
      if (existing[0].version !== release.version) throw new Error('This phone already has a newer build.');
      await alreadyInstalled(release.version);
      return;
    }
    // A worker-owned cache survives WebKit closing the last window. The original
    // sharing worker acknowledges this request with just its installed version.
    const workerCache = (await updateWorker({ operation: 'stage', id })).cache;
    const cache = await caches.open(workerCache ?? cachePrefix(scope) + 'peer-' + id);
    async function save(path: string, response: Response) {
      if (!workerCache) {
        await cache.put(urlAt(scope, path), response);
        return;
      }
      await updateWorker({
        operation: 'file',
        id,
        path,
        mime: response.headers.get('Content-Type'),
        bytes: await response.arrayBuffer(),
      });
    }
    const total = release.files.reduce((n, f) => n + f.size, 0);
    let done = 0;
    for (const [index, f] of release.files.entries()) {
      signal.throwIfAborted();
      const url = urlAt(scope, f.path),
        key = id + '/' + index;
      let verified = false;
      for (const source of [cache, ...existing.map((c) => c.cache)]) {
        const hit = await source.match(url);
        if (!hit) continue;
        const bytes = new Uint8Array(await hit.arrayBuffer());
        if (bytes.length !== f.size || (await digest(bytes)) !== f.hash) continue;
        if (source !== cache) await save(f.path, assetResponse(f, bytes));
        verified = true;
        break;
      }
      if (!verified) {
        const bytes = await collect(index, f.size, 'Receiving ' + f.path, done, total);
        if ((await digest(bytes)) !== f.hash) {
          await db.remove(key);
          throw new Error(f.path + ' did not verify. Reconnect to receive this file again.');
        }
        await save(f.path, assetResponse(f, bytes));
      }
      // WebKit can discard a window's partial CacheStorage when the last tab closes.
      // Keep all received chunks in IndexedDB until the worker has accepted the complete release.
      done += f.size;
      progress({ text: 'Verified ' + f.path, done, total });
    }
    // A service worker can only select a cache once this final marker exists.
    await save('peer-release.bin', new Response(new Uint8Array(envelope)));
    if (!workerCache) {
      await cache.put(
        urlAt(scope, '.offline-complete'),
        new Response(JSON.stringify({ built: release.built, version: release.version, peer: true })),
      );
    }
    const ready = (await updateWorker(workerCache ? { operation: 'commit', id, release } : {})).version;
    if (
      ready !== release.version &&
      !(await installed(scope)).some((other) => other.version === ready && other.built > release.built)
    )
      throw new Error('The update is saved. Reopen Receive to finish installing it.');
    await db.finishRelease(id);
    await confirm();
    progress({
      text: 'Build ' + ready + ' is ready offline.',
      done: total,
      total,
      version: ready,
    });
  } finally {
    link.onFrame = null;
    db.close();
  }
}
