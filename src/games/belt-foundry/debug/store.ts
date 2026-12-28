import { byteSize, records, KEEP_LOGS, MAX_BYTES, validHeader, type Header } from './format';

export const pending = new Set<Promise<void>>();
export const settled = () => Promise.all([...pending]);
const preference = 'belt-foundry.debug.enabled.v2';
const warning = 'belt-foundry.debug.failed';
// Earlier releases removed the key on Off. Only an absent key gets the
// new default. Unreadable storage and unknown values must stay off.
let muted = false;
export function choice() {
  if (muted) return 'no';
  try { return localStorage.getItem(preference); } catch { return 'no'; }
}
export function enabled() {
  const value = choice();
  return value === null || value === 'yes';
}
export function setEnabled(on: boolean) {
  // If writing fails, keep an explicit Off for the rest of this session.
  if (!on) muted = true;
  localStorage.setItem(preference, on ? 'yes' : 'no');
  muted = false;
  if (on) noteFailure(false);
}
let memoryWarning = false;
export function failed() {
  try { return memoryWarning || localStorage.getItem(warning) === 'yes'; } catch { return memoryWarning; }
}
export function noteFailure(on: boolean) {
  if (on === memoryWarning && on === failed()) return;
  memoryWarning = on;
  try {
    if (on) localStorage.setItem(warning, 'yes');
    else localStorage.removeItem(warning);
  } catch { /* Storage is disabled. The open screen can still report it. */ }
}

export interface LogInfo {
  id: string; header: Header; bytes: number; tick: number; updated: number;
  chunks: number; full: boolean; partial: boolean; writer: string; closed: boolean;
  last: number[]; confirmed: number; checkpoint: number;
  interrupted?: { through: number; resumed: number };
  pending?: { bytes: number; id: string };
  receipt?: { id: string; signature: string; bytes: number };
}
export interface Batch {
  header: Header; writer: string; first: boolean; initial: boolean;
  opening?: string; text: string; tick: number; confirmed: number; checkpoint: number; last: number[]; previous: [number, number[]]; closed: boolean;
}

const rows = 'logs', parts = 'parts';
const range = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);
let opening: Promise<IDBDatabase> | undefined;
function open() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('belt-foundry.debug.v1', 1);
    let abandoned = false;
    req.onupgradeneeded = () => {
      req.result.createObjectStore(rows, { keyPath: 'id' });
      req.result.createObjectStore(parts);
    };
    req.onblocked = req.onerror = () => { abandoned = true; reject(Error('Logs unavailable')); };
    req.onsuccess = () => {
      const db = req.result;
      if (abandoned) return db.close();
      db.onversionchange = db.onclose = () => { opening = undefined; db.close(); };
      resolve(db);
    };
  }).catch(error => { opening = undefined; throw error; });
}

async function transaction<T>(write: boolean, run: (logs: IDBObjectStore, chunks: IDBObjectStore, done: (value: T) => void) => void) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction([rows, parts], write ? 'readwrite' : 'readonly', write ? { durability: 'strict' } : {});
    let result: T, ready = false;
    tx.oncomplete = () => ready ? resolve(result) : reject(Error('Log unavailable'));
    tx.onabort = () => reject(Error('Log storage failed'));
    run(tx.objectStore(rows), tx.objectStore(parts), value => { result = value; ready = true; });
  });
}

