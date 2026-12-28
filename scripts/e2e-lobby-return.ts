/** Independent origins and real workers. LOBBY_ARCHIVE points to an extracted signed
 * release for the one-time legacy transition. Other builds use a disposable key. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { digest, verifyRelease } from '../src/peer-update/release';
import { fixtures } from './lobby-fixtures';
import { openBelt, tap } from './belt-foundry-party';
import { exchangeCodes } from './wifi-pair';
import { connectAir } from './sound-air';

const temp = await mkdtemp(join(tmpdir(), 'return-'));
const legacy = process.env.LOBBY_ARCHIVE;
const first = process.env.LOBBY_TEST_FROM || join(temp, 'first');
const second = process.env.LOBBY_TEST_TO || join(temp, 'second');
const before = process.argv.includes('--baseline');
const sound = process.argv.includes('--air');
const types: Record<string, string> = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
async function site(dir: string) {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url!, 'http://localhost').pathname.slice(1) || 'index.html';
      if (path.includes('..')) throw Error();
      const data = await readFile(join(dir, path));
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
      const bytes = range ? data.subarray(+range[1], +range[2] + 1) : data;
      if (range) res.setHeader('content-range', `bytes ${range[1]}-${range[2]}/${data.length}`);
      res
        .writeHead(range ? 206 : 200, {
          'content-type': types[extname(path)] ?? 'application/octet-stream',
          'cache-control': 'no-store',
        })
        .end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/',
    use: (path: string) => {
      dir = path;
    },
    stop() {
      server.closeAllConnections();
      server.close();
    },
  };
}
const engines = [
  await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] }),
  await webkit.launch(),
];
const errors: string[] = [];
const shot = async (page: Page, name: string) => {
  if (process.env.BELT_SHOTS) await page.screenshot({ path: join(process.env.BELT_SHOTS, name + '.png') });
};
async function run(label: string, old: string, online: number) {
  const sites = await Promise.all([site(old), site(old)]);
  const pages: Page[] = [];
  const both = <T>(fn: (p: Page, i: number) => Promise<T>) => Promise.all(pages.map(fn));
  try {
    for (const [i, browser] of engines.entries()) {
      const page = await browser.newPage({
        viewport: i ? { width: 844, height: 390 } : { width: 568, height: 320 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: 'reduce',
      });
      pages.push(page);
      page.setDefaultTimeout(18000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(
        (name: string) => {
          localStorage.setItem('player.displayName', name);
          sessionStorage.setItem('boots', String(1 + Number(sessionStorage.getItem('boots'))));
        },
        i ? 'Ben' : 'Kenneth',
      );
    }
    for (const [i, page] of pages.entries()) {
      await page.goto(sites[i].url);
      if (i) {
        await page.context().grantPermissions(['camera']);
        await page.evaluate(async () => {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true });
          stream.getTracks().forEach((t) => t.stop());
        });
      }
      await page.locator('app-update[data-offline-ready=true]').waitFor({ timeout: 45000 });
      await page.locator('.lib-lobby summary').tap();
    }
    const air = sound ? await connectAir(pages) : undefined;
    const [host, guest] = pages;
    const connected = () => both((p) => p.locator('.lib-lobby[data-connected]').waitFor());
    await both((p, i) => p.locator(i ? '[data-lobby=join]' : '[data-lobby=host]').tap());
    await host.locator('.ll-pairing canvas').waitFor();
    await both((p, i) => shot(p, label + '-pair-' + i));
    if (air) {
      await both((p) => p.locator('[data-sound]').tap());
      await both((p) => p.locator('[data-sound]:disabled', { hasText: 'Sound is set up' }).waitFor());
    }
    await exchangeCodes(host, guest, true);
    await connected();
    const identities = () =>
      both((p) =>
        p.evaluate(() => {
          const [{ id, host }] = JSON.parse(localStorage.getItem('offline-games.lobby.last')!);
          return { player: localStorage.getItem('player.id'), host, id };
        }),
      );
    const original = await identities();
    assert.deepEqual(
      original.map((p) => p.host),
      [true, false],
    );
    console.log(
      label,
      'paired',
      original.map((o) => o.id.slice(0, 8)),
    );
    if (before) {
      await openBelt(guest, 'host');
      await guest.locator('.bf h2').filter({ hasText: 'Host a match' }).waitFor();
      await shot(guest, 'legacy-second-host');
      console.log('legacy guest became host while connected');
      await host.locator('[data-action=share-update]').tap();
      await host.locator('[data-peer-update]').waitFor();
      await shot(host, 'legacy-update');
      await host.locator('[data-peer-update] [data-close]').tap();
      await guest.reload();
      await host.locator('[data-mend=code]').waitFor();
      await shot(host, 'legacy-reconnect');
      return;
    }
    const gallery = async () => {
      await both((p) => p.locator('.lib-share').tap());
      await both((p) => p.locator('[data-peer-update][open] app-update').waitFor());
      for (const [i, p] of pages.entries()) {
        assert.equal(await p.locator('app-update').count(), 1);
        await p.locator('[data-medium=sound]').tap();
        await shot(p, label + '-updates-' + i);
        await p.locator('[data-medium=wifi]').tap();
        await p.locator(i ? '[data-receive]' : '[data-send]').tap();
        await p.locator('.ll-pairing[open]').waitFor();
        assert.equal(await p.locator('dialog[open]').count(), 1);
        await p.locator('.ll-pairing [data-cancel]').tap();
        await p.locator('[data-peer-update][open] [data-close]').tap();
        assert.equal(await p.locator('.game-library app-update').count(), 1);
      }
      await guest.locator('[aria-label="Audio check"]').tap();
      await guest.locator('[data-ui=host]', { hasText: 'Host sound test' }).waitFor();
      await guest.locator('[data-ui=open-guide]').tap();
      await guest.locator('.station-guide app-update').waitFor();
      await guest.locator('[data-ui=close-guide]').tap();
      await guest.locator('.station-shell a[href="./"]').tap();
      await connected();
      for (const title of ['four', 'catan-web', 'last-light']) {
        await both((p) => p.getByTestId('open-' + title).tap());
        if (title === 'last-light') {
          await guest.locator('[data-action=menu]').tap();
          await guest.locator('[data-action=share-update]').tap();
          await guest.locator('[data-peer-update] app-update').waitFor();
          await guest.locator('[data-peer-update] [data-close]').tap();
          await guest.locator('[data-action=close-sheet]').first().tap();
          await guest.locator('[data-action=new-wifi]').tap();
          await guest.locator('[data-action=host-setup]:disabled').waitFor();
          await guest.locator('[data-action=setup-back]').tap();
          await guest.locator('[data-action=new-sound]').tap();
          await guest.locator('[data-action=host-setup]:enabled').waitFor();
          await guest.locator('[data-action=setup-back]').tap();
        } else {
          await guest.locator('[data-role=host]:disabled').waitFor();
          await host.locator('[data-role=host]:enabled').waitFor();
        }
        await both((p) => p.locator('.lib-back,.fl-library-link').first().tap());
        await connected();
      }
      assert.deepEqual(await identities(), original);
      console.log(
        'One updates panel, manual QR, diagnostic, saved lobby role in each title and sound-only play OK',
      );
    };
    const checkRoles = async () => {
      await openBelt(guest);
      await guest.locator('[data-do=host]:disabled').waitFor();
      await guest.locator('[data-do=host]').dispatchEvent('click');
      assert.equal(await guest.locator('.bf .setup h2').filter({ hasText: 'Host a match' }).count(), 0);
      if (await guest.locator('.bf .setup').count()) await tap(guest, 'back');
      await openBelt(host);
      await guest.locator('[data-lobby-hint]', { hasText: 'Kenneth' }).waitFor();
      await host.locator('[data-do=guest]:disabled').waitFor();
      await shot(guest, label + '-guest');
    };
    if (old !== legacy) {
      if (online === 0 && !sound) await gallery();
      await checkRoles();
      await both((p) => p.locator('.lib-back').tap());
      await connected();
    }
    const boots = () => both((p) => p.evaluate(() => Number(sessionStorage.getItem('boots'))));
    const initial = await boots();
    if (old === legacy) {
      // 0.22.5 has the original publisher key. Use its own installed HTTPS/localhost
      // update path on both phones. Neither trusts a disposable peer signature.
      sites.forEach((s) => s.use(first));
      await both((p) => p.locator('app-update button').tap());
      await both((p) => p.locator('app-update[data-phase=ready]').waitFor({ timeout: 45000 }));
      await host.waitForTimeout(1650);
      assert.deepEqual(await boots(), initial);
      await both((p) => p.locator('app-update button').tap());
    } else {
      if (online === 2) {
        sites.forEach(s => s.use(second));
        await both(p => p.locator('app-update button').tap());
      } else {
        sites[1 - online].stop();
        sites[online].use(second);
        await pages[online].locator('app-update button').tap();
      }
    }
    const target = JSON.parse(await readFile(join(old === legacy ? first : second, 'version.json'), 'utf8'));
    await both((p) =>
      p
        .locator('meta[name=last-light-build][content="' + target.version + '"]')
        .waitFor({ state: 'attached', timeout: 90000 }),
    );
    console.log(label, 'updated', await boots());
    if (air) {
      await both((p) => p.locator('.mend-card').waitFor());
      await both((p, i) => shot(p, label + '-sound-' + i));
      await both((p) => p.locator('.lib-lobby[data-connected]').waitFor({ timeout: 65000 }));
      assert(air.said.length >= 2);
      console.log('Reconnected without taps, full audio codec', air.said.length, 'bursts');
    } else {
      await both((p) => p.locator('[data-mend=code]').waitFor());
      await both((p, i) => shot(p, label + '-return-' + i));
      await both((p) => p.locator('[data-mend=code]').tap());
      await both((p) => p.locator('.ll-pairing').waitFor());
      await exchangeCodes(host, guest);
    }
    await connected();
    assert.deepEqual(
      await both((p) => p.evaluate(() => sessionStorage.getItem('offline-games.lobby.return.1'))),
      [null, null],
    );
    assert.deepEqual(await identities(), original);
    assert.deepEqual(
      await boots(),
      initial.map((n) => n + 1),
    );
    if (online === 1) {
      await guest.locator('.lib-lobby summary').tap();
      await guest.locator('[data-disconnect]').tap();
      await host.locator('.lib-lobby[data-connected]').waitFor({ state: 'detached' });
      await openBelt(guest, 'host');
      await guest.locator('.bf h2', { hasText: 'Host a match' }).waitFor();
      await tap(guest, 'back');
      await guest.locator('.lib-back').tap();
      for (const [i, p] of pages.entries()) {
        if (!(await p.locator('.lib-lobby[open]').count())) await p.locator('.lib-lobby summary').tap();
        await p.locator(i ? '[data-lobby=join]' : '[data-lobby=host]').tap();
      }
      await exchangeCodes(host, guest);
      await connected();
      assert.deepEqual(await identities(), original);
      console.log('Disconnect restored standalone Host. Rejoined original lobby.');
    }
    await checkRoles();
    await tap(host, 'host');
    await tap(guest, 'guest');
    await tap(host, 'mode:colony');
    await tap(host, 'minutes:30');
    await tap(host, 'rivals:0');
    await guest.locator('.bf', { hasText: 'Colony Expedition · 30 min · 0 rivals' }).waitFor();
    await both((p) => tap(p, 'ready'));
    await host.locator('[data-do=start]:enabled').waitFor();
    await tap(host, 'start');
    await both((p) => p.locator('canvas[data-surface=map]').waitFor());
    await both((p, i) => shot(p, label + '-play-' + i));
    assert.deepEqual(
      await boots(),
      initial.map((n) => n + 1),
    );
    console.log(label, 'one reload, authenticated the original phones, role guards and Colony start OK');
  } catch (error) {
    await both(async (p, i) => {
      console.log(
        i,
        (
          await p
            .locator('body')
            .innerText({ timeout: 1500 })
            .catch(() => '')
        ).slice(0, 700),
      );
      await shot(p, label + '-error-' + i).catch(() => {});
    });
    throw error;
  } finally {
    sites.forEach((s) => s.stop());
    await both((p) => p.close());
  }
}
try {
  if (legacy) {
    const r = await verifyRelease(new Uint8Array(await readFile(join(legacy, 'peer-release.bin'))));
    for (const f of r.files)
      if (!f.path.startsWith('packages/'))
        assert.equal(await digest(new Uint8Array(await readFile(join(legacy, f.path)))), f.hash, f.path);
    console.log('Publisher signature and archive hashes OK', r.version, r.files.length);
  }
  if (!before && !process.env.LOBBY_TEST_FROM && !process.env.LOBBY_TEST_TO)
    await fixtures(temp, first, second, '0.23.');
  if (legacy) await run('legacy', legacy, 0);
  if (!before) for (const i of sound ? [0] : [0, 1, 2]) await run('online-' + i, first, i);
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors);
  await Promise.all(engines.map((b) => b.close()));
  await rm(temp, { recursive: true, force: true });
}
