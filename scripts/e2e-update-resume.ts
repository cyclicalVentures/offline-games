/** Run with PWA_FROM and PWA_DIST pointing to installed and target Pages archives.
 * --baseline reproduces the two historical .21 → .22 interruptions.
 * No signing or changes to either archive. */
import { updateFixture } from './update-fixture';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { verifyRelease, digest } from '../src/peer-update/release';
import partner from '../src/library/publisher.json' with { type: 'json' };
if (!process.env.PWA_FROM || !process.env.PWA_DIST)
  throw Error('Set PWA_FROM and PWA_DIST to the two archive paths.');
const old = resolve(process.env.PWA_FROM),
  next = resolve(process.env.PWA_DIST);
const baseline = process.argv.includes('--baseline');
const content: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
};
async function archive(dir: string) {
  const { version } = JSON.parse(await readFile(join(dir, 'version.json'), 'utf8'));
  const envelope = await readFile(join(dir, 'peer-release.bin'));
  const r = await verifyRelease(new Uint8Array(envelope));
  assert.equal(version, r.version);
  for (const f of r.files) {
    if (f.path.startsWith('packages/'))
      assert.ok(partner.files.some((p) => p.sha256 === f.hash && p.maxBytes === f.size));
    else assert.equal(await digest(new Uint8Array(await readFile(join(dir, f.path)))), f.hash, f.path);
  }
  console.log('Signed inventory OK', version, r.files.length);
  return version as string;
}
const prior = await archive(old);
const goal: string = baseline
  ? await archive(next)
  : JSON.parse(await readFile(join(next, 'version.json'), 'utf8')).version;
const future = '99.0.0-b20300101.0001.test';
const fixture = await updateFixture(next, goal, future, false);
const catanKey = 'offline-games.catan.v1.';
async function startCatan(p: Page) {
  await p.getByTestId('open-catan-web').click();
  await p.locator('[data-role=local]').click();
  const frame = p.frameLocator('iframe');
  await frame.getByRole('button', { name: '6', exact: true }).click();
  await frame.getByRole('button', { name: 'Start Game', exact: true }).click();
  await frame.locator('circle[fill=transparent][style*="pointer"]').first().dispatchEvent('click');
  await frame.locator('line[stroke=transparent][style*="pointer"]').first().waitFor({ state: 'attached' });
  await p.locator('[data-role=leave]').click();
  await p.locator('[data-role=choose]').click();
  const slot = await p.locator('[data-save]').first().getAttribute('data-save');
  assert.ok(slot);
  const key = catanKey + slot;
  const saved = await p.evaluate((k) => localStorage.getItem(k), key);
  assert.ok(saved);
  await p.locator('.lib-back').click();
  await phase(p, 'current');
  return { key, saved };
}
async function resumeCatan(p: Page, save: Awaited<ReturnType<typeof startCatan>>) {
  assert.equal(await p.evaluate(({ key, saved }) => localStorage.getItem(key) === saved, save), true);
  await p.context().setOffline(true);
  await p.reload();
  await p.getByTestId('open-catan-web').click();
  await p.locator('[data-save="' + save.key.slice(catanKey.length) + '"] [data-role=resume]').click();
  await p
    .frameLocator('iframe')
    .locator('line[stroke=transparent][style*="pointer"]')
    .first()
    .waitFor({ state: 'attached' });
  console.log('Catan save byte identical; resumed offline at road placement');
}
const committed = (p: Page, version: string) =>
  p.evaluate(async (v) => {
    const name = (await caches.keys()).find((n) => n.endsWith(':' + v));
    return Boolean(
      name && (await (await caches.open(name)).match(new URL('.offline-complete', location.href))),
    );
  }, version);
async function shot(p: Page, name: string) {
  if (process.env.PWA_SHOTS) await p.screenshot({ path: join(process.env.PWA_SHOTS, name + '.png') });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
}
const phase = (p: Page, s: string) =>
  p
    .locator('app-update[data-phase="' + s + '"]')
    .first()
    .waitFor({ timeout: 35000 });
