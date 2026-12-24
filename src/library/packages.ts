// An opt-in installation of the publisher's existing web app. No third-party
// executable, game assets or credentials are distributed with the game library.
export interface WebPackage {
  title: string;
  site: string;
  files: { name: string; sha256: string; maxBytes: number }[];
}
export const partner: WebPackage = {
  title: 'Catan Web',
  site: 'https://sergeykrasilnikov1.github.io/catan-web/',
  files: [
    {
      name: 'assets/index-Dm7YDaKw.js',
      sha256: '5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88',
      maxBytes: 700000,
    },
    {
      name: 'assets/index-Bb2TRFSc.css',
      sha256: 'cc9d84994118420b1c4f4a1ff2d81fcc163b5adb74763c458d7dd33e33094758',
      maxBytes: 60000,
    },
  ],
};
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
  if (!(await caches.has(key(spec)))) return null;
  const cache = await caches.open(key(spec));
  const parts = [];
  for (const file of spec.files) {
    const res = await cache.match(new URL(file.name, spec.site));
    if (!res) return null;
    parts.push(await checked(await res.arrayBuffer(), file));
  }
  return parts;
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
export const uninstall = (spec: WebPackage) => caches.delete(key(spec));
