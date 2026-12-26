/** Two independent signed installations, no HTTP origin after boot. */
import { versionLabel } from '../src/pwa/version.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { exchangeCodes, trackChannels, interruptPhone, background } from './wifi-pair';
import { FLEET_GAME_ID, FLEET_RULES } from '../src/games/naval/fleet/orders';

import type { Table } from '../src/library/saves';

const temp = await mkdtemp(join(tmpdir(), 'offline-games-lobby-'));
const older = process.env.LOBBY_FROM ? resolve(process.env.LOBBY_FROM) : join(temp, 'older');
const newer = process.env.LOBBY_FROM ? resolve('dist') : join(temp, 'newer');
// Both test releases share a disposable trust root. Never issue a release
// with the publisher's credentials just to exercise version skew.
async function fixtures() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  for (const path of ['src', 'scripts', 'docs', 'public', 'index.html', 'vite.config.ts', 'tsconfig.json'])
    await cp(path, join(temp, path), { recursive: true });
  await symlink(resolve('node_modules'), join(temp, 'node_modules'), 'dir');
  await writeFile(
    join(temp, 'src/peer-update/publisher.json'),
    JSON.stringify(publicKey.export({ format: 'jwk' })),
  );
  await writeFile(join(temp, 'release-lock.json'), JSON.stringify({ version: '0.0.0', built: 1 }));
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  for (const [i, dir] of [older, newer].entries()) {
    await writeFile(join(temp, 'package.json'), JSON.stringify({ ...pkg, version: '0.7.' + i }));
    execFileSync(
      resolve('node_modules/.bin/vite'),
      ['build', '--mode', 'release', '--outDir', dir, '--logLevel', 'error'],
      {
        cwd: temp,
        env: {
          ...process.env,
          LAST_LIGHT_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        },
      },
    );
  }
}
let dist = older,
  online = true;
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
const server = createServer(async (req, res) => {
  try {
    if (!online) {
      res.writeHead(503).end();
      return;
    }
    const path = new URL(req.url!, 'http://localhost').pathname.slice(1) || 'index.html';
    if (path.includes('..')) throw Error();
    const bytes = await readFile(join(dist, path));
    res
      .writeHead(200, {
        'content-type': types[extname(path)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      })
      .end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const other = process.argv.includes('--chromium') ? chrome : await webkit.launch();
const pages: Page[] = [],
  errors: string[] = [];
const all = <T>(fn: (p: Page, i: number) => Promise<T>) => Promise.all(pages.map(fn));
const role = (p: Page, r: string) =>
  p
    .locator('[data-role="' + r + '"]')
    .first()
    .click();
const action = (p: Page, a: string) =>
  p
    .locator('[data-action="' + a + '"]')
    .first()
    .click();
const open = (game: string) => all((p) => p.getByTestId('open-' + game).click());
const home = () =>
  all(async (p) => {
    await p.locator('.lib-back,.fl-library-link').first().click();
    await p.locator('.lib-lobby[data-connected]').waitFor();
  });
const board = (p: Page) => p.frameLocator('iframe');
const paired = () =>
  all((p) => p.locator('.lib-bar [role=status]').filter({ hasText: '1 phone paired' }).waitFor());
const key = 'offline-games.catan.v1.';
const read = (p: Page, k: string) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)!), k);
const save = async (p: Page, id: string): Promise<Table> => (await read(p, key + id)).table;
const matches = (p: Page) =>
  p.evaluate(
    (key) =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith(key))
        .map((k) => k.slice(key.length)),
    key,
  );
const leave = async (p: Page) => {
  await role(p, 'leave');
  await role(p, 'choose');
  await p.locator('[data-role=host]').waitFor();
};
const marker = (p: Page, path: string) =>
  p.evaluate(async (path) => {
    for (const name of await caches.keys())
      if (name.includes(':peer-worker-')) {
        const cache = await caches.open(name);
        if (await cache.match(new URL(path, location.href))) return true;
      }
    return false;
  }, path);
const waitMarker = async (p: Page, path: string) => {
  const end = Date.now() + 35000;
  while (!(await marker(p, path))) {
    if (Date.now() > end) throw Error('Waiting for ' + path);
    await p.waitForTimeout(120);
  }
};
const version = async (dir: string) =>
  JSON.parse(await readFile(join(dir, 'version.json'), 'utf8')).version as string;
