import { canAdvance, versionLabel } from '../pwa/version.js';
import type { Link } from '../net/link';
import { PeerRate } from '../net/rate-control';
import { controlFor, profileId, profileFromId, type WireMode } from '../modem/params';
import {
  assemble,
  describeFile,
  decodeParts,
  encodeParts,
  ENTRY_SIZE,
  Inventory,
  type Part,
} from './delta.js';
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
  // The top bit distinguishes a chunk table from ordinary file ranges.
  TABLE = 0x8000,
  MANIFEST = 65535,
  HEADER = 16;
function fileLabel(path: string) {
  if (path.startsWith('packages/')) return 'Catan Web';
  if (path.startsWith('docs/')) return 'the game guides';
  if (path.startsWith('licenses/')) return 'the licenses';
  if (path.startsWith('icons/')) return 'the app icons';
  if (path === 'update.html') return 'the updater';
  return 'the game library';
}
const volume = (bytes: number) => (bytes / 1024).toFixed(1) + ' KiB';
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
  payload?: number;
  done?: number;
  total?: number;
  version?: string;
}
type Progress = (s: TransferStatus) => void;
interface WorkerReply {
  version: string;
  cache?: string;
}
export async function updateWorker(message: Record<string, unknown> = {}): Promise<WorkerReply> {
  const worker = navigator.serviceWorker.controller;
  if (!worker) throw new Error('Open Offline Games to activate the verified update.');
  return new Promise((resolve, reject) => {
    const ports = new MessageChannel();
    const timer = setTimeout(() => {
      ports.port1.close();
      reject(new Error('The update is saved. Reopen Offline Games to finish.'));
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

export async function sendBuild(
  scope: string,
  link: Link,
  signal: AbortSignal,
  progress: Progress,
  prepared?: Awaited<ReturnType<typeof sharing>>,
) {
  const source = prepared ?? (await sharing(scope)),
    identity = new TextEncoder().encode(await digest(source.envelope));
  signal.throwIfAborted();
  const starts: number[] = [];
  let total = 0,
    sent = 0;
  for (const f of source.release.files) {
    starts.push(total);
    total += f.size;
  }
  let session: number | undefined,
    lastFile = -1,
    fileBytes = new Uint8Array(),
    serving = false;
  progress({
    text: prepared
      ? 'Sharing ' + versionLabel(source.release.version, source.release.built) + ' with a lobby phone.'
      : 'Ready to send ' +
        versionLabel(source.release.version, source.release.built) +
        '. Open Receive on the other phone.',
  });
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
          const table = m.file !== MANIFEST && (m.file & TABLE) !== 0;
          const index = table ? m.file ^ TABLE : m.file;
          const asset = source.release.files[index];
          if ((m.file !== MANIFEST && !asset) || (table && !asset.parts)) return;
          if (m.file !== lastFile) {
            if (m.file === MANIFEST) fileBytes = new Uint8Array(source.envelope);
            else {
              const response = await source.cache.match(urlAt(scope, asset.path));
              if (!response) throw new Error(fileLabel(asset.path) + ' is missing from this phone.');
              const raw = new Uint8Array(await response.arrayBuffer());
              if (raw.length !== asset.size || (await digest(raw)) !== asset.hash)
                throw new Error('This phone needs to download ' + fileLabel(asset.path) + ' again.');
              fileBytes = table ? encodeParts(await describeFile(raw)) : raw;
              if (table && (await digest(fileBytes)) !== asset.partsHash)
                throw new Error('This phone could not prepare the update chunks.');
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
          if (m.file === MANIFEST) progress({ text: 'Sending the signed file list.' });
          else {
            if (!table) sent += data.length;
            progress({
              text: (table ? 'Comparing ' : 'Sending ') + fileLabel(asset.path),
              payload: sent,
              done: starts[index] + (table ? 0 : m.offset + data.length),
              total,
            });
          }
        } else if (m.type === DONE) {
          progress({
            text: sent
              ? 'The other phone verified the update. Sent ' + volume(sent) + ' of game files.'
              : 'The other phone verified the update. No game files needed.',
          });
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
export async function receiveBuild(
  scope: string,
  link: Link,
  signal: AbortSignal,
  progress: Progress,
  stageOnly?: { expected: string },
) {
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
    throw new Error(
      stageOnly
        ? 'Lobby transfer interrupted. Saved chunks will be reused.'
        : 'Link interrupted. Your chunks are saved. Reconnect and choose Receive.',
    );
  }
  try {
    progress({ text: 'Listening for a phone sharing an update…' });
    const offer = await exchange(MANIFEST, 0, 0, true),
      id = new TextDecoder().decode(offer.body);
    if (stageOnly && stageOnly.expected !== id)
      throw Error('The offered build changed. Checking versions again.');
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
        text: ready
          ? versionLabel(ready) + ' is ready offline.'
          : 'Both phones already have ' + versionLabel(version, existing[0].built) + '.',
        version: ready,
      });
    }
    const existing = await installed(scope);
    // Activation requires a committed predecessor even for manual transfers.
    // If storage was cleared with the app open, stop before requesting data.
    if (!existing.length) throw Error('Connect to the internet to finish installing Offline Games first.');
    const localManifest = await existing[0].cache.match(urlAt(scope, 'peer-release.bin'));
    if (localManifest) {
      const bytes = new Uint8Array(await localManifest.arrayBuffer());
      if (
        bytes.length === offer.length &&
        (await digest(bytes)) === id &&
        (await verifyRelease(bytes)).version === existing[0].version
      ) {
        if (stageOnly) throw Error('This build is already installed.');
        await alreadyInstalled(existing[0].version);
        return;
      }
    }
    let receivedBytes = 0;
    async function collect(
      index: number,
      size: number,
      label: string,
      base: number,
      total: number,
      start = 0,
      key = id + '/' + index,
    ) {
      let offset = await db.offset(key);
      if (offset > size) {
        await db.remove(key);
        offset = 0;
      }
      while (offset < size) {
        const isTable = index !== MANIFEST && (index & TABLE) !== 0;
        progress({
          text: label,
          payload: index === MANIFEST ? undefined : receivedBytes,
          done: base + (isTable ? 0 : offset),
          total,
        });
        const m = await exchange(index, start + offset, size - offset);
        if (index < TABLE) receivedBytes += m.length;
        await db.append(key, offset, m.body);
        offset = await db.offset(key);
      }
      return db.bytes(key, size);
    }
    const envelope = await collect(MANIFEST, offer.length, 'Receiving the signed file list', 0, offer.length);
    let release: Release;
    try {
      if ((await digest(envelope)) !== id) throw new Error('The file list was damaged in transit.');
      release = await verifyRelease(envelope);
    } catch (error) {
      await db.remove(id + '/' + MANIFEST);
      throw error;
    }
    if (!canAdvance(existing[0], release))
      throw Error('This phone already has a newer build, or the update is incompatible.');
    // A worker-owned cache survives WebKit closing the last window. The original
    // sharing worker acknowledges this request with just its installed version.
    const workerCache = (await updateWorker({ operation: 'stage', id })).cache;
    if (stageOnly && !workerCache) throw Error('This worker cannot stage a lobby update safely.');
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
    progress({ text: 'Checking the games on this phone…', done: 0, total });
    // Include staged files from an interrupted online install or an earlier
    // pairing. Only bytes matching this signed release can be reused.
    const sources = (await caches.keys()).filter(
      (name) => name.startsWith('installed-web-app:') || name.startsWith(cachePrefix(scope)),
    );
    const inventory = await new Inventory().scan(await Promise.all(sources.map((name) => caches.open(name))));
    let done = 0;
    for (const [index, f] of release.files.entries()) {
      signal.throwIfAborted();
      const label = fileLabel(f.path);
      let parts: Part[] = [[f.size, f.hash]];
      if (!inventory.files.has(f.hash) && !inventory.parts.has(f.hash) && f.parts) {
        const tableIndex = index | TABLE;
        const table = await collect(tableIndex, f.parts * ENTRY_SIZE, 'Comparing ' + label, done, total);
        if ((await digest(table)) !== f.partsHash) {
          await db.remove(id + '/' + tableIndex);
          throw new Error('The chunk list was damaged. Reconnect to try again.');
        }
        parts = decodeParts(table, f.size);
      }
      const bytes = await assemble(f, parts, inventory, async (offset, size, hash) => {
        const key = id + '/chunk/' + hash;
        const part = await collect(index, size, 'Receiving ' + label, done + offset, total, offset, key);
        if ((await digest(part)) !== hash) {
          await db.remove(key);
          throw new Error('A chunk of ' + label + ' did not verify. Reconnect to retry this chunk.');
        }
        return part;
      });
      await save(f.path, assetResponse(f, bytes));
      // WebKit can discard a window's partial CacheStorage when the last tab closes.
      // Keep all received chunks in IndexedDB until the worker has accepted the complete release.
      done += f.size;
      progress({ text: 'Verified ' + label, done, total, payload: receivedBytes });
    }
    // A service worker can only select a cache once this final marker exists.
    await save('peer-release.bin', new Response(new Uint8Array(envelope)));
    if (stageOnly) {
      signal.throwIfAborted();
      const checked = await updateWorker({ operation: 'verify', id, release });
      if (checked.cache !== workerCache || checked.version !== release.version)
        throw Error('The offline worker did not verify the update.');
      await db.finishRelease(id);
      await confirm();
      progress({
        text: 'Verified ' + versionLabel(release.version, release.built) + '. Ready after the game.',
        done: total,
        total,
      });
      return;
    }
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
      text:
        versionLabel(ready, release.built) +
        ' is ready offline. Received ' +
        volume(receivedBytes) +
        ' of game files.',
      done: total,
      total,
      version: ready,
    });
  } finally {
    link.onFrame = null;
    db.close();
  }
}
