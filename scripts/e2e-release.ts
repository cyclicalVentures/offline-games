/** Upgrade two real 0.6.1 or 0.7.0 PWA profiles at the original path, keeping their origin and storage.
 * Supply the archived Pages tree, never a rebuilt "old" bundle. --published proxies the live
 * channel read-only for the new half of the test, checking every response against dist.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { exchangeCodes } from './wifi-pair';
import { verifyRelease, digest } from '../src/peer-update/release';
import { versionLabel } from '../src/pwa/version.js';
import { FLEET_GAME_ID, FLEET_RULES } from '../src/games/naval/fleet/orders';
import partner from '../src/library/publisher.json' with { type: 'json' };

const from = process.argv.find((a) => a.startsWith('--from='))?.slice(7);
assert.ok(from, 'Pass --from=<archive of Pages commit 040af25 or 7343a6b>');
const old = resolve(from),
  candidate = resolve('dist');
const published = process.argv.includes('--published');
const site = new URL('https://cyclicalventures.github.io/offline-games/');
async function verify(dir: string) {
  const envelope = await readFile(join(dir, 'peer-release.bin'));
  const release = await verifyRelease(envelope);
  const channel = JSON.parse(await readFile(join(dir, 'version.json'), 'utf8'));
  assert.equal(channel.version, release.version);
  const worker = await readFile(join(dir, 'sw.js'), 'utf8');
  assert.ok(worker.includes("const VERSION = '" + release.version + "';"));
  assert.ok(worker.includes('const BUILT = ' + release.built + ';'));
  if (dir === old && release.version === '0.7.0-b20261225.0657') {
    assert.equal(await digest(envelope), '14c3f258d9928a2774955985c3d7153453b8e16f6e291c07a9dcb32c0e95758f');
    assert.equal(
      await digest(Buffer.from(worker)),
      'eafe6744521fa4980da60ddedf0c0093625c8faa3174b0a5c29d3c3ce659b31b',
    );
  } else if (dir === old) {
    assert.equal(release.version, '0.6.1-b1224.0624.ee9d03c');
    assert.equal(await digest(envelope), 'c9cb0211381cde3cc52291c4a8ff69b778c7728e707451a99d603f4bd887061d');
    assert.equal(
      await digest(Buffer.from(worker)),
      '8e25d284fa5243f11ae78dbfdf9dca1045dbea9b9f884f016217a67a2962bd30',
    );
  }
  for (const file of release.files) {
    if (file.path.startsWith('packages/')) {
      assert.ok(partner.files.some((f) => file.hash === f.sha256 && file.size === f.maxBytes));
    } else {
      const bytes = await readFile(join(dir, file.path));
      assert.equal(bytes.length, file.size);
      assert.equal(await digest(bytes), file.hash, file.path);
    }
  }
  console.log(
    'Verified publisher signature and',
    release.files.length,
    'entries for',
    versionLabel(release.version, release.built),
  );
  return release;
}
const before = await verify(old),
  after = await verify(candidate);
const shared = before.version.startsWith('0.7.0-');
const label = versionLabel(after.version, after.built);
const types: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.md': 'text/plain',
};
let directory = old;
let channel: 'normal' | 'down' | 'captive' | 'stale' = 'normal';
const failures: string[] = [];
const proof = new Set<string>();
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url!, site);
    if (url.origin !== site.origin || !url.pathname.startsWith(site.pathname)) throw Error('Scope');
    const path = url.pathname.slice(site.pathname.length) || 'index.html';
    if (channel === 'down') {
      res.writeHead(503).end();
      return;
    }
    if (path === 'version.json' && channel === 'captive') {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Connect to Wi-Fi</title>');
      return;
    }
    const source = path === 'version.json' && channel === 'stale' ? old : directory;
    const body = await readFile(join(source, path));
    const headers = {
      'content-type': types[extname(path)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    };
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
    if (published && source === candidate && !proof.has(url.href)) {
      const resp = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
      if (!resp.ok || !Buffer.from(await resp.arrayBuffer()).equals(body))
        throw Error('Live response differs for ' + url.pathname);
      proof.add(url.href);
    }
    if (range) {
      const start = Number(range[1]),
        end = Number(range[2]);
      res
        .writeHead(206, { ...headers, 'content-range': 'bytes ' + start + '-' + end + '/' + body.length })
        .end(body.subarray(start, end + 1));
    } else res.writeHead(200, headers).end(body);
  } catch (e) {
    if (req.url?.includes('favicon')) {
      res.writeHead(404).end();
      return;
    }
    failures.push(String(e));
    res.writeHead(502).end();
  }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port + site.pathname;
const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const safari = await webkit.launch();
const pages: Page[] = [];
const each = <T>(fn: (p: Page, i: number) => Promise<T>) => Promise.all(pages.map(fn));
const action = (p: Page, a: string) =>
  p
    .locator('[data-action="' + a + '"]')
    .first()
    .click();
const waitPhase = (p: Page, phase: string) =>
  p
    .locator('app-update[data-phase="' + phase + '"]')
    .first()
    .waitFor({ timeout: 60000 });
const installed = (p: Page) =>
  p.locator('app-update[data-offline-ready=true]').first().waitFor({ timeout: 60000 });
const update = (p: Page) => p.locator('app-update button').first().click();
const read = (p: Page, k: string) => p.evaluate((k) => localStorage.getItem(k), k);
const build = (p: Page) => p.locator('meta[name=last-light-build]').getAttribute('content');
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
const keys = ['host.checkpoint.51', 'last-light.fleet.local.18.guest'];
const migrated = ['host.checkpoint.' + FLEET_GAME_ID, 'last-light.fleet.local.' + FLEET_RULES + '.guest'];
const catanPrefix = 'offline-games.catan.v1.';
const catanKeys: string[] = [];
const knownPhones = (p: Page) =>
  p.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('offline-games.phone.'))
      .sort(),
  );
const identity = async (p: Page) =>
  Promise.all(['player.id', 'library.partner.client', 'player.displayName'].map((k) => read(p, k)));
const version = async (p: Page) => {
  await p.getByTestId('fleet-version').first().filter({ hasText: label }).waitFor({ timeout: 60000 });
  assert.equal(await p.getByTestId('fleet-version').first().innerText(), label);
  assert.equal(await build(p), after.version);
};
try {
  for (const browser of [chrome, safari]) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    const p = await ctx.newPage();
    pages.push(p);
    p.setDefaultTimeout(24000);
    p.on('pageerror', (e) => failures.push(e.message));
    await p.goto(origin);
    await installed(p);
    assert.equal(await build(p), before.version);
    assert.equal(await p.locator('.lib-lobby').count(), shared ? 1 : 0);
    await p.getByTestId('open-catan-web').click();
    await p.locator('[data-role=local]').click();
    await p.frameLocator('iframe').getByRole('button', { name: '6', exact: true }).waitFor();
    if (shared) {
      const board = p.frameLocator('iframe');
      await board.getByRole('button', { name: '6', exact: true }).click();
      await board.getByRole('button', { name: 'Start Game', exact: true }).click();
      await board.getByText('Player 6', { exact: true }).first().waitFor();
      await p.locator('[data-role=leave]').click();
      await p.locator('[data-role=choose]').click();
      await p.locator('[data-save]').first().waitFor();
      const key = await p.evaluate(
        (prefix) => Object.keys(localStorage).find((k) => k.startsWith(prefix)),
        catanPrefix,
      );
      assert.ok(key);
      catanKeys.push(key);
    } else assert.ok(await read(p, 'library.partner.client'));
    await p.goto(origin);
    await p.getByTestId('open-last-light').click();
    await installed(p);
  }
  const [h, g] = pages;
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
  await action(h, 'wifi-pair');
  await exchangeCodes(h, g, true);
  await h.getByText('Reed', { exact: true }).first().waitFor();
  await h.getByTestId('fleet-lobby-start').click();
  await round();
  const ids = await each(identity);
  const phones = await each(knownPhones);
  if (shared) assert.ok(phones.every((list) => list.length === 1));
  const boards = shared ? await each((p, i) => read(p, catanKeys[i])) : [];
  if (shared) assert.ok(boards.every((raw) => raw && JSON.parse(raw).table.state.gameState));
  assert.ok(ids.every(([id, client]) => id && (shared || client)));
  console.log('Original release opened Catan and played Last Light over Wi-Fi.');
  await action(h, 'menu');
  await waitPhase(h, 'current');
  const navigation = await h.evaluate(() => performance.timeOrigin);
  directory = candidate;
  await update(h);
  await waitPhase(h, 'ready');
  await h.waitForTimeout(1300);
  assert.equal(await h.evaluate(() => performance.timeOrigin), navigation);
  assert.equal(await build(h), before.version);
  await action(h, 'close-sheet');
  await round();
  console.log('Host continued the old match after Check for updates downloaded the new library.');
  for (const p of [g, h]) for (const a of ['menu', 'leave-game', 'park-game']) await action(p, a);
  const saves = await each((p, i) => read(p, keys[i]));
  assert.ok(saves.every(Boolean));
  if ((await build(h)) === before.version) {
    await waitPhase(h, 'ready');
    await update(h);
  }
  await version(h);
  await installed(h);
  if (await h.locator('.fl-library-link').count()) await h.locator('.fl-library-link').click();
  await version(h);
  assert.equal(await build(g), before.version);
  channel = 'down';
  // Old connections cannot bypass the new key proof or enter the authenticated lobby.
  await g.locator('.fl-library-link').click();
  if (!shared) {
    await g.getByTestId('open-four').click();
    await g.locator('[data-role=host]').click();
    await g.locator('[data-pair]').click();
    await h.locator('.lib-lobby summary').click();
    await h.locator('[data-lobby=join]').click();
    await exchangeCodes(g, h);
    await h
      .locator('[data-lobby-note]')
      .filter({ hasText: /verification|verify|different|interrupted/i })
      .waitFor();
    assert.equal(await h.locator('[data-connected]').count(), 0);
    assert.equal(
      await h.evaluate(
        () => Object.keys(localStorage).filter((k) => k.startsWith('offline-games.phone.')).length,
      ),
      0,
    );
    console.log('Mixed versions declined unauthenticated game pairing without trusting the legacy phone.');
    await g.locator('.lib-back').click();
  } else {
    await update(g);
  }
  await waitPhase(g, 'failed');
  channel = 'normal';
  await update(g);
  await version(g);
  await each(async (p, i) => {
    await installed(p);
    assert.deepEqual(await identity(p), ids[i]);
    if (shared) assert.deepEqual(await knownPhones(p), phones[i]);
    assert.equal(await read(p, keys[i]), saves[i]);
    if (shared) {
      assert.equal(await read(p, catanKeys[i]), boards[i]);
      await p.getByTestId('open-catan-web').click();
      await p
        .locator('[data-save="' + catanKeys[i].slice(catanPrefix.length) + '"] [data-role=resume]')
        .click();
      await p.frameLocator('iframe').getByText('Player 6', { exact: true }).first().waitFor();
      await p.locator('[data-role=leave]').click();
      await p.locator('[data-role=choose]').click();
      await p.locator('.lib-back').click();
    }
    await p.getByTestId('open-last-light').click();
    await version(p);
    await p.locator('.fl-library-link').click();
    await p.locator('.lib-share').click();
    assert.equal(await p.locator('[data-peer-update] [data-build]').innerText(), label);
    await p.locator('[data-peer-update] [data-close]').click();
    await p.context().setOffline(true);
    await p.reload();
    await version(p);
    await waitPhase(p, 'offline');
    assert.doesNotMatch(await p.locator('app-update').innerText(), /up to date/i);
  });
  channel = 'down';
  await each(async (p) => {
    await p.context().setOffline(false);
    await waitPhase(p, 'failed');
  });
  for (const state of ['captive', 'stale', 'normal'] as const) {
    channel = state;
    await each(async (p) => {
      await update(p);
      await waitPhase(p, state === 'normal' ? 'current' : 'failed');
      const text = await p.locator('app-update').innerText();
      if (state === 'normal') assert.match(text, /up to date|updated to/i);
      else assert.doesNotMatch(text, /up to date|updated to/i);
    });
  }
  console.log(
    'Both profiles retained exact checkpoints and identities. Offline, HTTP 503, captive HTML, stale and matching channel distinguished.',
  );
  channel = 'down';
  await each(async (p, i) => {
    await p.locator('.lib-lobby summary').click();
    await p.locator('[data-lobby=' + (i ? 'join' : 'host') + ']').click();
  });
  await exchangeCodes(h, g, true);
  await each(async (p) => {
    await p.locator('.lib-lobby[data-connected]').waitFor();
    await p.getByTestId('open-last-light').click();
  });
  await action(h, 'resume-host');
  await action(g, 'resume-crew');
  for (const a of ['menu', 'connections', 'wifi-pair', 'close-sheet']) await action(h, a);
  await g.getByTestId('fleet-ready').waitFor();
  const current = await each(async (p, i) =>
    JSON.parse((await read(p, migrated[i])) ?? (await read(p, keys[i]))!),
  );
  assert.deepEqual(current[0].gameState, JSON.parse(saves[0]!).gameState);
  for (const key of ['session', 'playerId', 'slot', 'hostId', 'hash'])
    assert.equal(current[1][key], JSON.parse(saves[1]!)[key]);
  await round();
  assert.notEqual(JSON.parse((await read(h, migrated[0]))!).gameState.round, current[0].gameState.round);
  await each(async (p, i) => {
    assert.equal(await read(p, keys[i]), saves[i]);
    assert.ok(await read(p, migrated[i]));
    if (shared) assert.deepEqual(await knownPhones(p), phones[i]);
  });
  assert.deepEqual(failures, []);
  console.log(
    'Both resumed the same board and seats via the launcher and played another round offline.',
    published ? proof.size + ' live responses matched.' : '',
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
      ).slice(-580),
    );
  console.error(failures.slice(-3));
  throw e;
} finally {
  await chrome.close();
  await safari.close();
  server.close();
}
