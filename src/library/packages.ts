// The release pins the publisher's executable and stylesheet. They are
// obtained by the user's browser and only opened inside the sandbox.
import descriptor from './publisher.json';
export interface WebPackage {
  title: string;
  site: string;
  files: { name: string; sha256: string; maxBytes: number }[];
}
export const partner: WebPackage = descriptor;
const key = (spec: WebPackage) => 'installed-web-app:' + spec.files.map((f) => f.sha256).join('.');
export async function checked(bytes: ArrayBuffer, file: WebPackage['files'][number]) {
  if (bytes.byteLength > file.maxBytes)
    throw Error('The publisher changed the download. Check for a library update.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('');
  if (hex !== file.sha256) throw Error('This download has changed. Check for a library update.');
  return bytes;
}
export async function readPackage(spec: WebPackage) {
  const scope = new URL(
    document.querySelector<HTMLMetaElement>('meta[name="last-light-scope"]')!.content,
    document.baseURI,
  );
  const names = await caches.keys();
  for (const name of names) {
    if (!name.startsWith('last-light:' + scope.href + ':') && name !== key(spec)) continue;
    const cache = await caches.open(name);
    const separate = name === key(spec);
    if (!separate && !(await cache.match(new URL('.offline-complete', scope)))) continue;
    const parts = [];
    for (const file of spec.files) {
      const url = separate
        ? new URL(file.name, spec.site)
        : new URL('packages/' + file.sha256 + '.bin', scope);
      const res = await cache.match(url);
      if (!res) break;
      const part = await checked(await res.arrayBuffer(), file).catch(() => null);
      if (!part) break;
      parts.push(part);
    }
    if (parts.length === spec.files.length) return parts;
  }
  return null;
}
export async function installed(spec: WebPackage) {
  try {
    return !!(await readPackage(spec));
  } catch {
    return false;
  }
}
export async function install(spec: WebPackage, progress: (n: number) => void) {
  if (!window.caches || !crypto.subtle) throw Error('This browser needs secure offline storage.');
  const cache = await caches.open(key(spec));
  let done = 0;
  for (const file of spec.files) {
    const url = new URL(file.name, spec.site);
    const hit = await cache.match(url);
    if (hit && (await checked(await hit.arrayBuffer(), file).catch(() => null))) {
      progress(++done);
      continue;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 30000);
    try {
      const res = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: abort.signal,
      });
      if (!res.ok) throw Error('Download unavailable. Check your internet connection or update the library.');
      const bytes = await checked(await res.arrayBuffer(), file);
      await cache.put(url, new Response(bytes));
      progress(++done);
    } finally {
      clearTimeout(timer);
    }
  }
}
