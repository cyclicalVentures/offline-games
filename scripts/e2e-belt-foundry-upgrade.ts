/** Two clean archived installations play another shipped game together first.
 * Only the first can receive a web update. No local storage or service worker writes by this test. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { digest, verifyRelease } from '../src/peer-update/release';
import { canAdvance, versionLabel } from '../src/pwa/version.js';
import { FLEET_GAME_ID, FLEET_RULES } from '../src/games/naval/fleet/orders';
import { exchangeCodes } from './wifi-pair';
import { tap } from './belt-foundry-input';
import { OLDER, SCHEMA } from '../src/games/belt-foundry/core/match';

const from = process.argv.find((a) => a.startsWith('--from='))?.slice(7);
assert(from, 'Supply --from=<preserved signed 0.8.1, 0.9.0, 0.9.1, 0.9.2, 0.9.3, 0.10.0 or 0.10.1 tree>');
const archive = resolve(from),
  target = resolve(process.env.BELT_DIST ?? 'dist');
const rehearsal = process.argv.includes('--rehearse');
async function release(root: string) {
  const bytes = await readFile(join(root, 'peer-release.bin'));
  const manifest = await verifyRelease(bytes);
  const stamp = JSON.parse(await readFile(join(root, 'version.json'), 'utf8'));
  assert.equal(stamp.version, manifest.version);
  assert.equal(stamp.built, manifest.built);
  for (const f of manifest.files) {
    if (f.path.startsWith('packages/')) continue;
    const file = await readFile(join(root, f.path));
    assert.equal(file.length, f.size);
    assert.equal(await digest(file), f.hash, f.path);
  }
  console.log('Verified', manifest.version, manifest.files.length, 'signed entries');
  return { ...manifest, hash: await digest(bytes) };
}
const old = await release(archive),
  next = await release(target);
const known = new Map([
  ['0.8.1-b20261225.0823', '4e90ba8e36529f3c11b6d1bdb949535feee2b144ab584ca8e580a0b6ed099407'],
  ['0.9.0-b20261225.1246', '3e5a2dceef65e58dfff8afce89a4c07b51acda7724779cac156b846d7f63d463'],
  ['0.9.1-b20261225.1314', '48f368ded17b2edce84aad9679f72fdf6c73d45664ce3acb35fb83b0ae2f4ebd'],
  ['0.9.2-b20261225.1322', 'faafe33729e7c109e32b0ea4965fe347bf0c5ae55857eb412606aa50c8948fdc'],
  ['0.9.3-b20261225.1844', 'da0172c4354f81ace542a4ccde2775005d94c9745789caa89acd27eac73d09f1'],
  ['0.10.1-b20261226.0410', '2effb9ea9a3777c5ced128ae4a5359df1bdbfdb1bafa54bb5648a31041b5ca09'],
  ['0.10.0-b20261225.2122', '9d2a27dd6334b41fe2137bee7a19305be58a0ab3d22d90a4855f5d6656af7209'],
]);
if (rehearsal) {
  assert.equal(old.version, '0.8.0-b20261225.0736');
  assert.equal(next.version, '0.8.1-b20261225.0823');
}
const reference = rehearsal ? next : old;
assert.equal(reference.hash, known.get(reference.version), 'Use the exact preserved signed archive');
assert(canAdvance(old, next));
const label = versionLabel(next.version, next.built);
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};
async function device() {
  let root = archive;
  const hits: string[] = [];
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, 'http://127.0.0.1');
      if (!url.pathname.startsWith('/offline-games/')) throw Error('Bad scope');
      const path = url.pathname.slice('/offline-games/'.length) || 'index.html';
      const bytes = await readFile(join(root, path));
      if (root === target) hits.push(path);
      const headers = {
        'content-type': types[extname(path)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      };
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
      if (range) {
        const start = Number(range[1]),
          end = Number(range[2]);
        res
          .writeHead(206, { ...headers, 'content-range': 'bytes ' + start + '-' + end + '/' + bytes.length })
          .end(bytes.subarray(start, end + 1));
      } else res.writeHead(200, headers).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    origin: 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/offline-games/',
    hits,
    connect() {
      root = target;
    },
    async disconnect() {
      if (server.listening)
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        });
    },
  };
}
const endpoints = await Promise.all([device(), device()]);
const browsers = await Promise.all([
  chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] }),
  webkit.launch(),
]);
const errors: string[] = [];
const contexts = await Promise.all(
  browsers.map((b) =>
    b.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    }),
  ),
);
const pages: Page[] = [];
const each = <T>(fn: (p: Page, i: number) => Promise<T>) => Promise.all(pages.map(fn));
const action = (p: Page, a: string) =>
  p
    .locator('[data-action="' + a + '"]')
    .first()
    .click();
const version = (p: Page) => p.locator('meta[name=last-light-build]').getAttribute('content');
const installed = (p: Page) =>
  p.locator('app-update[data-offline-ready=true]').first().waitFor({ state: 'attached', timeout: 45000 });
const round = () =>
  each(async (p) => {
    await p.getByTestId('fleet-first-mate').click();
    await p.getByTestId('fleet-ready').click();
    const skip = p.getByTestId('fleet-replay-skip'),
      next = p.getByTestId('fleet-replay-continue');
    await skip.or(next).first().waitFor();
    if (await skip.isVisible()) await skip.click();
    await next.click();
  });
const fresh = async (i: number) => {
  const p = await contexts[i].newPage();
  p.setDefaultTimeout(22000);
  p.on('pageerror', (err) => errors.push(err.message));
  await p.addInitScript('globalThis.__name=f=>f');
  await p.goto(endpoints[i].origin);
  await installed(p);
  return p;
};
// Read the committed cache used by this profile. A correct version label or a
// verified copy on disk alone would miss stale chunks on the receiving phone.
async function verifyInstalled(p: Page, release: typeof next, expectRelay: boolean) {
  const proof = await p.evaluate(
    async ({ version, built, files, hash, expectRelay }) => {
      const scope = (await navigator.serviceWorker.ready).scope;
      const prefix = 'last-light:' + scope + ':';
      const names = (await caches.keys()).filter((name) => name.startsWith(prefix));
      const url = (path: string) => new URL(path, scope).href;
      const expected = [...files, { path: 'peer-release.bin', size: undefined, hash }];
      for (const name of names) {
        const cache = await caches.open(name);
        const marker = await cache.match(url('.offline-complete'));
        if (!marker) continue;
        const stamp = await marker.json();
        if (stamp.version !== version || stamp.built !== built) continue;
        if (!!stamp.peer !== expectRelay) throw Error('Unexpected update route');
        let bytes = 0;
        for (const f of expected) {
          const response = await cache.match(url(f.path));
          if (!response) throw Error('Missing installed ' + f.path);
          const body = await response.arrayBuffer();
          const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', body)), (n) =>
            n.toString(16).padStart(2, '0'),
          ).join('');
          if (digest !== f.hash || (f.size !== undefined && body.byteLength !== f.size))
            throw Error('Installed bytes differ for ' + f.path);
          bytes += body.byteLength;
        }
        const authorized = new Set([...expected.map((f) => url(f.path)), url('.offline-complete')]);
        const unexpected = (await cache.keys()).filter((request) => !authorized.has(request.url));
        if (unexpected.length) throw Error('Unexpected installed file ' + unexpected[0].url);
        return { version, route: stamp.peer ? 'relay' : 'web', files: expected.length, bytes };
      }
      throw Error('Missing completed cache for ' + version);
    },
    {
      version: release.version,
      built: release.built,
      hash: release.hash,
      files: release.files.map(({ path, size, hash }) => ({ path, size, hash })),
      expectRelay,
    },
  );
  console.log(
    'All signed entries and envelope matched in',
    p.context().browser()?.browserType().name(),
    proof,
  );
}
const checkpoint = (p: Page, i: number) =>
  p.evaluate(
    (key) => {
      const phones = Object.entries(localStorage)
        .filter(([k]) => k.startsWith('offline-games.phone.'))
        .map(([k, raw]) => {
          const phone = JSON.parse(raw);
          return { k, id: phone.id, revoked: !!phone.revoked };
        });
      return { phones, identity: localStorage.getItem('player.id'), save: localStorage.getItem(key) };
    },
    i ? 'last-light.fleet.local.' + FLEET_RULES + '.guest' : 'host.checkpoint.' + FLEET_GAME_ID,
  );
// Read the entire saved solo checkpoint through IndexedDB. No test writes.
const beltCheckpoint = (p: Page) =>
  p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('offline-games.belt-foundry');
      open.onupgradeneeded = () => open.transaction!.abort();
      open.onerror = () => reject(open.error);
      open.onsuccess = () => resolve(open.result);
    });
    try {
      const checkpoints = await new Promise<{ rules: string; state: string }[]>((resolve, reject) => {
        const query = db.transaction('checkpoints').objectStore('checkpoints').getAll();
        query.onerror = () => reject(query.error);
        query.onsuccess = () => resolve(query.result);
      });
      if (checkpoints.length !== 1) throw Error('Expected one solo save');
      const bytes = new TextEncoder().encode(JSON.stringify(checkpoints));
      return {
        rules: checkpoints[0].rules,
        hash: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))),
      };
    } finally {
      db.close();
    }
  });
async function pairLobby() {
  await each(async (p, i) => {
    const panel = p.locator('.lib-lobby');
    if (!(await panel.evaluate((d) => (d as HTMLDetailsElement).open)))
      await panel.locator('summary').click();
    await p.locator('[data-lobby=' + (i ? 'join' : 'host') + ']').click();
  });
  await exchangeCodes(pages[0], pages[1], true);
  await each((p) => p.locator('.lib-lobby[data-connected]').waitFor());
}
try {
  for (const i of [0, 1]) pages.push(await fresh(i));
  await each((p) => verifyInstalled(p, old, false));
  const [h, g] = pages;
  const earlierRules = /^0\.10\.[01]-/.test(old.version) ? '10.14' : /^0\.9\.[23]-/.test(old.version) ? '10.11' : '9.9';
  const previous = /^0\.(9\.[023]|10\.[01])-/.test(old.version);
  // Exiting solo writes a complete checkpoint without pending journal entries.
  const compatible = [SCHEMA, ...OLDER].some((shape) => earlierRules.startsWith(shape + '.'));
  if (previous) {
    await h.getByTestId('open-belt-foundry').tap();
    for (const key of ['solo', 'rivals:1', 'start', 'menu', 'exit']) await tap(h, key);
    await h.locator('.lib-back').click();
    await h.locator('.game-library').waitFor();
  }
  const soloSave = previous ? await beltCheckpoint(h) : null;
  if (soloSave) assert.equal(soloSave.rules, earlierRules);
  await each(async (p, i) => {
    assert.equal(await version(p), old.version);
    await p.getByTestId('open-last-light').click();
    await action(p, 'new-wifi');
    await action(p, i ? 'join-setup' : 'host-setup');
    if (!i) {
      await p.locator('[data-action=length][data-id=short]').click();
      await action(p, 'choose-captain');
    }
    await p.locator('[data-captain-name]').fill(i ? 'Reed' : 'Harbor');
    await p.locator('[data-action=pick-hull][data-id=' + (i ? 'tug' : 'gunboat') + ']').click();
    await p.getByTestId(i ? 'fleet-join' : 'fleet-host').click();
  });
  await action(h, 'wifi-pair');
  await exchangeCodes(h, g, true);
  await h.getByText('Reed', { exact: true }).first().waitFor();
  await h.getByTestId('fleet-lobby-start').click();
  await round();
  for (const p of [g, h]) for (const a of ['menu', 'leave-game', 'park-game']) await action(p, a);
  await each(async (p) => {
    await p.locator('.fl-library-link').click();
    await p.locator('.game-library').waitFor();
  });
  const saved = await each(checkpoint);
  for (const x of saved) {
    assert(x.identity && x.save && x.phones.length === 1 && !x.phones[0].revoked);
    assert.equal(x.phones[0].k, 'offline-games.phone.' + x.phones[0].id);
  }
  console.log('Both archived seats played and parked a Last Light round. One remembered peer per profile.');
  await endpoints[1].disconnect();
  endpoints[0].connect();
  await h.locator('app-update button').first().click();
  await h
    .locator('app-update[data-phase=ready]')
    .first()
    .waitFor({ timeout: 45000 })
    .catch(async (e) => {
      if ((await version(h)) !== next.version) throw e;
    });
  if ((await version(h)) === old.version) await h.locator('app-update button').first().click();
  await h.getByTestId('fleet-version').filter({ hasText: label }).waitFor({ timeout: 45000 });
  await installed(h);
  assert.equal(await version(h), next.version);
  assert.equal(await version(g), old.version);
  assert(endpoints[0].hits.includes('peer-release.bin'));
  await endpoints[0].disconnect();
  console.log('Only Chromium received the signed web update. Both HTTP origins are now closed.');
  await pairLobby();
  await g
    .locator('[data-lobby-update]')
    .filter({ hasText: 'Installed' })
    .waitFor({ state: 'attached', timeout: 85000 });
  assert.deepEqual(endpoints[1].hits, []);
  console.log('WebKit installed via Wi-Fi peer relay without a web origin.');
  await each((p) => p.close());
  for (const i of [0, 1]) pages[i] = await fresh(i);
  await each(async (p, i) => {
    assert.equal(await version(p), next.version);
    assert.equal(await p.getByTestId('fleet-version').first().innerText(), label);
    await verifyInstalled(p, next, i === 1);
    assert.deepEqual(await checkpoint(p, i), saved[i]);
  });
  await pairLobby();
  await each(async (p, i) => {
    await p.getByTestId('open-belt-foundry').tap();
    if (!i && soloSave) {
      await tap(p, 'slots');
      const prior = p.locator('[data-do="slot:0"]');
      await prior.waitFor();
      assert.deepEqual(await beltCheckpoint(p), soloSave);
      if (compatible) {
        assert(await prior.isEnabled());
        await tap(p, 'slot:0');
        await tap(p, 'resume');
        await p.locator('.sheet').waitFor({ state: 'hidden' });
        await p.locator('canvas[data-surface=map]').waitFor();
        await tap(p, 'menu');
        await tap(p, 'exit');
        console.log('The earlier solo checkpoint matched byte for byte and resumed offline.');
      } else {
        assert(await prior.isDisabled());
        assert.match(await prior.innerText(), /another version/);
        console.log('The prior solo checkpoint is intact and marked incompatible.');
        await tap(p, 'back');
      }
    }
    await tap(p, rehearsal ? 'solo' : i ? 'guest' : 'host');
  });
  if (rehearsal) {
    await each(async (p) => {
      await tap(p, 'rivals:1');
      await tap(p, 'start');
    });
  } else {
    // Phones that are linked in the lobby meet at the table by themselves.
    await tap(pages[0], 'rivals:1');
    await each((p) => tap(p, 'ready'));
    await tap(pages[0], 'start');
  }
  await each(async (p, i) => {
    await p.locator(rehearsal ? '[data-surface=map]>svg' : 'canvas[data-surface=map]').waitFor();
    if (!rehearsal) {
      await tap(p, 'systems');
      await p.getByRole('button', { name: /Drill/i }).first().tap();
      await tap(p, 'close');
    }
    assert.deepEqual(await checkpoint(p, i), saved[i]);
  });
  if (!rehearsal) {
    await tap(pages[1], 'pause');
    await each(async (p, i) => {
      await p.locator('[data-do="resume"]').waitFor();
      assert.deepEqual(await checkpoint(p, i), saved[i]);
    });
    console.log('Both seats opened the same new race and observed the guest pause while offline.');
  }
  assert.deepEqual(errors, []);
  console.log(
    'PASS',
    rehearsal ? 'rehearsal' : 'candidate',
    label,
    'both paired profiles opened fresh Belt Foundry offline. Last Light checkpoints and peer identities unchanged.',
  );
} catch (e) {
  for (const p of pages)
    if (!p.isClosed()) console.error(await version(p), (await p.locator('body').innerText()).slice(-450));
  throw e;
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  await Promise.all(endpoints.map((e) => e.disconnect()));
}
