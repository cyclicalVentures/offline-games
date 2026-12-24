/* Generated as a small, self-contained updater. The game download can be retried independently. */
const VERSION = '0.5.1-b1224.0400.a7daa82';
const ASSETS = [
 "./index.html",
 "./docs/map-study.html",
 "./docs/naval-game-rules.md",
 "./docs/naval-charts.md",
 "./docs/naval-ship-modules.md",
 "./docs/naval-game-screen.md",
 "./docs/naval-words.md",
 "./assets/index-Ldu9uooA.js",
 "./assets/map-study-Cc-QSQI2.js",
 "./assets/acoustic-room-DSK7VBj-.js",
 "./assets/awake-9J9OkqxL.js",
 "./assets/bits-72l4ZfXI.js",
 "./assets/controller-CZfNEh0n.js",
 "./assets/defineProperty-SYR3ehuq.js",
 "./assets/dist-ApWYzfgF.js",
 "./assets/external-B43MMdpg.js",
 "./assets/library-CikvAxOl.js",
 "./assets/link-BbagKTfl.js",
 "./assets/map-BelKR5xx.js",
 "./assets/modulepreload-polyfill-BonPLR5H.js",
 "./assets/pair-CZiFroiv.js",
 "./assets/pair-QUfyKNuN.js",
 "./assets/panel-CFd40m_R.js",
 "./assets/pause-clock-BqKPgQJ3.js",
 "./assets/planning-Cg6V79Qp.js",
 "./assets/radio-B50ca92O.js",
 "./assets/rate-control-CIjShF0T.js",
 "./assets/reader-xHNz8vXh.js",
 "./assets/rolldown-runtime-BLXQ4ufn.js",
 "./assets/settings-AUXalaLA.js",
 "./assets/station-B2dPESDe.js",
 "./assets/station-BeZ81oL3.js",
 "./assets/turn-batch-BGIHNskl.js",
 "./assets/ui-Dm7CCNRe.js",
 "./assets/ui-vj6AblsS.js",
 "./assets/upgrades-DWIUy15e.js",
 "./assets/visuals-DFWb2dcw.js",
 "./assets/wifi-room-c2D2S6jp.js",
 "./assets/barlow-condensed-bold-latin-v1xN8_Wq.woff2",
 "./assets/barlow-condensed-license-DnoJEhbG.txt",
 "./assets/external-BxhuD6Dj.css",
 "./assets/fleet-pieces-rG0SO_eQ.webp",
 "./assets/fugaz-one-latin-5IrmUd-K.woff2",
 "./assets/fugaz-one-license-CDHNhhbO.txt",
 "./assets/keyart-BQCo4YCO.webp",
 "./assets/library-Cfc080Lx.css",
 "./assets/pair-DxTPALgO.css",
 "./assets/receiver-worker-BgI819Wi.js",
 "./assets/sea-BkYgWHmJ.webp",
 "./assets/ship-Ht0Uu8jK.webp",
 "./assets/signal-cutter-kAEtWrfi.jpg",
 "./assets/sites-YKd4yvfd.webp",
 "./assets/station-DRuN3YvO.css",
 "./assets/station-mark-C8iwb2BQ.svg",
 "./assets/ui-BkJOl3a3.css",
 "./assets/ui-BuPLmLtq.css",
 "./icons/apple-touch-icon.png",
 "./icons/icon-192.png",
 "./icons/icon-512-maskable.png",
 "./icons/icon-512.png",
 "./licenses/decklink-pairing.txt",
 "./manifest.json",
 "./peer-release.bin",
 "./update.html"
];
const BUILT = 1798084848748;
const PUBLISHER = {
  "kty": "EC",
  "x": "LDPTSJEh-4-MNmWt8he8f_NtZLozhsxpGGpvUCq5jC0",
  "y": "nraevSw35qkO-_GLHNduMz9vxL8VsO13s-MC7C8c_LU",
  "crv": "P-256"
};
const UPDATE_PAGE = "<!doctype html>\n<html lang=\"en\">\n  <head>\n    <meta charset=\"utf-8\">\n    <base href=\"./\">\n    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n    <meta name=\"theme-color\" content=\"#133e43\">\n    <title>Update Offline Games</title>\n    <style>\n      html { color-scheme:dark; background:#133e43; color:#fff0cf; font:16px/1.4 system-ui,sans-serif }\n      body { margin:0; min-height:100vh; min-height:100svh; box-sizing:border-box; display:grid; place-items:center; padding:max(24px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left)) }\n      main { width:min(100%,25rem); border-top:3px double #dbb76e; padding:18px 0 }\n      h1 { margin:0 0 1rem; font-size:clamp(1.7rem,8vw,2.6rem); line-height:1.1 }\n      small { display:block; margin-top:1rem; color:#d5d9c2; overflow-wrap:anywhere }\n    </style>\n  <meta name=\"last-light-build\" content=\"0.5.1-b1224.0400.a7daa82\"><meta name=\"last-light-scope\" content=\"./\"><style>app-update { display: flex; align-items: center; justify-content: space-between; gap: .65rem; min-width:0; text-align:left; }\napp-update .pwa-detail { flex:1; min-width:0; }\napp-update [role=status] { display:block; font: 500 13px/1.25 system-ui,sans-serif; overflow-wrap: anywhere; }\napp-update progress { display:block; width:100%; height:4px; margin-top:5px; accent-color:#ecb969; }\napp-update progress[hidden] { display:none; }\napp-update button { flex:none; min-height:38px; padding:3px 8px; border:1px solid currentColor; border-radius:4px; background:transparent; color:inherit; font:600 13px/1.1 system-ui,sans-serif; cursor:pointer; }\napp-update button:disabled { opacity:.7; cursor:default; }\napp-update button:focus-visible { outline:3px solid #eeac58; outline-offset:2px; }\n.fl-cover-bill app-update { border-top:1px solid #6e8275; margin-top:2px; padding-top:4px; color:#fff1cf; }\n.fl-sheet app-update { margin-block:8px; }\nbody[data-update-page] app-update { display:grid; gap:1rem; }\nbody[data-update-page] app-update [role=status] { font-size:16px; }\nbody[data-update-page] app-update button { justify-self:start; min-height:44px; background:#f3c477; color:#193b3c; padding:8px 16px; }\n@media(max-height:670px) and (orientation:portrait) {\n  .fl-cover-bill app-update { margin:0; padding-top:2px; }\n  .fl-cover-bill app-update button {min-height:32px}\n}\n.pwa-start { margin: max(24px,env(safe-area-inset-top)) auto; width:min(90%,24rem); color:#fff0cf; font:16px system-ui,sans-serif; }\n.pwa-start a { color:inherit; }\n</style></head>\n  <body data-update-page>\n    <main>\n      <h1>Update Offline Games</h1>\n      <app-update>Checking installed games…</app-update>\n      <button type=\"button\" data-play-offline hidden>Play offline</button>\n      <small>Build 0.5.1-b1224.0400.a7daa82</small>\n    </main>\n  <script>/* Inlined in the game and the independent recovery screen so an incomplete game can report its own update. */\n(() => {\n  const build = document.querySelector('meta[name=\"last-light-build\"]').content;\n  const scope = new URL(document.querySelector('meta[name=\"last-light-scope\"]').content, document.baseURI);\n  const recovery = () => document.body?.hasAttribute('data-update-page');\n  const short = version => version.split('-')[0];\n  let sw, registration, latest, received, offlineCopy = false, offlineFallback = false;\n  let checking, attaching, serverFailed = false, didCheck = false, stall, restartTimer, preparing = '';\n  let staleWorker = false;\n  let status = {phase:'checking', text:'Checking for updates…', action:'Check for updates', busy:true};\n  const updatedKey = 'last-light.pwa-updated';\n  function justUpdated() {\n    try { return sessionStorage.getItem(updatedKey) === build; } catch { return false; }\n  }\n  function set(phase,text,action = 'Check for updates',busy = false, done = 0,total = 0) {\n    status = {phase,text,action,busy,done,total};\n    for (const panel of document.querySelectorAll('app-update')) panel.paint?.();\n    if (phase !== 'downloading' && phase !== 'checking') clearTimeout(stall);\n  }\n  function watchdog() {\n    clearTimeout(stall);\n    stall = setTimeout(() => {\n      preparing = '';\n      set('failed','The update stopped responding. Check your connection and retry.','Retry');\n    },45000);\n  }\n  function offline() {\n    if (!received && sw?.controller) {\n      set('checking','Offline. Checking saved files…','Checking…',true);\n      watchdog();\n      send('last-light-status');\n      return;\n    }\n    set('offline', offlineCopy ? 'Offline. This build is ready to play.' : 'Offline. Connect to finish the download.', 'Retry');\n  }\n  function cannotCheck() {\n    if (!navigator.onLine) offline();\n    else set('failed', offlineCopy ? 'Couldn’t reach the update server. This build is ready offline.' : 'Couldn’t reach the update server. Check your connection.', 'Retry');\n  }\n  function displayReady(version) {\n    if (version !== build && !recovery()) {\n      set('ready','Update ' + short(version) + ' is ready.', 'Restart');\n      // A captain writing orders chooses when to restart in Menu.\n      if (document.querySelector('.fl-cover, .game-library') && !document.querySelector('[role=\"dialog\"]')) restartSoon(version);\n    } else if (recovery()) {\n      set('ready','Download complete. Opening your games…','Open game');\n      restartSoon(version);\n    } else if (!navigator.onLine) offline();\n    else if (serverFailed) cannotCheck();\n    else if (didCheck) set('current', justUpdated() ? 'Updated to ' + short(build) + '. Ready offline.' : 'Up to date. Ready offline.');\n    else set('checking','Offline copy ready. Checking for updates…','Check for updates',true);\n  }\n  function openGame(version, fallback = false) {\n    if (!fallback) {\n      try { sessionStorage.setItem(updatedKey,version); } catch { /* No storage permission required. */ }\n    }\n    if (recovery()) {\n      const query = new URLSearchParams(location.search), view = query.get('view');\n      const url = new URL(view === 'map' || location.pathname.endsWith('/docs/map-study.html') ? 'docs/map-study.html' : './', scope);\n      if (view === 'audio' || query.has('radio')) url.searchParams.set('radio','1');\n      if (fallback) url.searchParams.set('installed','1');\n      location.replace(url.href);\n    } else location.reload();\n  }\n  function restartSoon(version) {\n    clearTimeout(restartTimer);\n    restartTimer = setTimeout(() => {\n      if (recovery() || document.querySelector('.fl-cover, .game-library') && !document.querySelector('[role=\"dialog\"]')) openGame(version);\n    },900);\n  }\n  function send(type) {\n    const worker = sw?.controller ?? registration?.active;\n    worker?.postMessage({type});\n  }\n  function requestFiles(version) {\n    if (!navigator.onLine) { offline(); return; }\n    if (preparing === version) return;\n    preparing = version;\n    watchdog();\n    send('last-light-prepare');\n  }\n  function message(event) {\n    const m = event.data;\n    if (m?.type !== 'last-light-update' || !event.source?.scriptURL?.startsWith(scope.href)) return;\n    if (!m.peer && latest && latest !== m.version) {\n      if (new URL(event.source.scriptURL).searchParams.get('build') === latest) {\n        staleWorker = true;\n        preparing = '';\n        set('failed','The server is still sending the previous build. Try again in a moment.','Retry');\n      }\n      return;\n    }\n    received = m;\n    offlineFallback = Boolean(m.fallback);\n    if (m.phase !== 'ready' && !navigator.onLine) {\n      preparing = '';\n      offline();\n      return;\n    }\n    if (m.phase === 'ready') {\n      if (m.peer) latest = m.version;\n      preparing = '';\n      offlineCopy = m.version === build || recovery();\n      displayReady(m.version);\n    } else if (m.phase === 'downloading') {\n      preparing = m.version;\n      watchdog();\n      set('downloading', 'Downloading ' + short(m.version) + ' · ' + m.done + ' of ' + m.total + ' files.', 'Downloading…', true, m.done, m.total);\n    } else if (m.phase === 'failed') {\n      preparing = '';\n      if (!navigator.onLine) offline();\n      else set('failed', 'Couldn’t save ' + m.file.split('/').pop() + '. ' + m.done + ' of ' + m.total + ' files saved.', 'Retry');\n    } else if (m.phase === 'available' && !checking && !serverFailed) requestFiles(m.version);\n  }\n  function watch(reg) {\n    if (registration !== reg) {\n      registration = reg;\n      reg.addEventListener('updatefound', () => watch(reg));\n    }\n    const worker = reg.installing ?? reg.waiting;\n    if (worker && worker !== attaching) {\n      attaching = worker;\n      worker.addEventListener('statechange', () => {\n        const activeBuild = reg.active && new URL(reg.active.scriptURL).searchParams.get('build');\n        if (worker.state === 'redundant' && worker === attaching && !reg.installing && !reg.waiting && activeBuild !== latest) {\n          preparing = '';\n          set('failed','The new updater didn’t start. Check your connection and retry.','Retry');\n        }\n        if (worker.state === 'activated') send('last-light-status');\n      });\n    }\n  }\n  async function check() {\n    if (checking) return checking;\n    const run = async () => {\n      clearTimeout(restartTimer);\n      preparing = '';\n      serverFailed = false;\n      if (!navigator.onLine) { offline(); send('last-light-status'); return; }\n      set('checking','Checking for updates…','Checking…',true);\n      watchdog();\n      const abort = new AbortController(), timer = setTimeout(() => abort.abort(),12000);\n      try {\n        const url = new URL('version.json',scope);\n        url.searchParams.set('check',String(Date.now()));\n        const response = await fetch(url,{cache:'no-store',signal:abort.signal});\n        if (!response.ok) throw new Error('Version check failed');\n        const release = await response.json();\n        if (typeof release.version !== 'string' || !/^\\d+[.]\\d+[.]\\d+-[\\w.-]+$/.test(release.version)) throw new Error('Version check failed');\n        latest = release.version;\n        didCheck = true;\n        if (received?.version === latest && sw.controller) {\n          requestFiles(latest);\n          return;\n        }\n        if (build === latest && sw.controller && document.body.hasAttribute('data-worker-page')) {\n          // This page came directly from the worker for the published build.\n          // Let that worker finish, even if its first status has not arrived yet.\n          send('last-light-status');\n          return;\n        }\n        const script = new URL('sw.js',scope);\n        script.searchParams.set('build',latest);\n        if (staleWorker) script.searchParams.set('retry',String(Date.now()));\n        staleWorker = false;\n        const reg = await sw.register(script,{scope:scope.href,updateViaCache:'none'});\n        watch(reg);\n        if (reg.active?.scriptURL === script.href || received?.version === latest) {\n          // A failed or interrupted attempt resumes from the files already saved.\n          requestFiles(latest);\n        } else {\n          set('checking','Starting the ' + short(latest) + ' update…','Starting…',true);\n          watchdog();\n        }\n      } catch {\n        serverFailed = true;\n        cannotCheck();\n        send('last-light-status');\n        if (recovery() && received && received.phase !== 'ready' && navigator.onLine) requestFiles(received.version);\n      } finally { clearTimeout(timer); }\n    };\n    checking = run().finally(() => {\n      checking = undefined;\n      if (received?.phase === 'available' && received.version === latest && !serverFailed) requestFiles(latest);\n    });\n    return checking;\n  }\n\n  class AppUpdate extends HTMLElement {\n    connectedCallback() {\n      if (!this.hasChildNodes() || !this.querySelector('button')) {\n        this.innerHTML = '<div class=\"pwa-detail\"><span role=\"status\" aria-live=\"polite\" aria-atomic=\"true\"></span><progress hidden aria-label=\"Offline files downloaded\"></progress></div><button type=\"button\"></button>';\n        this.querySelector('button').addEventListener('click', () => status.phase === 'ready' ? openGame(received.version) : check());\n      }\n      this.paint();\n    }\n    paint() {\n      this.dataset.phase = status.phase;\n      this.dataset.offlineReady = String(offlineCopy);\n      const label = this.querySelector('[role=status]'), button = this.querySelector('button'), bar = this.querySelector('progress');\n      const inMatch = status.phase === 'ready' && document.querySelector('.fl-game, .fl-interlude');\n      const message = inMatch ? status.text + ' Finish your match before restarting.' : status.text;\n      if (label.textContent !== message) label.textContent = message;\n      button.textContent = status.action;\n      button.disabled = status.busy;\n      bar.hidden = status.phase !== 'downloading';\n      if (!bar.hidden) { bar.max = status.total; bar.value = status.done; }\n      if (recovery()) {\n        const fallback = document.querySelector('[data-play-offline]');\n        if (fallback) fallback.hidden = !(offlineFallback && (status.phase === 'failed' || status.phase === 'offline'));\n      }\n    }\n  }\n  customElements.define('app-update',AppUpdate);\n  document.addEventListener('click', e => {\n    if (e.target.closest?.('[data-play-offline]')) openGame('',true);\n  });\n  if (build === 'development') { set('development','Development build.','Local build',true); return; }\n  try { sw = navigator.serviceWorker; } catch { /* Restricted browser. */ }\n  if (!sw || !window.isSecureContext) { set('unsupported','Offline installation is unavailable in this browser.','Unavailable',true); return; }\n  sw.addEventListener('message',message);\n  sw.addEventListener('controllerchange', () => {\n    preparing = '';\n    send('last-light-status');\n  });\n  window.addEventListener('offline',offline);\n  window.addEventListener('online',check);\n  document.addEventListener('visibilitychange', () => {\n    if (document.visibilityState === 'visible') void check();\n  });\n  // If this is the embedded recovery screen there is already a worker, even\n  // when the version endpoint is temporarily unavailable.\n  send('last-light-status');\n  void check();\n})();\n</script></body>\n</html>\n";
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
