/** Interrupt a transfer with HTTP offline. Close both clients and finish the install using the other link. */
import { versionLabel } from '../src/pwa/version.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { connectAudio } from './virtual-phones';
import { updateFixture } from './update-fixture';
import { exchangeCodes } from './wifi-pair';
const dist = resolve(process.env.PWA_DIST ?? 'dist'),
  current = JSON.parse(await readFile(join(dist, 'version.json'), 'utf8')).version as string;
const from = process.argv.find((arg) => arg.startsWith('--from='))?.slice(7);
const old = from
  ? (JSON.parse(await readFile(join(from, 'version.json'), 'utf8')).version as string)
  : '0.3.0-b0101.0000.fixture';
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};
const finishOverSound = process.argv.includes('--finish-over-sound');
const fixture = from ? undefined : await updateFixture(dist, current, old, true, finishOverSound);
let before = true,
  offline = false;
const server = createServer(async (req, res) => {
  try {
    if (offline) {
      res.writeHead(503);
      res.end();
      return;
    }
    const path = new URL(req.url!, 'http://localhost').pathname.slice(1) || 'index.html';
    if (path.includes('..')) throw Error();
    const body =
      before && fixture?.files.has(path)
        ? fixture.files.get(path)
        : await readFile(join(before && from ? from : dist, path));
    res.writeHead(200, {
      'content-type': types[extname(path)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const scope = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/';
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const guest = finishOverSound || process.argv.includes('--webkit-receiver') ? await webkit.launch() : browser;
const click = (p: Page, selector: string) => p.locator(selector).first().click();
const menu = async (p: Page) => {
  await p.getByTestId('open-last-light').waitFor();
  if (!(await p.locator('.lib-share').count())) {
    await p.getByTestId('open-last-light').click();
    await click(p, '[data-action="menu"]');
  }
  await click(p, '[data-action="share-update"]');
};
async function ready(p: Page) {
  await p.goto(scope);
  await p.waitForFunction(() => !!document.querySelector('app-update[data-offline-ready=true]'));
}
try {
  const [receiver, sender] = await Promise.all([guest.newContext(), browser.newContext()]);
  const errors: string[] = [];
  async function openPhones() {
    const pages = await Promise.all([receiver.newPage(), sender.newPage()]);
    for (const p of pages) {
      p.setDefaultTimeout(25000);
      p.on('pageerror', (e) => {
        errors.push(e.message);
        console.error('Page:', e.message);
      });
    }
    return pages;
  }
  let [rx, tx] = await openPhones();
  let tracing = process.argv.includes('--trace');
  (async () => {
    while (tracing && browser.isConnected()) {
      await new Promise((r) => setTimeout(r, 5000));
      if (tracing && browser.isConnected())
        console.log(
          'Transfer status',
          await Promise.all(
            [tx, rx].map((p) =>
              p
                .evaluate(
                  () =>
                    document.querySelector('[data-peer-update] [data-status]')?.textContent ??
                    document.querySelector('app-update')?.textContent,
                )
                .catch(() => ''),
            ),
          ),
        );
    }
  })();

  await ready(rx);
  console.log('Older build installed');
  before = false;
  await ready(tx);
  console.log('Newer build installed');
  offline = true;
  for (const ctx of [receiver, sender])
    await ctx.route('https://**/*', (route) => {
      errors.push('Unexpected external request ' + route.request().url());
      return route.abort();
    });
  await Promise.all([connectAudio(tx, [rx]), connectAudio(rx, [tx])]);
  await Promise.all([tx, rx].map((p) => p.reload()));
  await Promise.all([tx, rx].map(menu));
  let resumeOffset = 0;
  if (!finishOverSound) {
    for (const p of [tx, rx]) await click(p, '[data-medium="sound"]');
    await click(tx, '[data-send]');
    await tx.locator('[data-status]').filter({ hasText: 'Ready to send' }).waitFor();
    await click(rx, '[data-receive]');
    await rx.waitForFunction(
      () => {
        const bar = document.querySelector<HTMLProgressElement>('[data-peer-update] [data-transfer]');
        return bar && bar.value > 0 && bar.value < bar.max;
      },
      {},
      { timeout: 120000 },
    );
    resumeOffset = await rx
      .locator('[data-peer-update] [data-transfer]')
      .evaluate((el) => (el as HTMLProgressElement).value);
  } else {
    // Pause mid-file after the final asset's first durable Wi-Fi chunk.
    await rx.evaluate(() => {
      const original = RTCDataChannel.prototype.send;
      RTCDataChannel.prototype.send = function (this: RTCDataChannel, b: ArrayBufferView) {
        if (ArrayBuffer.isView(b)) {
          const p = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
          if (
            p[1] === 76 &&
            p[2] === 85 &&
            p[4] === 3 &&
            new DataView(p.buffer, p.byteOffset + 1).getUint32(10) > 0 &&
            document
              .querySelector('[data-peer-update] [data-status]')
              ?.textContent?.includes('Receiving the updater')
          ) {
            document.documentElement.dataset.paused = '1';
            return;
          }
        }
        return original.call(this, b as Uint8Array<ArrayBuffer>);
      } as typeof original;
    });
    await click(tx, '[data-send]');
    await click(rx, '[data-receive]');
    await exchangeCodes(tx, rx);
    await rx.waitForFunction(() => document.documentElement.dataset.paused === '1');
    resumeOffset = await rx
      .locator('[data-peer-update] [data-transfer]')
      .evaluate((el) => (el as HTMLProgressElement).value);
  }
  if (finishOverSound) await click(rx, '[data-peer-update] [data-close]');
  await Promise.all([tx.close(), rx.close()]);
  [rx, tx] = await openPhones();
  await Promise.all([tx, rx].map(ready));
  await Promise.all([connectAudio(tx, [rx]), connectAudio(rx, [tx])]);
  await Promise.all([tx, rx].map(menu));
  assert.ok((await rx.getByTestId('fleet-version').first().innerText()).includes(versionLabel(old)));
  await rx.evaluate(() => {
    const original = RTCDataChannel.prototype.send;
    const requests: number[][] = [];
    Object.assign(window, { requests });
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, b: ArrayBufferView) {
      if (ArrayBuffer.isView(b)) {
        const p = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
        if (p[1] === 76 && p[2] === 85 && p[4] === 3) {
          const v = new DataView(p.buffer, p.byteOffset + 1);
          requests.push([v.getUint16(8), v.getUint32(10), v.getUint16(14)]);
          document.documentElement.dataset.firstOffset ??= String(v.getUint32(10));
        }
      }
      return original.call(this, b as Uint8Array<ArrayBuffer>);
    } as typeof original;
  });
  if (finishOverSound) {
    await rx.evaluate(() => {
      const status = document.querySelector('[data-peer-update] [data-status]')!;
      const observer = new MutationObserver(() => {
        const label = status.textContent ?? '';
        if (!label.startsWith('Receiving ')) return;
        if (!label.startsWith('Receiving the updater')) document.documentElement.dataset.repeatedFile = label;
        else
          document.documentElement.dataset.soundOffset ??= String(
            document.querySelector<HTMLProgressElement>('[data-peer-update] [data-transfer]')!.value,
          );
      });
      observer.observe(status, { subtree: true, childList: true, characterData: true });
    });
    for (const p of [tx, rx]) await click(p, '[data-medium="sound"]');
  }
  await click(tx, '[data-send]');
  await click(rx, '[data-receive]');
  if (!finishOverSound) await exchangeCodes(tx, rx, true);
  await rx.waitForFunction(
    () =>
      document.documentElement.dataset.repeatedFile ||
      document.querySelector<HTMLElement>('[data-restart]')?.hidden === false,
    {},
    { timeout: finishOverSound ? 240000 : 60000 },
  );
  if (finishOverSound) {
    assert.equal(
      await rx.locator('html').getAttribute('data-repeated-file'),
      null,
      'Previously verified files must never be requested again after a cold reopen.',
    );
    assert.equal(
      Number(await rx.locator('html').getAttribute('data-sound-offset')),
      resumeOffset,
      'Sound should start at the exact saved byte in the final file.',
    );
  }
  if (!finishOverSound) {
    const first = Number(await rx.locator('html').getAttribute('data-first-offset'));
    assert.ok(first >= resumeOffset, 'Wi-Fi must resume at the saved acoustic byte offset');
    console.log('Wi-Fi resumed at acoustic byte', first);
    if (fixture) {
      const requests = await rx.evaluate(() => (window as unknown as { requests: number[][] }).requests);
      const ranges = requests.filter(([file]) => file === fixture.index).map((r) => r.slice(1));
      assert.deepEqual(ranges, fixture.ranges);
      const transferred = ranges.reduce((n, r) => n + r[1], 0);
      assert.ok(transferred > 0 && transferred < fixture.target.size / 2);
      assert.ok(
        !requests.some(([file]) => fixture.packages.includes(file & 0x7fff)),
        'Repeated unchanged web app',
      );
      console.log('Peer transfer for renamed file', transferred, 'of', fixture.target.size, 'bytes', ranges);
    }
  }
  await click(rx, '[data-restart]');
  await rx.waitForFunction(
    (value) => document.querySelector('meta[name=last-light-build]')?.getAttribute('content') === value,
    current,
  );
  await rx.close();
  rx = await receiver.newPage();
  await rx.goto(scope);
  await rx.getByTestId('open-last-light').waitFor();
  assert.ok((await rx.getByTestId('fleet-version').innerText()).includes(versionLabel(current)));
  await rx.getByTestId('open-last-light').click();
  await rx.getByTestId('fleet-local').waitFor();
  await rx.goto(scope + '?game=four');
  await click(rx, '[data-role=local]');
  await rx.locator('.four-cell').first().waitFor();
  await rx.goto(scope + '?game=catan-web');
  await click(rx, '[data-role=local]');
  await rx.frameLocator('iframe').getByRole('button', { name: '6', exact: true }).waitFor();
  await rx.goto(scope);
  await rx.getByTestId('open-belt-foundry').click();
  await rx.locator('.bf [data-do=solo]').waitFor();
  await rx.locator('.bf .lib-back').click();
  await rx.locator('.lib-lobby').waitFor();
  console.log('Opened all four games offline.');
  // The receiver can serve the signed build to a third captain. Same builds end after the offer.
  await click(tx, '[data-peer-update] [data-close]');
  await tx.reload();
  await Promise.all([tx, rx].map(menu));
  await click(rx, '[data-send]');
  await click(tx, '[data-receive]');
  await exchangeCodes(rx, tx);
  await tx
    .locator('[data-peer-update] [data-status]')
    .filter({ hasText: 'Both phones already have' })
    .waitFor();
  await rx.locator('[data-peer-update] [data-status]').filter({ hasText: 'verified the update' }).waitFor();
  // Losing the local installation after opening the panel must not spend a
  // full transfer on a build the worker will reject at commit.
  await click(tx, '[data-send]');
  await click(rx, '[data-receive]');
  await rx.locator('dialog[open] [data-paste]').first().waitFor();
  await rx.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      await cache.delete(new URL('.offline-complete', location.href));
    }
  });
  await exchangeCodes(tx, rx);
  await rx.locator('[data-peer-update] [data-status]').filter({ hasText: 'finish installing Offline Games' }).waitFor();
  tracing = false;
  assert.deepEqual(errors, []);
  console.log(
    'Completed over',
    finishOverSound ? 'sound' : 'local Wi-Fi',
    'after closing both apps. Build',
    current,
    'booted offline twice.',
  );
} finally {
  if (guest !== browser) await guest.close();
  await browser.close();
  await new Promise<void>((r) => server.close(() => r()));
}