export async function localKey(match: string, header: Header) {
  const raw = new TextEncoder().encode(JSON.stringify([match, header.build, header.rules, header.format]));
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

export function listLogs() {
  return transaction<LogInfo[]>(false, (logs, _, done) => {
    const req = logs.getAll();
    req.onsuccess = () => done((req.result as LogInfo[]).sort((a, b) => b.updated - a.updated));
  });
}

export async function append(id: string, batch: Batch) {
  // Separate databases still share browser quota. Leave space for active saves
  // when the browser can estimate it. Quota errors on the write also stop logging.
  if (batch.first && typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const estimate = await navigator.storage.estimate().catch(() => undefined);
    if (estimate?.quota != null && estimate.usage != null &&
        estimate.quota - estimate.usage < MAX_BYTES + 8 * 1024 * 1024) throw Error('Low storage');
  }
  return transaction<LogInfo>(true, (logs, chunks, done) => {
    const req = logs.getAll();
    req.onsuccess = () => {
      try {
        const all = req.result as LogInfo[];
        const old = all.find(r => r.id === id);
        if (old?.full) return done(old);
        // A deleted or evicted log cannot be resurrected by an old buffered write.
        if (!batch.first && old?.writer !== batch.writer) return;
        const { header, writer, first } = batch;
        if (!validHeader(header)) return;
        const meta: LogInfo = old ?? {
          id, writer, header, tick: header.start, bytes: 0, chunks: 0, full: false,
          partial: !batch.initial, last: [], confirmed: 0, checkpoint: 0, updated: header.time, closed: false,
        };
        if (!old) {
          for (const stale of all.sort((a, b) => b.updated - a.updated).slice(KEEP_LOGS - 1)) {
            logs.delete(stale.id);
            chunks.delete(range(stale.id));
          }
        } else if (first && JSON.stringify(meta.last) !== JSON.stringify(batch.previous[1])) meta.partial = true;
        if (old && first && (!old.closed || old.tick !== header.start || meta.partial)) meta.interrupted = { through: old.tick, resumed: header.start };
        const prefix = !first ? '' : old
          ? JSON.stringify([header.start, header.time, 'resume', ...batch.previous, old.tick, old.closed]) + '\n'
          : JSON.stringify(header) + '\n' + JSON.stringify([header.start, header.time, 'start', ...batch.previous]) + '\n';
        const text = prefix + (!old && first ? batch.opening ?? '' : '') + batch.text;
        const length = byteSize(text);
        // Keep the original map and journal intact. Always leave space for
        // one explicit truncation event, without claiming the failed batch.
        if (meta.bytes + length > MAX_BYTES - 128) {
          if (!old) return logs.transaction.abort();
          const stop = JSON.stringify([meta.tick, Date.now(), 'limit', batch.tick]) + '\n';
          if (meta.bytes + byteSize(stop) > MAX_BYTES) return logs.transaction.abort();
          chunks.put(stop, [id, meta.chunks++]);
          meta.bytes += byteSize(stop);
          meta.full = true;
        } else {
          chunks.put(text, [id, meta.chunks++]);
          meta.bytes += length;
          meta.last = batch.last;
          meta.tick = batch.tick;
          meta.confirmed = batch.confirmed;
          meta.checkpoint = batch.checkpoint;
        }
        meta.writer = writer;
        meta.updated = Date.now();
        meta.closed = !meta.full && batch.closed;
        logs.put(meta);
        done(meta);
      } catch { logs.transaction.abort(); }
    };
  });
}

export async function readLog(info: LogInfo, bytes = info.bytes, signal?: AbortSignal) {
  const text = await transaction<string>(false, (logs, chunks, done) => {
    const req = logs.get(info.id);
    req.onsuccess = () => {
      if (req.result?.writer !== info.writer || req.result.bytes < bytes) return;
      const data = chunks.getAll(range(info.id));
      data.onsuccess = () => {
        // An upload always starts at a committed chunk boundary. JS string
        // indices are not UTF-8 byte offsets for real player names.
        let total = 0;
        const selected: string[] = [];
        for (const part of data.result) {
          if (typeof part !== 'string' || (total += byteSize(part)) > bytes) return;
          selected.push(part);
          if (total === bytes) return done(selected.join(''));
        }
      };
    };
  });
  let count = 0;
  for (const _ of records(text, bytes)) {
    if (++count % 4096 === 0) {
      signal?.throwIfAborted();
      await new Promise(r => setTimeout(r,0));
    }
  }
  return text;
}

export function removeLog(id: string) {
  return transaction<void>(true, (logs, chunks, done) => {
    logs.delete(id);
    chunks.delete(range(id));
    done();
  });
}

export function markUpload(info: LogInfo, id: string, bytes: number, signature?: string) {
  return transaction<void>(true, (logs, _, done) => {
    const req = logs.get(info.id);
    req.onsuccess = () => {
      const row = req.result as LogInfo | undefined;
      if (!row || row.bytes < bytes || (row.pending && row.pending.id !== id)) return;
      if (signature) {
        row.receipt = { id, signature, bytes };
        delete row.pending;
      } else row.pending = { id, bytes };
      try { logs.put(row); done(); } catch { logs.transaction.abort(); }
    };
  });
}