try {
  if (!process.env.LOBBY_FROM) await fixtures();
  const target = await version(newer);
  assert.notEqual(target, await version(older));
  for (const dir of [older, newer]) await readFile(join(dir, 'peer-release.bin'));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/';
  for (const browser of [chrome, other]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    const p = await context.newPage();
    p.setDefaultTimeout(18000);
    p.on('pageerror', (e) => errors.push(e.message));
    await trackChannels(p);
    await p.goto(url);
    if (browser !== chrome) {
      await p.context().grantPermissions(['camera']);
      await p.evaluate(async () => {
        const s = await navigator.mediaDevices.getUserMedia({ video: true });
        s.getTracks().forEach((t) => t.stop());
      });
    }
    await p.locator('app-update[data-offline-ready=true]').waitFor();
    pages.push(p);
    dist = newer;
  }
  const [host, guest] = pages;
  // A third phone can only see the older host, never the newest source.
  dist = older;
  const neighbor = await chrome.newPage({ viewport: { width: 390, height: 844 } });
  await trackChannels(neighbor);
  await neighbor.goto(url);
  await neighbor.locator('app-update[data-offline-ready=true]').waitFor();
  online = false;
  for (const p of [...pages, neighbor])
    await p.context().route('https://**', (r) => {
      errors.push(r.request().url());
      return r.abort();
    });
  const pair = async () => {
    await all(async (p, i) => {
      const panel = p.locator('.lib-lobby');
      if (!(await panel.evaluate((d) => (d as HTMLDetailsElement).open)))
        await panel.locator('summary').click();
      await p.locator('[data-lobby=' + (i ? 'join' : 'host') + ']').click();
    });
    await exchangeCodes(host, guest, true);
    await all((p) => p.locator('.lib-lobby[data-connected]').waitFor());
  };
  // Damage the real advertisement in transit. Keep the publisher's cache intact.
  await guest.evaluate(() => {
    const send = RTCDataChannel.prototype.send;
    document.documentElement.dataset.corrupt = '1';
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: Uint8Array<ArrayBuffer>) {
      if (data[0] === 4 && document.documentElement.dataset.corrupt) {
        data = data.slice();
        data[37] ^= 1;
      }
      return send.call(this, data);
    } as typeof send;
  });
  // Stop before the second distinct asset. The resumed transfer should use
  // its durable manifest and first chunk instead of asking for them again.
  await host.evaluate(() => {
    const send = RTCDataChannel.prototype.send,
      root = document.documentElement.dataset;
    root.hold = '1';
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: Uint8Array<ArrayBuffer>) {
      if (data[0] === 2 && data[40] === 3) {
        const file = new DataView(data.buffer, data.byteOffset + 37).getUint16(8);
        if (file === 65535) root.manifests = String(Number(root.manifests ?? 0) + 1);
        if (file < 32768 && root.hold) {
          if (root.first) {
            root.paused = '1';
            return;
          }
          root.first = String(file);
        }
      }
      return send.call(this, data);
    } as typeof send;
  });
  await pair();
  await host.locator('[data-lobby-update]').filter({ hasText: 'unsigned' }).waitFor();
  assert.equal(await marker(host, '.offline-staged'), false);
  assert.equal(await marker(guest, '.offline-complete'), false);
  console.log(
    'Paired at Games with HTTP offline. Rejected a bad signature and ignored an older signed build.',
  );
  await open('catan-web');
  await all(async (p, i) => {
    await p.locator('input[name=name]').fill(i ? 'Reed' : 'Harbor');
    await role(p, i ? 'join' : 'host');
  });
  await role(host, 'pair');
  await board(guest)
    .getByRole('button', { name: /^ready$/i })
    .click();
  await board(host)
    .getByRole('button', { name: /start game/i })
    .click();
  await all((p) =>
    board(p)
      .getByText(/starting settlement|Initial Settlement/i)
      .first()
      .waitFor(),
  );
  const active = (await board(host).locator('body').innerText()).includes('Your turn') ? host : guest;
  await board(active).locator('circle[fill=transparent][style*="pointer"]').first().dispatchEvent('click');
  await all((p) =>
    board(p)
      .getByText(/turn .+place a starting road|turn: Initial Road/i)
      .first()
      .waitFor(),
  );
  await board(active).locator('line[stroke=transparent][style*="pointer"]').first().dispatchEvent('click');
  await all((p) =>
    board(p)
      .getByText(/turn .+place a starting road|turn: Initial Road/i)
      .first()
      .waitFor({ state: 'hidden' }),
  );
  const [id] = await matches(host);
  const before = await all((p) => save(p, id));
  assert.ok(before[0].state!.gameState);
  assert.equal(before[0].bindings[before[1].client], before[1].owner);
  assert.deepEqual(before[1].state!.devCardDeckOrder, []);
  await guest.evaluate(() => {
    delete document.documentElement.dataset.corrupt;
  });
  await background(guest, true);
  await host.locator('.lib-bar [role=status]').filter({ hasText: 'Reconnecting' }).waitFor();
  await background(guest, false);
  await paired();
  await host.waitForFunction(() => document.documentElement.dataset.paused === '1');
  await interruptPhone(host, 650);
  await host.evaluate(() => {
    delete document.documentElement.dataset.hold;
  });
  await paired();
  await waitMarker(host, '.offline-staged');
  assert.equal(await marker(host, '.offline-complete'), false);
  assert.equal(await host.evaluate(() => document.documentElement.dataset.manifests), '1');
  // Another launcher in this profile must not activate over the game's
  // same-document route, even if its service worker still sees the old URL.
  const otherTab = await host.context().newPage();
  await otherTab.goto(url);
  otherTab.on('pageerror', (e) => console.error(e));
  await otherTab.locator('.lib-lobby').waitFor();
  await otherTab.locator('summary').click();
  await otherTab
    .locator('[data-lobby-update]')
    .filter({ hasText: /all tabs|other game tabs/ })
    .waitFor({ state: 'attached', timeout: 12000 })
    .catch(async (e) => {
      console.error(
        'Other tab',
        await otherTab.locator('.lib-lobby').innerText(),
        await otherTab.evaluate(() => navigator.locks.query()),
        await marker(otherTab, '.offline-complete'),
      );
      throw e;
    });
  assert.equal(await marker(host, '.offline-complete'), false);
  await otherTab.close();
  await host.bringToFront();
  await interruptPhone(guest, 650);
  await paired();
  console.log(
    'Catan placements, two standby promotions and interrupted transfer verified. No activation during play.',
  );
  await leave(guest);
  await leave(host);
  await role(host, 'host');
  await host.locator('[data-role=pair]').waitFor();
  const otherId = (await matches(host)).find((k) => k !== id)!;
  assert.ok(otherId);
  await guest.locator('[data-save="' + id + '"] [data-role=resume]').click();
  await role(host, 'pair');
  await guest.locator('[data-role=host]').waitFor();
  assert.deepEqual((await save(guest, id)).state!.gameState, before[1].state!.gameState);
  await leave(host);
  const untouched = await save(host, otherId);
  await home();
  await waitMarker(host, '.offline-complete');
  await host.locator('[data-lobby-update]').filter({ hasText: 'Installed' }).waitFor({ state: 'attached' });
  assert.equal(await marker(host, '.offline-complete'), true);
  assert.equal(await marker(guest, '.offline-complete'), false);
  console.log(
    'Wrong Catan slot declined. Selected verified build only at Games with both connections intact.',
  );
  const phone = await host.locator('[data-disconnect]').getAttribute('data-disconnect');
  for (const [p, mode] of [
    [host, 'host'],
    [neighbor, 'join'],
  ] as const) {
    await p.locator('.lib-lobby summary').click();
    await p.locator('[data-lobby=' + mode + ']').click();
  }
  await exchangeCodes(host, neighbor);
  // The existing manual sharing dialog temporarily owns the bandwidth.
  await host.locator('.lib-share').click();
  await neighbor.locator('.lib-lobby[data-connected]').waitFor();
  await neighbor.locator('[data-lobby-update]').filter({ hasText: 'Phone is busy' }).waitFor();
  assert.equal(await marker(neighbor, '.offline-staged'), false);
  await host.locator('[data-peer-update] [data-close]').click();
  await neighbor.evaluate(() => {
    const { testChannels } = window as unknown as { testChannels: RTCDataChannel[] };
    for (const dc of testChannels)
      dc.addEventListener('message', ({ data }) => {
        if (
          (data instanceof ArrayBuffer && new Uint8Array(data)[0] === 1) ||
          (typeof data === 'string' && data.includes('"type":"invite"'))
        )
          document.documentElement.dataset.leak = '1';
      });
  });
  const resume = async (multiple = false) => {
    await open('catan-web');
    await all((p) => p.locator('[data-save="' + id + '"] [data-role=resume]').click());
    await role(host, 'pair');
    if (multiple)
      await host
        .locator('dialog[open] button')
        .filter({ hasText: phone!.slice(0, 8) })
        .click();
    await paired();
    await all(async (p, i) => {
      await board(p).locator('g.settlement-piece').first().waitFor({ state: 'attached' });
      const current = await save(p, id);
      for (const k of ['client', 'owner', 'bindings', 'channel'] as const)
        assert.deepEqual(current[k], before[i][k]);
      for (const k of ['localPlayerId', 'gameState', 'devCardDeckOrder'] as const)
        assert.deepEqual(current.state![k], before[i].state![k]);
    });
    assert.deepEqual(await save(host, otherId), untouched);
    await leave(guest);
    await leave(host);
    await home();
  };
  await resume(true);
  await neighbor
    .locator('[data-lobby-update]')
    .filter({ hasText: 'Installed ' + versionLabel(target) })
    .waitFor();
  assert.equal(await marker(neighbor, '.offline-complete'), true);
  assert.equal(await neighbor.evaluate(() => document.documentElement.dataset.leak), undefined);
  assert.deepEqual(await matches(neighbor), []);
  await neighbor.locator('[data-disconnect]').click();
  await host.locator('.lib-lobby summary').filter({ hasText: '1 connected' }).waitFor();
  await neighbor.close();
  console.log(
    'A third phone installed the relayed build without receiving a Catan invitation, seat or game frame.',
  );
  await open('last-light');
  for (const [i, p] of pages.entries()) {
    await action(p, 'new-wifi');
    await action(p, i ? 'join-setup' : 'host-setup');
    if (!i) {
      await p.locator('[data-action=length][data-id=short]').click();
      await action(p, 'choose-captain');
    }
    await p.locator('[data-captain-name]').fill(i ? 'Reed' : 'Harbor');
    await p.locator('[data-action=pick-hull][data-id=' + (i ? 'tug' : 'gunboat') + ']').click();
    await p.getByTestId(i ? 'fleet-join' : 'fleet-host').click();
  }
  await action(host, 'wifi-pair');
  await host.getByText('Reed', { exact: true }).first().waitFor();
  await host.getByTestId('fleet-lobby-start').click();
  const round = () =>
    all(async (p) => {
      await p.getByTestId('fleet-first-mate').click();
      await p.getByTestId('fleet-ready').click();
      const skip = p.getByTestId('fleet-replay-skip'),
        next = p.getByTestId('fleet-replay-continue');
      await skip.or(next).first().waitFor();
      if (await skip.isVisible()) await skip.click();
      await next.click();
    });
  const park = async () => {
    for (const p of [guest, host]) for (const a of ['menu', 'leave-game', 'park-game']) await action(p, a);
    await home();
  };
  await round();
  const hostKey = 'host.checkpoint.' + FLEET_GAME_ID,
    guestKey = 'last-light.fleet.local.' + FLEET_RULES + '.guest';
  const first = await read(host, hostKey),
    seat = await read(guest, guestKey);
  await park();
  await open('last-light');
  await action(host, 'resume-host');
  await action(guest, 'resume-crew');
  for (const a of ['menu', 'connections', 'wifi-pair', 'close-sheet']) await action(host, a);
  await guest.getByTestId('fleet-ready').waitFor();
  assert.deepEqual((await read(host, hostKey)).gameState, first.gameState);
  for (const k of ['session', 'slot', 'hostId', 'playerId', 'hash'])
    assert.equal((await read(guest, guestKey))[k], seat[k]);
  await round();
  await park();
  console.log(
    'Last Light resumed host state and guest seat, played the next round and returned on the original lobby.',
  );
  await open('four');
  await role(host, 'host');
  await role(guest, 'join');
  await host.locator('[data-pair]').click();
  await host.locator('[data-start]').click();
  await host.locator('[data-col="2"]').click();
  await guest.getByText(/1 moves/).waitFor();
  await home();
  await resume();
  const known = await all((p) =>
    p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('offline-games.phone.'))),
  );
  await host.evaluate(() => {
    (window as unknown as { testChannels: RTCDataChannel[] }).testChannels.forEach((c) => c.close());
  });
  await all((p) => p.locator('.lib-lobby[data-connected]').waitFor({ state: 'detached', timeout: 40000 }));
  await all((p) => p.reload());
  await all((p) =>
    p
      .getByTestId('fleet-version')
      .filter({ hasText: versionLabel(target) })
      .waitFor(),
  );
  await pair();
  await all(async (p, i) =>
    assert.deepEqual(
      await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('offline-games.phone.'))),
      known[i],
    ),
  );
  await resume();
  await host.getByText('Remembered phones', { exact: true }).click();
  await host.locator('[data-phone="' + phone + '"] [data-role=forget]').click();
  await host.locator('dialog.ll-pair [data-yes]').click();
  await host.locator('.lib-back').click();
  await host.locator('.lib-lobby:not([data-connected])').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Four Fathoms played. Lost both channels, cold-booted offline, re-paired original keys, restored exact Catan seats and blocked the live phone.',
  );
} catch (e) {
  for (const p of pages)
    console.error(
      p.url(),
      (
        await p
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(0, 450),
      await p
        .evaluate(async () => [
          document.documentElement.dataset,
          document.querySelector('[data-lobby-update]')?.textContent,
          await Promise.all(
            (await caches.keys()).map(async (name) => [
              name,
              (await (await caches.open(name)).keys())
                .filter((r) => r.url.includes('offline-'))
                .map((r) => r.url),
            ]),
          ),
          localStorage.getItem('offline-games.wifi.events')?.slice(-340),
        ])
        .catch(() => null),
    );
  throw e;
} finally {
  await other.close();
  if (chrome !== other) await chrome.close();
  server.close();
  await rm(temp, { recursive: true, force: true });
}
