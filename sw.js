/* Offline-first service worker. Generated at build time. */
const VERSION = '0.1.0-b1222.0153.06543cc';
const CACHE = 'sonar-link-' + VERSION;
const ASSETS = [
 "./",
 "./index.html",
 "./docs/map-study.html",
 "./docs/naval-game-rules.md",
 "./docs/naval-charts.md",
 "./docs/naval-ship-modules.md",
 "./assets/index-D90kBNlM.js",
 "./assets/map-study-BdFAKJ0f.js",
 "./assets/acoustic-room-BtYStU7f.js",
 "./assets/chart-ClaK_Y99.js",
 "./assets/controller--hJb035R.js",
 "./assets/defineProperty-SYR3ehuq.js",
 "./assets/dist-ApWYzfgF.js",
 "./assets/modulepreload-polyfill-BonPLR5H.js",
 "./assets/orders-BtFyFPFD.js",
 "./assets/rate-control-DZuEJNua.js",
 "./assets/settings-By0UMTvl.js",
 "./assets/station-C1s4M7A-.js",
 "./assets/station-CRrNs7Ci.js",
 "./assets/tenders-CzbcdoBK.js",
 "./assets/turn-batch-BV_iHEmT.js",
 "./assets/ui-D-SUhMba.js",
 "./assets/barlow-condensed-bold-latin-v1xN8_Wq.woff2",
 "./assets/barlow-condensed-license-DnoJEhbG.txt",
 "./assets/fugaz-one-latin-5IrmUd-K.woff2",
 "./assets/fugaz-one-license-CDHNhhbO.txt",
 "./assets/keyart-BQCo4YCO.webp",
 "./assets/sea-BkYgWHmJ.webp",
 "./assets/ship-Ht0Uu8jK.webp",
 "./assets/signal-cutter-kAEtWrfi.jpg",
 "./assets/sites-YKd4yvfd.webp",
 "./assets/station-D2q0ntIw.css",
 "./assets/station-mark-C8iwb2BQ.svg",
 "./assets/ui-odg6eWxb.css",
 "./icons/apple-touch-icon.png",
 "./icons/icon-192.png",
 "./icons/icon-512-maskable.png",
 "./icons/icon-512.png",
 "./manifest.json"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sonar-link-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      // Module and stylesheet requests can send a different Origin header
      // than installation did. These are our own immutable, same-origin files.
      const hit = await c.match(req, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await c.match('./index.html', { ignoreVary: true });
        if (shell) return shell;
      }
      return fetch(req);
    }),
  );
});
