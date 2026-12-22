/* Generated as a small, self-contained updater. The game download can be retried independently. */
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const BUILT = __BUILT__;
const PUBLISHER = __PUBLISHER__;
const UPDATE_PAGE = __UPDATE_PAGE__;
const SCOPE = self.registration.scope;
const PREFIX = 'last-light:' + SCOPE + ':';
const CACHE = PREFIX + VERSION;
const marker = new URL('.offline-complete', SCOPE).href;
const index = new URL('index.html', SCOPE).href;
const updateURL = new URL('update.html', SCOPE);
const releaseURL = new URL('version.json', SCOPE);
let previous;
let readyCache;
let peerRelease;
let running;
let status = { phase: 'available', done: 0, total: ASSETS.length };

async function installedCaches() {
  const names = await caches.keys();
  const found = await Promise.all(names.map(async name => {
    if (!(name.startsWith(PREFIX) || name.startsWith('sonar-link-'))) return null;
    const cache = await caches.open(name);
    if (name.startsWith(PREFIX)) {
      const complete = await cache.match(marker);
      return complete ? { name, ...await complete.json() } : null;
    }
    // Older installed PWAs had one cache per complete game. Check its scope.
    return await cache.match(index, {ignoreVary:true}) ? {name, built:0} : null;
  }));
  return found.filter(Boolean).sort((a,b) => b.built-a.built);
}
function lastComplete() {
  if (readyCache) return Promise.resolve(readyCache);
  return previous ??= installedCaches().then(found => {
    peerRelease = found[0]?.peer && found[0].built > BUILT ? found[0] : undefined;
    const name = peerRelease?.name ?? (found.some(c => c.name === CACHE) ? CACHE : found[0]?.name);
    fallbackAvailable = Boolean(name && name !== CACHE);
    if (name === CACHE || peerRelease) readyCache = name;
    return name;
  });
}
let fallbackAvailable = false;
const summary = () => ({fallback:fallbackAvailable, type:'last-light-update', version:VERSION, ...status, ...(peerRelease ? {version:peerRelease.version,peer:true,phase:'ready'} : {})});
async function windows() {
  return (await self.clients.matchAll({type:'window',includeUncontrolled:true}))
    .filter(client => client.url.startsWith(SCOPE));
}
async function report(phase, done, file = '') {
  status = {phase, done, total:ASSETS.length, file};
  const clients = await windows();
  for (const client of clients) client.postMessage(summary());
}
async function saveFile(cache, path) {
  const key = new URL(path, SCOPE);
  if (await cache.match(key, {ignoreVary:true})) return;
  const url = new URL(key);
  url.searchParams.set('build', VERSION);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30000);
  try {
    const response = await fetch(url, {cache:'no-store', signal:abort.signal});
    if (!response.ok || response.redirected) throw new Error(path);
    if (!path.endsWith('.html') && response.headers.get('content-type')?.startsWith('text/html')) throw new Error(path);
    if (path === './index.html') {
      const html = await response.clone().text();
      if (!html.includes('name="last-light-build" content="' + VERSION + '"')) throw new Error(path);
    }
    await cache.put(key, response);
  } finally { clearTimeout(timer); }
}
async function download() {
  await lastComplete();
  if (peerRelease) { await report('ready', ASSETS.length); return; }
  const cache = await caches.open(CACHE);
  if (await cache.match(marker)) {
    readyCache = CACHE;
    await report('ready', ASSETS.length);
    return;
  }
  let next = 0, done = 0, failed = '';
  await report('downloading', 0);
  await Promise.all(Array.from({length:4}, async () => {
    while (!failed && next < ASSETS.length) {
      const path = ASSETS[next++];
      try {
        await saveFile(cache, path);
        await report('downloading', ++done);
      } catch {
        failed ||= path;
      }
    }
  }));
  if (failed) {
    await report('failed', done, failed.replace(/^\.\//, ''));
    return;
  }
  // This marker is the commit point. A partial download never becomes the offline game.
  await cache.put(marker, new Response(JSON.stringify({built:BUILT, version:VERSION})));
  previous = readyCache = undefined;
  await lastComplete();
  await report('ready', done);
  // Retain one complete release for already-open tabs with outstanding asset requests.
  const older = (await installedCaches()).filter(c => c.name !== CACHE && c.built <= BUILT);
  const lastModern = older.find(c => c.name.startsWith(PREFIX));
  await Promise.all(older.filter(c => c !== lastModern).map(c => caches.delete(c.name))).catch(() => {});
}
function prepare() {
  return running ??= download().catch(() => report('failed', status.done, 'offline storage'))
    .finally(() => { running = undefined; });
}
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await lastComplete();
    await self.clients.claim();
    if (!new URL(self.location.href).searchParams.has('build')) {
      // These pages cannot display update messages. Open the embedded progress screen
      // as soon as this tiny worker arrives, even if downloading the game later fails.
      for (const client of await windows()) {
        const old = new URL(client.url);
        const url = new URL(updateURL);
        if (old.searchParams.has('radio')) url.searchParams.set('view','audio');
        if (old.pathname.endsWith('/docs/map-study.html')) url.searchParams.set('view','map');
        // The navigation fetch runs after activation. Awaiting it here can block activation itself.
        void client.navigate(url.href).catch(() => {});
      }
    }
  })());
});
const assetPath = path => typeof path === 'string' && /^([\w-]+\/)*[\w-]+[\w.-]*$/.test(path) &&
  path !== 'sw.js' && path !== 'version.json';
