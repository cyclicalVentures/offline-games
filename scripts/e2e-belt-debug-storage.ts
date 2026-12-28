/** Local browser exercise of the real two-seat sessions, menus and IndexedDB. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { launch } from './belt-foundry-play';

const server = await createServer({
  configFile: false, envFile: false, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  define: {
    'import.meta.env.VITE_BELT_DEBUG_URL': JSON.stringify('https://127.0.0.1:8443/v1/belt/log'),
    'import.meta.env.VITE_BELT_DEBUG_PUBLIC': JSON.stringify('A'.repeat(43)),
  },
});
try {
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
    const errors: string[] = [], url = server.resolvedUrls!.local[0];
    await page.route('**/*', route => {
      const request = route.request();
      if (request.url().startsWith(url) && request.method() === 'GET') return route.continue();
      errors.push('Unexpected request');
      return route.abort();
    });
    await launch(page, url, errors);
    console.log(await page.evaluate(async path => (await import(path)).run(), '/tests/belt-foundry/debug-browser.ts'));
    assert.deepEqual(errors, []);
    console.log('Guest isolation, network changes, independent deletion, bounded writes and tamper rejection passed');
  } finally { await browser.close(); }
} finally { await server.close(); }
