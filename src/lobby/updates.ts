import type { Link } from '../net/link';
import { canAdvance, compareVersion, versionLabel } from '../pwa/version.js';
import {
  cachePrefix,
  digest,
  MANIFEST_LIMIT,
  sharing,
  urlAt,
  verifyRelease,
  type Release,
} from '../peer-update/release';
import { receiveBuild, sendBuild, updateWorker, type TransferStatus } from '../peer-update/transfer';
import { address, frame, updateFrame } from './session';

interface Phone {
  readonly ready: boolean;
  readonly buffered: number;
  send(message: object): void;
  binary(data: Uint8Array<ArrayBuffer>): void;
}
type Source = Awaited<ReturnType<typeof sharing>> & { hash: string };
interface Offer {
  release: Release;
  hash: string;
}
interface Candidate {
  bytes?: Uint8Array;
  id?: string;
  offer?: Offer;
  failures: number;
  retryAt: number;
  waiting?: string;
}
interface Task {
  phone: Phone;
  id: string;
  hash: string;
  receiving: boolean;
  abort: AbortController;
  link: Link;
  busy?: boolean;
}
const more = 3,
  last = 4;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not share this update.');

export function newest<T extends Offer>(current: Release, offers: T[]) {
  return offers
    .filter((o) => canAdvance(current, o.release))
    .sort(
      (a, b) =>
        compareVersion(b.release.version, a.release.version) ||
        b.release.built - a.release.built ||
        a.hash.localeCompare(b.hash),
    )[0];
}

