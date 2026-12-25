/** One connected publisher-side installation and one completely offline old
 * profile. Only normal game commands create saves in these scratch profiles. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { preview } from 'vite';
import { versionLabel } from '../src/pwa/version.js';
import { verifyRelease } from '../src/peer-update/release';
import { exchangeCodes } from './wifi-pair';

const from = process.argv.find((a) => a.startsWith('--from='))?.slice(7);
assert(from, 'Supply --from=<preserved 0.8.0 dist>');
const serve = (outDir: string) =>
  preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const release = async (dir: string) => verifyRelease(await readFile(join(dir, 'peer-release.bin')));
const old = await release(from),
  next = await release('dist');
assert.equal(old.version, '0.8.0-b20261225.0736');
const label = versionLabel(next.version, next.built);
const oldHost = await serve(from);
const origin = oldHost.resolvedUrls!.local[0];
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const other = await webkit.launch();
const context = await browser.newContext({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 844, height: 390 },
});
const failures: string[] = [];
const observe = (p: Page) => {
  p.setDefaultTimeout(18000);
  p.on('pageerror', (e) => failures.push(e.message));
  return p.addInitScript('globalThis.__name=f=>f');
};
const home = await context.newPage(),
  sender = await other.newPage();
const tap = (p: Page, k: string) =>
  p
    .locator('[data-do="' + k + '"]:not([inert] *):visible')
    .first()
    .tap();
const open = async (p: Page) => {
  await observe(p);
  await p.goto(origin);
  await p.getByTestId('open-belt-foundry').click();
  await tap(p, 'solo');
  await tap(p, 'rivals:0');
  await p.locator('[name=seed]').fill('7');
  await tap(p, 'start');
  await p.locator('[data-surface=map]>svg').waitFor();
  if (await p.locator('[data-do=skip]:visible').count()) await tap(p, 'skip');
};
const read = async (p: Page) =>
  p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('offline-games.belt-foundry');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const keys = ['slots', 'journal', 'checkpoints'];
    const tx = db.transaction(keys, 'readonly');
    const tables = keys.map((k) => tx.objectStore(k).getAll());
    const entries = tx.objectStore('journal').getAllKeys();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    const [slots, journal, checkpoints] = tables.map((t) => t.result);
    return {
      slots,
      journal,
      entries: entries.result,
      checkpoints,
      drafts: Object.entries(localStorage)
        .filter(([key]) => key.startsWith('belt-foundry.drawing.'))
        .sort(),
    };
  });
const build = (p: Page) => p.locator('meta[name=last-light-build]').getAttribute('content');
const marker = (p: Page, path: string) =>
  p.evaluate(async (file) => {
    for (const name of await caches.keys()) {
      if (
        name.includes(':peer-worker-') &&
        (await (await caches.open(name)).match(new URL(file, location.href)))
      )
        return true;
    }
    return false;
  }, path);
const install = async (p: Page, url: string) => {
  await observe(p);
  await p.goto(url);
  await p
    .locator('app-update[data-offline-ready=true]')
    .first()
    .waitFor({ state: 'attached', timeout: 30000 });
};
let source: Awaited<ReturnType<typeof preview>> | undefined;
let offline = false;
try {
  await install(home, origin);
  assert.equal(await build(home), old.version);
  await oldHost.close();
  offline = true;
  // No replacement HTTP server will be bound to the receiver's origin.
  const interrupted = await context.newPage();
  await open(interrupted);
  await tap(interrupted, 'fleet');
  await tap(interrupted, 'stance:hold');
  await interrupted.locator('[data-do="stance:hold"].active').waitFor();
  const pending = await read(home);
  assert(
    pending.journal.some((e) => e.action?.envelope.command.type === 'setStance'),
    'Expected an old command in the live journal',
  );
  // Suppress graceful close in this throwaway tab only. A normal pagehide
  // would write a complete checkpoint and make this a second clean save.
  const tab = await context.newCDPSession(interrupted);
  await tab.send('Emulation.setScriptExecutionDisabled', { value: true });
  await interrupted.close();
  const dirty = await read(home);
  console.log('Interrupted old match', dirty.entries.length, 'journal entries remaining');
  assert.equal(dirty.slots.length, 1);
  assert(dirty.journal.some((e) => e.action?.envelope.command.type === 'setStance'));
  const scratch = await context.newPage();
  await open(scratch);
  const navigation = await scratch.evaluate(() => performance.timeOrigin);
  await tap(scratch, 'page:build');
  await tap(scratch, 'part:corridor');
  await tap(scratch, 'place');
  const layout = (p: Page) =>
    p
      .locator('[data-stage=plan]')
      .evaluateAll((list) =>
        list.map((el) => [el.getAttribute('data-module'), el.getAttribute('data-cell')]),
      );
  const draft = await layout(scratch);
  assert.equal(draft.length, 1);
  await tap(scratch, 'page:map');
  source = await serve('dist');
  assert.notEqual(source.resolvedUrls!.local[0], origin);
  await install(sender, source.resolvedUrls!.local[0]);
  assert.equal(await build(sender), next.version);
  await sender.context().grantPermissions(['camera']);
  await sender.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((t) => t.stop());
  });
  for (const [i, p] of [home, sender].entries()) {
    await p.bringToFront();
    await p.locator('.lib-lobby summary').click();
    await p.locator(i ? '[data-lobby=join]' : '[data-lobby=host]').click();
  }
  await exchangeCodes(home, sender, true);
  await home.locator('.lib-lobby[data-connected]').waitFor();
  await home
    .locator('[data-lobby-update]')
    .filter({ hasText: /all tabs|other game tabs/ })
    .waitFor({ state: 'attached', timeout: 55000 });
  assert(await marker(home, '.offline-staged'));
  assert(!(await marker(home, '.offline-complete')));
  assert.equal(await scratch.evaluate(() => performance.timeOrigin), navigation);
  assert.equal(await build(scratch), old.version);
  await scratch.bringToFront();
  await tap(scratch, 'fleet');
  await tap(scratch, 'stance:hold');
  await scratch.locator('[data-do="stance:hold"].active').waitFor();
  await tap(scratch, 'close');
  await tap(scratch, 'menu');
  await tap(scratch, 'exit');
  await scratch.locator('[data-do=slots]').waitFor();
  const before = await read(home);
  assert.equal(before.slots.length, 2);
  assert.equal(before.checkpoints.length, 2);
  assert.deepEqual(before.entries, dirty.entries);
  assert(before.drafts.length > 0);
  assert.equal(await scratch.evaluate(() => performance.timeOrigin), navigation);
  console.log(
    'Sender alone online. Signed upgrade staged over WebRTC. The offline old match continued and saved without a reload.',
  );
  await scratch.locator('.bf .lib-back').click();
  await scratch.locator('.game-library').waitFor();
  await scratch.close();
  await home.bringToFront();
  await home.reload();
  if ((await build(home)) === old.version) {
    await home
      .locator('[data-lobby-update]')
      .filter({ hasText: /Installed/ })
      .waitFor({ state: 'attached' });
    await home.reload();
  }
  await home.getByTestId('fleet-version').filter({ hasText: label }).waitFor();
  assert.equal(await build(home), next.version);
  assert.equal(await home.getByTestId('fleet-version').innerText(), label);
  assert.deepEqual(await read(home), before);
  await home.getByTestId('open-belt-foundry').tap();
  await tap(home, 'slots');
  const slots = home.locator('[data-do^="slot:"]');
  await slots.first().waitFor();
  assert.equal(await slots.count(), 2);
  const unsafe = home.locator('[data-do^="slot:"]:disabled');
  assert.equal(await unsafe.count(), 1);
  assert.match(await unsafe.innerText(), /another version/);
  await home.locator('[data-do^="slot:"]:enabled').tap();
  await tap(home, 'resume');
  await home.locator('.sheet').waitFor({ state: 'hidden' });
  await tap(home, 'fleet');
  await home.locator('[data-do="stance:hold"].active').waitFor();
  await tap(home, 'close');
  await tap(home, 'page:build');
  assert.deepEqual(await layout(home), draft);
  await tap(home, 'page:map');
  await tap(home, 'menu');
  await tap(home, 'exit');
  await home.locator('[data-do=slots]').waitFor();
  const saved = await read(home);
  assert.deepEqual(saved.journal, dirty.journal);
  assert.deepEqual(saved.entries, dirty.entries);
  assert.deepEqual(
    saved.slots.map((s) => s.match),
    before.slots.map((s) => s.match),
  );
  assert.deepEqual(failures, []);
  console.log(
    'Verified',
    label,
    'offline. Clean match resumed with Hold and exact drawing. Interrupted old journal retained and blocked.',
  );
} catch (e) {
  for (const p of [...context.pages(), sender])
    if (!p.isClosed())
      console.error(
        (
          await p
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(-480),
      );
  throw e;
} finally {
  await browser.close();
  await other.close();
  if (!offline) await oldHost.close();
  await source?.close();
}
