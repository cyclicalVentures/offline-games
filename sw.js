/* Offline-first service worker. Generated at build time. */
const VERSION = '0.2.1-b1222.0213.cf0e53d';
const CACHE = 'sonar-link-' + VERSION;
const ASSETS = [
 "./",
 "./index.html",
 "./docs/map-study.html",
 "./docs/naval-game-rules.md",
 "./docs/naval-charts.md",
 "./docs/naval-ship-modules.md",
 "./docs/naval-game-screen.md",
 "./docs/naval-words.md",
 "./assets/index-5d5fkOT-.js",
 "./assets/map-study-DE22ivaC.js",
 "./assets/acoustic-room-BViM2XYN.js",
 "./assets/chart--NKCUCa9.js",
 "./assets/controller-8IxKqylf.js",
 "./assets/controller-CFxfsOMA.js",
 "./assets/defineProperty-SYR3ehuq.js",
 "./assets/dist-ApWYzfgF.js",
 "./assets/map-CbgZeioV.js",
 "./assets/model-Bzo4wKt3.js",
 "./assets/modulepreload-polyfill-BonPLR5H.js",
 "./assets/orders-D1dTdoMD.js",
 "./assets/planning-IzRadm7c.js",
 "./assets/rate-control-BiG7PcbF.js",
 "./assets/sea-3dfxpWJT.js",
 "./assets/settings-CeSmYCum.js",
 "./assets/ship-B6d6BnE0.js",
 "./assets/sites-V-j0S0nW.js",
 "./assets/state-hash-DUA-X3_L.js",
 "./assets/station-Af0cQfkj.js",
 "./assets/station-CC1tn47f.js",
 "./assets/tenders-BL99kteH.js",
 "./assets/turn-batch-BV_iHEmT.js",
 "./assets/ui-BIEdpiIE.js",
 "./assets/ui-DjwU1TxA.js",
 "./assets/barlow-condensed-bold-latin-v1xN8_Wq.woff2",
 "./assets/barlow-condensed-license-DnoJEhbG.txt",
 "./assets/fleet-pieces-rG0SO_eQ.webp",
 "./assets/fugaz-one-latin-5IrmUd-K.woff2",
 "./assets/fugaz-one-license-CDHNhhbO.txt",
 "./assets/keyart-BQCo4YCO.webp",
 "./assets/sea-BkYgWHmJ.webp",
 "./assets/ship-Ht0Uu8jK.webp",
 "./assets/signal-cutter-kAEtWrfi.jpg",
 "./assets/sites-YKd4yvfd.webp",
 "./assets/station-D2q0ntIw.css",
 "./assets/station-mark-C8iwb2BQ.svg",
 "./assets/ui-BOpMAB1w.css",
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
