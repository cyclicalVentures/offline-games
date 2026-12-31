/* Generated with the file hashes and chunk boundaries for one complete library. */
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const PLAN = __RELEASE_PLAN__;
__VERSION_LOGIC__
__DELTA_LOGIC__
const BUILT = __BUILT__;
const PUBLISHER = __PUBLISHER__;
const UPDATE_PAGE = __UPDATE_PAGE__;
const SCOPE = self.registration.scope;
const PREFIX = 'last-light:' + SCOPE + ':';
const CACHE = PREFIX + VERSION;
const partialName = CACHE + '-parts';
const pausedURL = new URL('.offline-paused', SCOPE).href;
const marker = new URL('.offline-complete', SCOPE).href;
const index = new URL('index.html', SCOPE).href;
const updateURL = new URL('update.html', SCOPE);
const releaseURL = new URL('version.json', SCOPE);
let previous;
let readyCache;
let peerRelease;
let running, transfer;
const totalBytes = PLAN.reduce((sum, file) => sum + file.size, 0);
let savedBytes = 0, fetchedBytes;
let status = { phase: 'available', done: 0, total: PLAN.length };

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
  return previous ??= installedCaches().then(async found => {
    const newest = found[0];
    // A stale online worker must never replace a newer complete cache.
    peerRelease = newest?.version && newest.version !== VERSION &&
      (newest.built >= BUILT || compareVersion(newest.version, VERSION) >= 0) ? newest : undefined;
    const name = peerRelease?.name ?? (found.some(c => c.name === CACHE) ? CACHE : found[0]?.name);
    fallbackAvailable = Boolean(name && name !== CACHE && !peerRelease);
    previousVersion = fallbackAvailable ? newest.version : undefined;
    if (name === CACHE || peerRelease) readyCache = name;
    else if (fallbackAvailable) {
      // A stopped worker must remember an explicit cancellation. This hint
      // lives with the partial files and is never an installation marker.
      const saved = await caches.match(pausedURL, {cacheName:partialName})
        .then(response => response?.json()).catch(() => undefined);
      if (Number.isSafeInteger(saved?.done) && saved.done >= 0 && saved.done <= PLAN.length &&
          Number.isSafeInteger(saved.savedBytes) && saved.savedBytes >= 0 && saved.savedBytes <= totalBytes) {
        savedBytes = saved.savedBytes;
        status = {phase:'paused', done:saved.done, total:PLAN.length};
      }
    }
    return name;
  });
}
let fallbackAvailable = false, previousVersion;
const summary = () => ({
  type:'last-light-update', version:VERSION, protocol:2, fallback:fallbackAvailable, previousVersion,
  // Legacy pages label the whole offline set as a download if sent totalBytes.
  ...status, fetchedBytes,
  ...(peerRelease ? {version:peerRelease.version,peer:true,phase:'ready'} : {})
});
async function windows() {
  return (await self.clients.matchAll({type:'window',includeUncontrolled:true}))
    .filter(client => client.url.startsWith(SCOPE));
}
// Older inline pages have Retry, but no Continue or pause protocol.
const legacyPages = new Set(), toldPaused = new Set();
function notify(client) {
  const data = summary();
  if (data.phase === 'paused' && legacyPages.has(client.id)) {
    data.phase = 'failed';
    data.file = 'the update (paused)';
  }
  client.postMessage(data);
}
async function report(phase, done, file = '') {
  status = {phase, done, total:PLAN.length, file};
  const clients = await windows();
  for (const client of clients) notify(client);
}
async function paused(done) {
  try {
    const partial = await caches.open(partialName);
    await partial.put(pausedURL, new Response(JSON.stringify({done, savedBytes})));
  } catch { /* Even at the storage limit, let the user play the complete copy. */ }
  await report('paused',done);
}
const packagePath = (path) => path.startsWith('packages/');
function responseFor(file, bytes) {
  const mime = {html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',json:'application/json',
    webmanifest:'application/manifest+json',woff2:'font/woff2',webp:'image/webp',jpg:'image/jpeg',
    png:'image/png',wasm:'application/wasm',md:'text/plain',txt:'text/plain'};
  return new Response(bytes, {headers:{'Content-Type':mime[file.path.split('.').pop()] || 'application/octet-stream',
    'X-Content-Type-Options':'nosniff'}});
}
async function fetchBytes(file, signal, range) {
  if (signal.aborted) throw signal.reason;
  const url = new URL(file.source || file.path, SCOPE);
  if (!file.source) url.searchParams.set('build', VERSION);
  const abort = new AbortController();
  const stop = () => abort.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, 30000);
  try {
    const response = await fetch(url, {
      cache:'no-store', signal:abort.signal, redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
      headers:range ? {Range:'bytes='+range.start+'-'+(range.start+range.size-1)} : {},
    });
    // Cancel an ignored range before consuming an entire unchanged file.
    if (response.status !== (range ? 206 : 200)) {
      await response.body?.cancel();
      throw Error(file.path);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const expected = range ?? file;
    if (bytes.length !== expected.size || await hashBytes(bytes) !== expected.hash) throw Error(file.path);
    // Fetch decodes gzip before arrayBuffer(). Count only verified HTTP bodies
    // from this attempt. If a length is unavailable, show file progress alone.
    const length = Number(response.headers.get('content-length'));
    if (fetchedBytes !== undefined) {
      if (length > 0 && Number.isSafeInteger(length)) fetchedBytes += length;
      else fetchedBytes = undefined;
    }
    return bytes;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
async function saveFile(cache, file, inventory, partial, once, fresh, signal) {
  const key = new URL(file.path,SCOPE).href;
  const staged = await cache.match(key);
  if (staged && await hashBytes(await staged.arrayBuffer()) === file.hash) return;
  let bytes = inventory.files.get(file.hash) || inventory.parts.get(file.hash);
  if (!bytes) {
    // First install and all-new files need every byte. One request is
    // cheaper than a range request per part. Edits use only missing ranges.
    if (fresh || !file.parts.some(([,hash]) => inventory.parts.has(hash) || inventory.files.has(hash))) {
      bytes = await once(file.hash,async ()=>{
        const data = await fetchBytes(file,signal);
        await inventory.add(data);
        return data;
      });
    } else {
      bytes = await assemble(file, file.parts, inventory, (start,size,hash) => once(hash,async ()=>{
        const data = await fetchBytes(file,signal,{start,size,hash});
        await partial.put(new URL('.parts/'+hash,SCOPE), new Response(data));
        return data;
      }));
    }
  }
  if (file.path === 'index.html' &&
      !new TextDecoder().decode(bytes).includes('name="last-light-build" content="' + VERSION + '"')) throw Error(file.path);
  await cache.put(key,responseFor(file,bytes));
}
async function download(signal) {
  await lastComplete();
  if (peerRelease) { await report('ready', PLAN.length); return; }
  const cache = await caches.open(CACHE);
  if (await cache.match(marker)) {
    readyCache = CACHE;
    await report('ready', PLAN.length);
    return;
  }
  let next = 0, done = 0, failed = '';
  savedBytes = 0;
  fetchedBytes = 0;
  await report('downloading', 0);
  const partial = await caches.open(partialName);
  await partial.delete(pausedURL);
  toldPaused.clear();
  const prior = (await installedCaches()).map(c=>c.name);
  const extra = (await caches.keys()).filter(name=>name.startsWith('installed-web-app:') ||
    (name.startsWith(PREFIX) && ![CACHE,partialName].includes(name) && !prior.includes(name)));
  const inventory = await new Inventory().scan([cache,partial,...await Promise.all([...prior,...extra].map(n=>caches.open(n)))]);
  const fresh = inventory.files.size === 0;
  // One request per digest even if two parallel downloads need the same data.
  const pending = new Map();
  function once(hash,load) {
    if (!pending.has(hash)) pending.set(hash,load());
    return pending.get(hash);
  }
  await Promise.all(Array.from({length:4}, async () => {
    while (!failed && !signal.aborted && next < PLAN.length) {
      const file = PLAN[next++];
      try {
        await saveFile(cache, file, inventory, partial, once, fresh, signal);
        // Include verified files reused from the previous install, never
        // count unverified network bytes or partially assembled files.
        savedBytes += file.size;
        await report('downloading', ++done);
      } catch {
        failed ||= file.source ? 'Catan Web' : file.path;
      }
    }
  }));
  if (signal.aborted) {
    await paused(done);
    return;
  }
  if (failed) {
    await report('failed', done, failed.replace(/^\.\//, ''));
    return;
  }
  // This marker is the commit point. A partial download never becomes the offline game.
  await cache.put(marker, new Response(JSON.stringify({built:BUILT, version:VERSION})));
  previous = readyCache = undefined;
  await lastComplete();
  await report('ready', done);
  await caches.delete(partialName);
  // Retain one complete release for already-open tabs with outstanding asset requests.
  const older = (await installedCaches()).filter(c => c.name !== CACHE && c.built <= BUILT);
  const lastModern = older.find(c => c.name.startsWith(PREFIX));
  await Promise.all(older.filter(c => c !== lastModern).map(c => caches.delete(c.name))).catch(() => {});
}
function prepare() {
  if (running) return running;
  transfer = new AbortController();
  return running = download(transfer.signal).catch(() => report('failed', status.done, 'offline storage'))
    .finally(() => { running = transfer = undefined; });
}

// A stored plain sw.js registration can outlive the legacy app by years.
// Probe each live client, never treating an unresponsive tab as legacy on
// its own. The older inline shells also identify themselves on controllerchange.
const probes = new Map();
function hasUpdater(client) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    const finish = supported => {
      probes.delete(client.id);
      clearTimeout(timer);
      port1.close();
      resolve(supported);
    };
    const timer = setTimeout(() => finish(false), 900);
    probes.set(client.id, () => finish(true));
    port1.onmessage = event => {
      if (event.data?.type === 'last-light-inline') finish(true);
    };
    try { client.postMessage({type:'last-light-capabilities'}, [port2]); }
    catch { finish(true); } // The window went away during activation.
  });
}
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const prior = await lastComplete();
    await self.clients.claim();
    // Versioned registrations explicitly use the in-page updater.
    if (new URL(self.location.href).searchParams.has('build')) return;
    await Promise.all((await windows()).map(async client => {
      const old = new URL(client.url);
      if (old.pathname === updateURL.pathname || client.frameType === 'nested') return;
      if (await hasUpdater(client)) return;
      // Only the pre-updater Sonar shell needs an unsolicited navigation.
      // Do not move a hidden, replaced or newly navigated document.
      if (!prior?.startsWith('sonar-link-')) return;
      const live = await self.clients.get(client.id);
      if (!live || live.url !== client.url || live.visibilityState === 'hidden') return;
      const url = new URL(updateURL);
      if (old.searchParams.has('radio')) url.searchParams.set('view','audio');
      if (old.pathname.endsWith('/docs/map-study.html')) url.searchParams.set('view','map');
      // Its fetch depends on activation finishing.
      void live.navigate(url.href).catch(() => {});
    }));
  })());
});
const assetPath = path => typeof path === 'string' && /^([\w-]+\/)*[\w-]+[\w.-]*$/.test(path) &&
  path !== 'sw.js' && path !== 'version.json';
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
  if (!['commit', 'verify', 'activate'].includes(m.operation)) throw new Error('Unknown update request.');
  // The service worker owns these writes so the last open tab can close immediately.
  const release = m.release, entry = await cache.match(new URL('peer-release.bin',SCOPE));
  if (!entry || !Array.isArray(release?.files) || release.files.length > 1024)
    throw new Error('The saved update is incomplete. Reopen Receive to continue.');
  const envelope = await entry.arrayBuffer();
  const key = await crypto.subtle.importKey('jwk',PUBLISHER,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if (await hashBytes(envelope) !== m.id || !await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,
    envelope.slice(0,64),new TextEncoder().encode(JSON.stringify(release))))
    throw new Error('The saved update did not verify.');
  const staged = new URL('.offline-staged',SCOPE).href;
  const allowed = new Set([staged,marker,new URL('peer-release.bin',SCOPE).href]);
  for (const f of release.files) {
    if (!assetPath(f.path)) throw new Error('Unsupported update file.');
    const url = new URL(f.path,SCOPE).href, saved = await cache.match(url);
    const bytes = saved && await saved.arrayBuffer();
    if (!bytes || bytes.byteLength !== f.size || await hashBytes(bytes) !== f.hash)
      throw new Error('Could not save ' + f.path + '. Reopen Receive to continue.');
    allowed.add(url);
  }
  for (const req of await cache.keys()) if (!allowed.has(req.url)) await cache.delete(req);
  const latest = (await installedCaches())[0];
  if (!canAdvance(latest, release)) throw new Error('A newer or incompatible build is already installed.');
  if (m.operation === 'verify') {
    // Durable, but never selected by lastComplete() or navigation fetches.
    await cache.put(new URL('.offline-staged', SCOPE), new Response(m.id));
    return {cache:name, version:release.version};
  }
  const select = async () => {
    if (!canAdvance((await installedCaches())[0], release)) throw new Error('Build already replaced.');
    await cache.put(marker,new Response(JSON.stringify({built:release.built,version:release.version,peer:true})));
    await cache.delete(staged);
  };
  if (m.operation !== 'activate') return select();
  const busy = 'Return to Games on all tabs, then reopen the lobby to apply the update.';
  if (self.navigator.locks) {
    await self.navigator.locks.request('offline-games.play',{ifAvailable:true}, lock => {
      if (!lock) throw new Error(busy);
      return select();
    });
  } else {
    if ((await windows()).length > 1) throw new Error('Close other game tabs to apply the update.');
    await select();
  }
}
// Other tabs may also be receiving. Never interleave a file write with
// the validation and selection of the cache containing that file.
let peerWrites = Promise.resolve();
self.addEventListener('message', event => {
  if (event.data?.type === 'last-light-peer-ready' && event.source?.url?.startsWith(SCOPE)) {
    event.waitUntil((async () => {
      if (event.data.operation) {
        const request = peerWrites.then(() => stagePeerFile(event.data));
        peerWrites = request.then(() => {}, () => {});
        const handled = await request;
        if (handled) { event.ports[0]?.postMessage(handled); return; }
      }
      previous = readyCache = peerRelease = undefined;
      await lastComplete();
      if (peerRelease) {
        await report('ready', PLAN.length);
        // Keep one previous release for requests from an already-open game.
        const built = peerRelease.built;
        const old = (await installedCaches()).filter(c => c.built < built);
        await Promise.all(old.slice(1).filter(c => c.version !== event.data.running).map(c => caches.delete(c.name))).catch(() => {});
      }
      event.ports[0]?.postMessage({version:peerRelease?.version ?? VERSION});
    })().catch(error => event.ports[0]?.postMessage({error:error.message || 'Could not save the update.'})));
    return;
  }
  if (!event.source?.url?.startsWith(SCOPE)) return;
  const msg = event.data;
  if (msg?.type === 'last-light-pause' && msg.version === VERSION) {
    event.waitUntil((async () => {
      await lastComplete();
      if (fallbackAvailable && !peerRelease && status.phase !== 'ready') {
        transfer?.abort();
        await running;
        if (status.phase !== 'ready' && status.phase !== 'paused') await paused(status.done);
      }
      event.ports[0]?.postMessage(summary());
    })());
    return;
  }
  if (msg?.type !== 'last-light-status' && msg?.type !== 'last-light-prepare') return;
  probes.get(event.source.id)?.();
  const client = event.source;
  if (msg.protocol !== 2) legacyPages.add(client.id);
  event.waitUntil((async () => {
    const name = await lastComplete();
    if (msg.type === 'last-light-prepare') {
      if (status.phase === 'paused' && !msg.resume) {
        // .21/.22 auto-prepare on boot. Suppress that attempt when the user
        // picked Play offline. Their next check (Retry) can resume the job.
        if (msg.protocol === 2 || !toldPaused.has(client.id)) {
          toldPaused.add(client.id);
          notify(client);
          return;
        }
      }
      await prepare();
    } else {
      if (name === CACHE) status = {phase:'ready',done:PLAN.length,total:PLAN.length};
      notify(client);
    }
  })());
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
  // A user-initiated Pages download must never resolve to the cached launcher.
  if (url.href.startsWith(SCOPE + 'downloads/android/') && url.pathname.endsWith('.apk')) return;
  // Package bytes can only be read by the verified sandbox launcher.
  if (packagePath(url.href.slice(SCOPE.length))) {
    event.respondWith(new Response(null,{status:404}));
    return;
  }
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
    if (req.mode === 'navigate') {
      // lastComplete selects only committed caches. Keep serving a prior
      // launcher (including .21/.22) across reloads while a new cache fills.
      if (!name) return recovery();
      if (name.startsWith('sonar-link-') && !url.searchParams.has('installed') && self.navigator.onLine !== false)
        return recovery();
    }
    if (name) {
      const cache = await caches.open(name);
      const hit = await cache.match(req, {ignoreSearch:true, ignoreVary:true});
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match(index, {ignoreVary:true})) ?? recovery();
      if (url.pathname.includes('/assets/')) {
        // Never serve a partial or staged peer cache to a running document.
        for (const prior of await installedCaches()) {
          if (prior.name === name) continue;
          const match = await (await caches.open(prior.name)).match(req,{ignoreSearch:true,ignoreVary:true});
          if (match) return match;
        }
      }
    }
    return fetch(req);
  })());
});
