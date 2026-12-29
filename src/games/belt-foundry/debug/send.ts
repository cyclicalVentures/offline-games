import { gzipSync } from 'fflate';
import { allows } from '../../../lobby/role';
import { MAX_PACKED } from './format';
import { markUpload, readLog, type LogInfo } from './store';

// Public configuration for the reviewed candidate. Development and synthetic
// fixtures supply both values explicitly. The key verifies receipts only.
const urlPin = 'https://mercury.quoll-basking.ts.net:10000/v1/belt/log';
const receiptPin = '5SxWlkmVevz5m-CxdU4zoiqX4uq0jXiKihfkntPXwr4';
export function destination(
  url = import.meta.env.VITE_BELT_DEBUG_URL ?? (import.meta.env.PROD ? urlPin : ''),
  key = import.meta.env.VITE_BELT_DEBUG_PUBLIC ?? (import.meta.env.PROD ? receiptPin : ''),
) {
  if (!url || !key || !/^[A-Za-z0-9_-]{43}$/.test(key)) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && url === parsed.origin + '/v1/belt/log')
      return { url, origin: parsed.origin, key };
  } catch { /* Unconfigured. */ }
}

const bytes = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const encoder = new TextEncoder();

export async function bundle(info: LogInfo, length = info.bytes, signal?: AbortSignal) {
  const raw = encoder.encode(await readLog(info, length, signal));
  signal?.throwIfAborted();
  const digest = await crypto.subtle.digest('SHA-256', raw);
  const id = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('');
  const body = typeof CompressionStream === 'function'
    ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
    : gzipSync(raw, { level: 4, mtime: 0 });
  signal?.throwIfAborted();
  if (body.length > MAX_PACKED) throw Error('Bundle too large');
  return { id, body, file: new File([new Uint8Array(body)], 'belt-' + id.slice(0, 16) + '.ndjson.gz', { type: 'application/gzip' }) };
}

class UploadLimit extends Error {
  constructor(readonly seconds: number) { super('429'); }
}

export function uploadProblem(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  if (error instanceof UploadLimit && error.seconds > 0) {
    const minutes = Math.ceil(error.seconds / 60);
    return `Upload limit reached. Wait at least ${minutes} min before retrying. Your log is still here.`;
  }
  switch (code) {
    case '401': case '403': return 'This server does not accept this upload yet. Keep the log and retry later.';
    case '429': return 'Upload limit reached. Your log is still here. Retry later.';
    case '503': return 'Uploads are unavailable. Your log is still here. Retry later.';
    case '507': return 'Server storage is full. Your log is still here. Retry later.';
    case '413': return 'This log is too large to upload. You can still export it.';
    case 'not-ready': return 'Upload unavailable. Keep or export your local log.';
    default: return 'No verified receipt. Your log is still here. Check your connection and retry.';
  }
}

export async function upload(info: LogInfo, signal: AbortSignal, progress: (stage: string) => void) {
  const target = destination();
  const ready = () => allows(true) && navigator.onLine && !document.hidden;
  if (!target || !ready() || !['host', 'solo'].includes(info.header.role)) throw Error('not-ready');
  signal.throwIfAborted();
  progress('Preparing log…');
  const length = info.pending?.bytes ?? info.bytes;
  const { id, file } = await bundle(info, length, signal);
  if (info.pending && info.pending.id !== id) throw Error('changed');
  const key = await crypto.subtle.importKey('raw', bytes(target.key), 'Ed25519', false, ['verify']);
  signal.throwIfAborted();
  // Persist the immutable byte range BEFORE sending. Edits or another match
  // session may append to this log before the owner explicitly retries.
  await markUpload(info, id, length);
  signal.throwIfAborted();
  if (!ready()) throw Error('not-ready');
  progress('Uploading ' + (file.size < 1000 ? file.size + ' B' : file.size < 1e6 ?
    (file.size / 1000).toFixed(1) + ' kB' : (file.size / 1e6).toFixed(2) + ' MB'));
  const response = await fetch(target.url, {
    method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    cache: 'no-store', keepalive: false, signal, body: file,
    headers: { 'X-Bundle-Id': id, 'Content-Type': 'application/gzip' },
  });
  if (response.status === 429) {
    const seconds = Number(response.headers.get('Retry-After'));
    throw new UploadLimit(Number.isSafeInteger(seconds) ? seconds : 0);
  }
  if (!response.ok) throw Error(String(response.status));
  progress('Checking receipt…');
  const size = Number(response.headers.get('content-length'));
  if (!Number.isSafeInteger(size) || size <= 0 || size > 512) throw Error('receipt');
  const reply = await response.json();
  if (reply?.id !== id || typeof reply.signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(reply.signature) ||
      !await crypto.subtle.verify('Ed25519', key, bytes(reply.signature), encoder.encode('belt-log-v1:' + id)))
    throw Error('receipt');
  signal.throwIfAborted();
  await markUpload(info, id, length, reply.signature);
  return id;
}