const build = (p: Page) => p.locator('meta[name=last-light-build]').getAttribute('content');
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const mode of baseline
      ? ['automatic', 'bare', 'recheck']
      : ['automatic', 'bare', 'recheck', 'modern', 'cold']) {
      const modern = mode === 'modern',
        cold = mode === 'cold';
      const target = modern ? future : goal;
      let dir = modern || cold ? next : old,
        drop = true,
        upgrading = cold;
      let release!: () => void;
      const gate = new Promise<void>((r) => {
        release = r;
      });
      const reqs: string[] = [];
      const server = createServer(async (req, res) => {
        try {
          const url = new URL(req.url!, 'http://localhost');
          if (!url.pathname.startsWith('/offline-games/')) throw Error();
          const name = url.pathname.slice('/offline-games/'.length) || 'index.html';
          reqs.push(name + url.search);
          if (upgrading && drop && name === 'update.html') {
            if (modern || mode === 'recheck') await gate;
            await new Promise((r) => setTimeout(r, 400));
            if (drop) {
              if (cold) {
                // Correct length and HTTP status, wrong digest.
                const corrupt = await readFile(join(dir, name));
                corrupt[0] ^= 1;
                res.writeHead(200, { 'cache-control': 'no-store' }).end(corrupt);
              } else res.writeHead(503).end();
              return;
            }
          }
          const body = (modern && upgrading && fixture.files.get(name)) || (await readFile(join(dir, name)));
          const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
          if (range) res.setHeader('content-range', 'bytes ' + range[1] + '-' + range[2] + '/' + body.length);
          const payload = range ? body.subarray(+range[1], +range[2] + 1) : body;
          if (modern) res.setHeader('content-length', payload.length);
          res
            .writeHead(range ? 206 : 200, {
              'cache-control': 'no-store',
              'content-type': content[extname(name)] ?? 'application/octet-stream',
            })
            .end(payload);
        } catch {
          res.writeHead(404).end();
        }
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      const site = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/offline-games/';
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      let p = await ctx.newPage();
      p.setDefaultTimeout(13000);
      const errors: string[] = [];
      ctx.on('weberror', (e) => errors.push(e.error().message));
      const nav: string[] = [];
      p.on('framenavigated', (f) => {
        if (f === p.mainFrame()) nav.push(f.url());
      });
      const inline = async () => assert.equal(await p.locator('[data-update-page]').count(), 0);
      try {
        await p.goto(site);
        let save: Awaited<ReturnType<typeof startCatan>> | undefined;
        if (cold) {
          await phase(p, 'failed');
          assert(!(await committed(p, goal)));
          await p.reload();
          await phase(p, 'failed');
          assert.equal(await p.locator('[data-worker-page]').count(), 1);
          assert(!(await p.locator('[data-play-offline]').isVisible()));
          await shot(p, engine.name() + '-cold');
        } else {
          await phase(p, 'current');
          const initial = modern ? goal : prior;
          assert.equal(await build(p), initial);
          assert.ok(reqs.includes('sw.js?build=' + initial));
          if (mode === 'automatic' && !baseline) save = await startCatan(p);
          nav.length = 0;
          const before = await p.evaluate(() => performance.timeOrigin);
          dir = next;
          upgrading = true;
          if (mode === 'recheck') {
            // Background update of the stored .21/.22 URL, still bearing its
            // original query. A static host serves the new worker on this URL.
            const seen = reqs.length;
            await p.evaluate(async () => {
              navigator.serviceWorker.addEventListener(
                'controllerchange',
                () => {
                  document.body.dataset.changedWorker = 'yes';
                },
                { once: true },
              );
              await (await navigator.serviceWorker.ready).update();
            });
            await p.locator('body[data-changed-worker=yes]').waitFor();
            assert(reqs.slice(seen).includes('sw.js?build=' + initial));
            await inline();
          }
          if (mode === 'bare' || modern) {
            // Exercise a saved plain URL without changing the signed page.
            await p.evaluate(async () => {
              await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
            });
            if (baseline) await p.locator('[data-worker-page]').waitFor();
            else {
              await p.waitForFunction(
                () =>
                  navigator.serviceWorker.controller?.state === 'activated' &&
                  !new URL(navigator.serviceWorker.controller.scriptURL).search,
              );
              await inline();
            }
          }
          if (modern) {
            await p.locator('.lib-share').click();
            await p.locator('[data-peer-update] app-update button').click();
            await phase(p, 'downloading');
            await p
              .locator('.pwa-count')
              .filter({ hasText: /[1-9]\d* of \d+ files verified · [\d.]+ (?:[KM]iB|B) downloaded this run/ })
              .waitFor();
            assert.equal(await p.locator('app-update').count(), 1);
            assert.equal(await p.locator('dialog[open]').count(), 1);
            await shot(p, engine.name() + '-dialog');
            await p.getByRole('button', { name: 'Cancel', exact: true }).click();
            await phase(p, 'paused');
            assert(!(await committed(p, target)));
            await p.locator('[data-peer-update] [data-play-offline]').click();
            await p.locator('.game-library app-update[data-phase=paused]').waitFor();
            assert.equal(await p.locator('dialog[open]').count(), 0);
          } else {
            if (mode !== 'bare' || !baseline) await p.locator('app-update button').first().click();
            if (mode === 'recheck') {
              // Close in the middle of downloading, before the gated file
              // can finish. Other cases close after failure or cancellation.
              await phase(p, 'downloading');
              await p.locator('app-update progress[value]:not([value="0"])').waitFor();
            } else await phase(p, 'failed');
            if (mode === 'automatic') assert(reqs.includes('sw.js?build=' + goal));
          }
          assert(await committed(p, initial));
          assert(!(await committed(p, target)));
          const first = await p.locator('[data-update-page]').count();
          if (!baseline || mode !== 'bare') {
            assert.equal(await p.evaluate(() => performance.timeOrigin), before);
            assert.deepEqual(nav, []);
            await inline();
          }
          await p.close();
          p = await ctx.newPage();
          await p.goto(site);
          if (mode === 'recheck') release();
          await phase(p, modern ? 'paused' : 'failed');
          const second = await p.locator('[data-update-page]').count();
          console.log(engine.name(), mode, 'recovery at activation / partial reopen', first, second);
          assert.equal(first, Number(baseline && mode === 'bare'));
          assert.equal(second, Number(baseline));
          if (!baseline) assert.equal(await build(p), initial);
          if (!baseline && (modern || mode === 'bare')) {
            await p.goto(site + 'update.html');
            await phase(p, modern ? 'paused' : 'failed');
            await shot(p, engine.name() + '-recovery-' + mode);
            await p.getByRole('button', { name: 'Play offline' }).click();
            await p.waitForURL(/installed=1/);
            await inline();
            assert.equal(await build(p), initial);
            await phase(p, modern ? 'paused' : 'failed');
            if (modern) {
              release();
              await p.getByRole('button', { name: 'Continue', exact: true }).click();
              await phase(p, 'failed');
            }
          }
        }
        assert(!(await committed(p, target)));
        // A reopened page can briefly report the previous failure before
        // its automatic check starts. Keep failing until an actual tap.
        await p.getByRole('button', { name: 'Retry' }).first().click();
        drop = false;
        await p
          .locator('meta[name=last-light-build][content="' + target + '"]')
          .waitFor({ state: 'attached', timeout: 38000 });
        await phase(p, 'current');
        assert.equal(await build(p), target);
        assert(await committed(p, target));
        await inline();
        if (save) await resumeCatan(p, save);
        assert.deepEqual(errors, []);
        console.log(engine.name(), mode, 'committed', target);
      } catch (e) {
        console.log(
          engine.name(),
          mode,
          nav,
          reqs.filter((s) => s.startsWith('sw.js')),
          (
            await p
              .locator('body')
              .innerText()
              .catch(() => '')
          ).slice(-480),
        );
        throw e;
      } finally {
        release();
        await ctx.close();
        server.closeAllConnections();
        server.close();
      }
    }
  } finally {
    await browser.close();
  }
}