async function hashBytes(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), n=>n.toString(16).padStart(2,'0')).join('');
}
async function stagePeerFile(m) {
  if (!/^[a-f0-9]{64}$/.test(m.id)) throw new Error('Invalid update identifier.');
  const name = PREFIX + 'peer-worker-' + m.id, cache = await caches.open(name);
  if (m.operation === 'stage') return {cache:name};
  if (m.operation === 'file') {
    if (!assetPath(m.path) || !(m.bytes instanceof ArrayBuffer) || m.bytes.byteLength > 64*1024*1024)
      throw new Error('Invalid update file.');
    if (!(await cache.match(marker))) {
      await cache.put(new URL(m.path,SCOPE),new Response(m.bytes,{headers:{'Content-Type':m.mime || 'application/octet-stream'}}));
    }
    return {stored:true};
  }
  if (m.operation !== 'commit') throw new Error('Unknown update request.');
  // The service worker owns these writes so the last open tab can close immediately.
  const release = m.release, entry = await cache.match(new URL('peer-release.bin',SCOPE));
  if (!entry || !Array.isArray(release?.files) || release.files.length > 1024)
    throw new Error('The saved update is incomplete. Reopen Receive to continue.');
  const envelope = await entry.arrayBuffer();
  const key = await crypto.subtle.importKey('jwk',PUBLISHER,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if (await hashBytes(envelope) !== m.id || !await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,
    envelope.slice(0,64),new TextEncoder().encode(JSON.stringify(release))))
    throw new Error('The saved update did not verify.');
  const allowed = new Set([marker,new URL('peer-release.bin',SCOPE).href]);
  for (const f of release.files) {
    if (!assetPath(f.path)) throw new Error('Unsupported update file.');
    const url = new URL(f.path,SCOPE).href, saved = await cache.match(url);
    const bytes = saved && await saved.arrayBuffer();
    if (!bytes || bytes.byteLength !== f.size || await hashBytes(bytes) !== f.hash)
      throw new Error('Could not save ' + f.path + '. Reopen Receive to continue.');
    allowed.add(url);
  }
  for (const req of await cache.keys()) if (!allowed.has(req.url)) await cache.delete(req);
  await cache.put(marker,new Response(JSON.stringify({built:release.built,version:release.version,peer:true})));
}
self.addEventListener('message', event => {
  if (event.data?.type === 'last-light-peer-ready' && event.source?.url?.startsWith(SCOPE)) {
    event.waitUntil((async () => {
      if (event.data.operation) {
        const handled = await stagePeerFile(event.data);
        if (handled) { event.ports[0]?.postMessage(handled); return; }
      }
      previous = readyCache = peerRelease = undefined;
      await lastComplete();
      if (peerRelease) {
        await report('ready', ASSETS.length);
        // Keep one previous release for requests from an already-open game.
        const built = peerRelease.built;
        const old = (await installedCaches()).filter(c => c.built < built);
        await Promise.all(old.slice(1).map(c => caches.delete(c.name))).catch(() => {});
      }
      event.ports[0]?.postMessage({version:peerRelease?.version ?? VERSION});
    })().catch(error => event.ports[0]?.postMessage({error:error.message || 'Could not save the update.'})));
    return;
  }
  if (event.data?.type !== 'last-light-status' && event.data?.type !== 'last-light-prepare') return;
  if (!event.source?.url?.startsWith(SCOPE)) return;
  if (event.data.type === 'last-light-prepare') {
    event.waitUntil(prepare());
  } else {
    event.waitUntil((async () => {
      if (await lastComplete() === CACHE) status = {phase:'ready',done:ASSETS.length,total:ASSETS.length};
      event.source.postMessage(summary());
    })());
  }
});
function recovery() {
  const html = UPDATE_PAGE
    .replace('<base href="./">', '<base href="' + SCOPE + '">')
    .replace('<body data-update-page>', '<body data-update-page data-worker-page>');
  return new Response(html, {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || !url.href.startsWith(SCOPE)) return;
  if (url.pathname === releaseURL.pathname || url.pathname === new URL('sw.js',SCOPE).pathname) return;
  if (req.mode === 'navigate' && url.pathname === updateURL.pathname) {
    event.respondWith((async () => {
      await lastComplete();
      if (peerRelease) return (await (await caches.open(peerRelease.name)).match(updateURL)) ?? recovery();
      return recovery();
    })());
    return;
  }
  event.respondWith((async () => {
    const name = await lastComplete();
    if (req.mode === 'navigate' && name !== CACHE && !peerRelease && !(name && (url.searchParams.has('installed') || self.navigator.onLine === false))) {
      // Never boot an index whose scripts are only partly installed.
      return recovery();
    }
    if (name) {
      const cache = await caches.open(name);
      const hit = await cache.match(req, {ignoreSearch:true, ignoreVary:true});
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match(index, {ignoreVary:true})) ?? recovery();
      if (url.pathname.includes('/assets/')) {
        const prior = await caches.match(req, {ignoreSearch:true,ignoreVary:true});
        if (prior) return prior;
      }
    }
    return fetch(req);
  })());
});
