// Offline launcher check. Vite emits only to memory and all browser requests
// are intercepted. Never fetch the APK or run release/signing plugins here.
import assert from 'node:assert/strict';
import { extname } from 'node:path';
import { webkit } from 'playwright-core';
import { build } from 'vite';
import app from '../src/library/android-app.json' with { type: 'json' };

const result = await build({
  configFile: false, publicDir: false, base: './', logLevel: 'error',
  build: { write: false, target: 'es2020', assetsInlineLimit: 0 },
});
const assets = new Map([result].flat().flatMap(chunk => chunk.output).map(f => [f.fileName, f.code ?? f.source]));
const types = {
  '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.wasm': 'application/wasm',
};
const browser = await webkit.launch({ headless: true,
  executablePath: process.env.WEBKIT_EXEC_PATH && process.env.WEBKIT_EXEC_PATH + '/MiniBrowser',
});
const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const desktop = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
const cases = [
  ['Android browser', android, true],
  ['Android installed PWA', android, true, 'standalone'],
  ['Android tablet', android.replace(' Mobile', ''), true, 'tablet'],
  ['iPhone', ios, false],
  ['iPhone installed PWA', ios, false, 'standalone'],
  ['desktop', desktop, false],
  ['APK without injection', android, false, 'appassets'],
  ['APK bridge', android, false, 'bridge'],
  ['Android WebView', android.replace('Pixel 7)', 'Pixel 7; wv)'), false],
];
console.log('Linux WebKit', browser.version(), 'with simulated UA and display mode');
try {
  for (const [name, userAgent, eligible, variant] of cases) {
    const origin = variant === 'appassets' ? 'https://appassets.androidplatform.net/' : 'https://games.example.test/offline-games/';
    const viewport = variant === 'tablet' ? { width: 900, height: 540 } : { width: 360, height: 800 };
    const context = await browser.newContext({ userAgent, viewport, serviceWorkers: 'block', acceptDownloads: false });
    const errors = [], requests = [];
    await context.route('**/*', async route => {
      const url = route.request().url();
      requests.push(url);
      if (!url.startsWith(origin)) return route.abort();
      const path = url.slice(origin.length).split('?')[0] || 'index.html';
      if (!assets.has(path)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: types[extname(path)] ?? 'application/octet-stream', body: Buffer.from(assets.get(path)) });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(mode => {
      if (mode === 'bridge') window.OfflineGamesLan = { postMessage() {} };
      if (mode === 'standalone') {
        const media = window.matchMedia.bind(window);
        window.matchMedia = q => q === '(display-mode: standalone)' ? { matches: true } : media(q);
        Object.defineProperty(navigator, 'standalone', { value: true });
      }
    }, variant ?? '');
    await page.goto(origin, { waitUntil: 'load' });
    await page.locator('.game-library .lib-share').waitFor({ timeout: 8000 });
    const link = page.locator('a[href$=".apk"]');
    assert.equal(await link.count(), Number(eligible), name);
    assert.equal(await page.locator('.lib-game').count(), 5);
    if (eligible) {
      assert.equal(await link.isVisible(), true);
      assert.match(await link.innerText(), /Download Android app/);
      assert.equal(await link.evaluate(a => a.href), origin + app.path);
      assert.equal(await link.evaluate(a => a.hasAttribute('download')), true);
      const box = await link.boundingBox();
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= viewport.width);
      // Cancel the real user click before the browser can start a download.
      await link.evaluate(a => a.addEventListener('click', event => {
        event.preventDefault();
        a.dataset.explicit = String(event.isTrusted);
      }, { once: true }));
      await link.click({ timeout: 4000 });
      assert.equal(await link.getAttribute('data-explicit'), 'true');
      assert.equal(page.url(), origin);
    }
    assert.deepEqual(requests.filter(url => /\.apk(?:[?#]|$)/i.test(url)), []);
    assert.deepEqual(errors, []);
    console.log(name, eligible ? 'one visible download link, click intercepted' : 'no link', '· zero APK requests');
    await context.close();
  }
} finally {
  await browser.close();
}