// One transfer per document, independent of the current game. The signed
// manifest is the advertisement. Peer-supplied version strings never vote.
export class Updates {
  private peers = new Map<Phone, Candidate>();
  private source?: Source;
  private staged = false;
  private task?: Task;
  private timer?: number;
  private reading?: Promise<void>;
  private activating?: Promise<void>;
  private home = false;
  private installedVersion = '';
  private manual = false;
  status = '';
  constructor(private changed: () => void) {}
  get scope() {
    return new URL(
      document.querySelector<HTMLMetaElement>('meta[name=last-light-scope]')?.content ?? './',
      document.baseURI,
    ).href;
  }
  get target() {
    const source = this.source;
    if (this.home && !this.staged && source && source.release.version === this.installedVersion)
      return { version: source.release.version, hash: source.hash };
  }
  get manualTransfer() {
    return this.manual;
  }
  get sharingBusy() {
    if (this.manual || this.task || this.reading || this.activating) return true;
    const local = this.source?.release;
    // A peer advertises its new signed inventory after durably staging it.
    // The gap between the last frame and that receipt still belongs to it.
    for (const [phone, p] of this.peers) {
      if (!phone.ready) continue;
      if (p.waiting || p.bytes) return true;
      if (local && p.offer && (canAdvance(p.offer.release, local) || canAdvance(local, p.offer.release)))
        return true;
    }
    return false;
  }
  retry() {
    void this.refresh();
  }
  private report(text: string) {
    if (text === this.status) return;
    this.status = text;
    this.changed();
  }
  private async inventory() {
    const scope = this.scope;
    const local = await sharing(scope);
    this.installedVersion = local.release.version;
    let source: Source = { ...local, hash: await digest(local.envelope) };
    const prefix = cachePrefix(scope) + 'peer-worker-';
    for (const name of await caches.keys()) {
      if (!name.startsWith(prefix)) continue;
      const cache = await caches.open(name);
      const staged = await cache.match(urlAt(scope, '.offline-staged'));
      if (!staged || (await cache.match(urlAt(scope, '.offline-complete')))) continue;
      const entry = await cache.match(urlAt(scope, 'peer-release.bin'));
      if (!entry) continue;
      const envelope = new Uint8Array(await entry.arrayBuffer()),
        hash = await digest(envelope);
      if (name !== prefix + hash || hash !== (await staged.text())) continue;
      const release = await verifyRelease(envelope);
      if (canAdvance(source.release, release)) source = { cache, envelope, release, hash };
    }
    const changed = this.source?.hash !== source.hash;
    this.source = source;
    this.staged = source.release !== local.release;
    if (this.staged)
      this.report(
        'Verified ' + versionLabel(source.release.version, source.release.built) + ' · ready in Games',
      );
    else if (!this.task && this.status.startsWith('Install a build')) this.report('');
    if (changed) for (const phone of this.peers.keys()) this.advertise(phone);
    this.schedule();
  }
  private refresh() {
    return (this.reading ??= this.inventory()
      .catch((e) => {
        this.source = undefined;
        if (this.peers.size) this.report(message(e));
      })
      .finally(() => {
        this.reading = undefined;
        void this.activate();
        this.changed();
      }));
  }
  // Only the launcher can select a verified release. Navigation waits for
  // a commit already in progress. The live document is never reloaded here.
  async launcher(home: boolean) {
    this.home = home;
    this.changed();
    if (!home) {
      await this.activating;
      return;
    }
    if (!this.source && 'caches' in window) await this.refresh();
    await this.activate();
  }
  private activate() {
    const source = this.source;
    if (this.activating || !source || !this.staged || !this.home || this.manual || document.hidden)
      return this.activating;
    const running = document.querySelector<HTMLMetaElement>('meta[name=last-light-build]')?.content;
    this.activating = updateWorker({
      operation: 'activate',
      id: source.hash,
      release: source.release,
      running,
    })
      .then((reply) => {
        if (reply.version !== source.release.version)
          throw Error('Check the installed version before restarting.');
        if (this.source?.hash === source.hash) this.staged = false;
        this.installedVersion = reply.version;
        this.report(
          'Installed ' + versionLabel(reply.version, source.release.built) + ' · restart when ready',
        );
      })
      .catch((e) => this.report(message(e)))
      .finally(() => {
        this.activating = undefined;
        this.changed();
        this.schedule();
      });
    return this.activating;
  }
  installed(version: string) {
    // Pairing can finish before the initial online installation completes.
    if (version !== this.installedVersion && !this.activating && !this.manual) {
      const refresh = () => {
        if (version !== this.installedVersion) this.retry();
      };
      if (this.reading) void this.reading.then(refresh);
      else refresh();
    }
  }
  foreground() {
    if (!document.hidden) {
      void this.activate();
      this.schedule();
    }
  }
  pauseForManual(active: boolean) {
    if (active && (this.task || this.activating || this.manual)) return false;
    this.manual = active;
    if (!active) void this.refresh().then(() => this.available());
    this.changed();
    return true;
  }
  private available() {
    if (this.manual || this.task) return;
    for (const [phone, peer] of this.peers) {
      if (peer.waiting) phone.send({ type: 'update-free', id: peer.waiting });
      peer.waiting = undefined;
    }
  }
  connect(phone: Phone) {
    this.peers.set(phone, { failures: 0, retryAt: 0 });
    if (this.source) this.advertise(phone);
    void this.refresh();
  }
  remove(phone: Phone) {
    this.peers.delete(phone);
    if (this.task?.phone === phone) this.task.abort.abort(Error('Transfer paused. Reconnect to resume.'));
    this.schedule();
  }
  version(phone: Phone) {
    const release = this.peers.get(phone)?.offer?.release;
    return release && versionLabel(release.version, release.built);
  }
  advertise(phone: Phone) {
    if (!this.source || !phone.ready) return;
    const id = crypto.randomUUID(),
      bytes = this.source.envelope;
    try {
      for (let i = 0; i < bytes.length; i += 12288)
        phone.binary(frame(i + 12288 >= bytes.length ? last : more, id, bytes.subarray(i, i + 12288)));
    } catch {
      /* The next presence exchange resends the inventory. */
    }
  }
  data(phone: Phone, { kind, to, body }: { kind: number; to: string; body: ArrayBuffer }) {
    const peer = this.peers.get(phone);
    if (!peer || !phone.ready) return;
    if (kind === updateFrame) {
      const t = this.task;
      if (t?.phone === phone && t.id === to && body.byteLength <= t.link.mtu) {
        t.link.onFrame?.(new Uint8Array(body), 0);
      }
      return;
    }
    if (kind !== more && kind !== last) return;
    const prior = peer.id === to ? peer.bytes : undefined;
    if ((prior?.length ?? 0) + body.byteLength > MANIFEST_LIMIT) return;
    peer.id = to;
    const bytes = new Uint8Array((prior?.length ?? 0) + body.byteLength);
    if (prior) bytes.set(prior);
    bytes.set(new Uint8Array(body), prior?.length ?? 0);
    peer.bytes = kind === more ? bytes : undefined;
    if (kind === last) void this.consider(phone, peer, to, bytes);
  }
  private async consider(phone: Phone, peer: Candidate, id: string, bytes: Uint8Array) {
    try {
      const release = await verifyRelease(bytes),
        hash = await digest(bytes);
      if (this.peers.get(phone) !== peer || peer.id !== id) return;
      if (peer.offer?.hash !== hash) {
        peer.failures = 0;
        peer.retryAt = 0;
      }
      peer.offer = { release, hash };
      this.changed();
      this.schedule();
    } catch {
      if (this.peers.get(phone) === peer && peer.id === id) {
        peer.offer = undefined;
        this.report('Ignored an invalid or unsigned update.');
      }
    }
  }
  private schedule(ms = 350) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.elect(), ms);
  }
  private elect() {
    if (!this.source || this.manual || this.activating || document.hidden) return;
    const candidates = [...this.peers].flatMap(([phone, p]) =>
      phone.ready && p.offer && p.failures < 4 && p.retryAt <= Date.now() ? [{ ...p.offer, phone }] : [],
    );
    const offer = newest(this.source.release, candidates);
    if (this.task) {
      if (
        offer &&
        this.task.hash !== offer.hash &&
        (!this.task.receiving ||
          compareVersion(
            offer.release.version,
            this.peers.get(this.task.phone)?.offer?.release.version ?? '0.0.0',
          ) > 0)
      )
        this.task.abort.abort(Error('Switching to a newer verified update.'));
      return;
    }
    if (offer) void this.download(offer.phone, offer.hash);
    else {
      const retry = Math.min(...[...this.peers.values()].map((p) => p.retryAt).filter((n) => n > Date.now()));
      if (Number.isFinite(retry)) this.schedule(retry - Date.now() + 50);
    }
  }
  private async download(phone: Phone, hash: string) {
    const receive = async () => {
      if (this.manual || this.task || !phone.ready || document.hidden || !this.source) return;
      const offer = this.peers.get(phone)?.offer;
      if (offer?.hash !== hash || !canAdvance(this.source.release, offer.release)) return;
      await this.transfer(phone, crypto.randomUUID(), hash, true);
    };
    // A second tab can observe the same signed offer. It waits and re-reads
    // the durable inventory instead of fetching the same chunks in parallel.
    if (!navigator.locks) return receive();
    try {
      await navigator.locks.request(
        'offline-games.receive.' + this.scope,
        { ifAvailable: true },
        async (lock) => {
          if (lock) await receive();
          else {
            this.report('Another tab is receiving an update.');
            clearTimeout(this.timer);
            this.timer = window.setTimeout(() => void this.refresh(), 5000);
          }
        },
      );
    } catch (e) {
      this.report(message(e));
    }
  }
  control(phone: Phone, m: { type: string; id: string; hash?: string }) {
    if (!address(m.id) || !this.peers.has(phone)) return;
    const t = this.task;
    if (m.type === 'update-free') {
      this.peers.get(phone)!.retryAt = 0;
      this.schedule();
    } else if (m.type === 'update-request') {
      if (this.manual || t) {
        this.peers.get(phone)!.waiting = m.id;
        phone.send({ type: 'update-busy', id: m.id });
      } else if (this.source && m.hash === this.source.hash) {
        void this.transfer(phone, m.id, m.hash, false);
      } else {
        phone.send({ type: 'update-stop', id: m.id });
        this.advertise(phone);
      }
    } else if (t?.id === m.id && t.phone === phone) {
      if (m.type === 'update-busy' && t.receiving) {
        t.busy = true;
        this.peers.get(phone)!.retryAt = Infinity;
      }
      if (m.type === 'update-stop' || m.type === 'update-busy')
        t.abort.abort(
          Error(
            m.type === 'update-busy' ? 'Phone is busy. Waiting to share…' : 'Transfer interrupted. Retrying…',
          ),
        );
    }
  }
  private async transfer(phone: Phone, id: string, hash: string, receiving: boolean) {
    const abort = new AbortController(),
      { signal } = abort;
    let timer: number;
    const touch = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => abort.abort(Error('Update timed out. Reconnect to retry.')), 35000);
    };
    const link: Link = {
      medium: 'wifi',
      numChannels: 1,
      mtu: 16384,
      onFrame: null,
      listen() {},
      airtimeMs: () => 1,
      isBusy: () => false,
      async send(bytes) {
        // Stop-and-wait already limits in-flight data to a single chunk.
        // Yield to game messages and drain their backlog before sending data.
        if (!receiving) await sleep(16);
        while (phone.buffered > 32768 && !signal.aborted) await sleep(35);
        signal.throwIfAborted();
        phone.binary(frame(updateFrame, id, bytes));
        touch();
      },
    };
    const task: Task = (this.task = { phone, id, hash, receiving, link, abort });
    const progress = (s: TransferStatus) => {
      if (signal.aborted) return;
      touch();
      const pct = s.total ? ' · ' + Math.floor((100 * (s.done ?? 0)) / s.total) + '%' : '';
      this.report(s.text + pct);
    };
    touch();
    try {
      if (receiving) {
        phone.send({ type: 'update-request', id, hash });
        await receiveBuild(this.scope, link, signal, progress, { expected: hash });
        await this.reading;
        await this.refresh();
      } else await sendBuild(this.scope, link, signal, progress, this.source);
    } catch (e) {
      phone.send({ type: 'update-stop', id });
      const p = this.peers.get(phone);
      if (p && receiving && !this.manual && p.offer?.hash === hash) {
        // A busy sender explicitly wakes its queue. It can do so before
        // the aborted transfer finishes unwinding, so keep its retry time.
        if (!task.busy) {
          p.failures++;
          p.retryAt = Date.now() + 1500 * 2 ** p.failures;
        }
      }
      this.report(p && p.failures >= 4 ? 'Transfer paused. Reconnect to retry. ' + message(e) : message(e));
    } finally {
      clearTimeout(timer!);
      if (this.task === task) this.task = undefined;
      this.available();
      this.changed();
      this.schedule();
    }
  }
}
