/** Run with tsx and a directory containing the two pinned files named pinned.js and pinned.css.
 * Only the publisher HTTP responses are supplied locally. The dev install button,
 * hashes, frame, storage and Wi-Fi pairing are the normal library entry points. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, webkit, type Page, type Browser } from 'playwright-core';
import { createServer } from 'vite';
import publisher from '../src/library/publisher.json';
import { exchangeCodes, background } from './wifi-pair';
import type { Table } from '../src/library/saves';

const files = process.argv[2];
if (!files) throw Error('Pass the directory containing pinned.js and pinned.css.');
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const browsers: Browser[] = [];
const phones: Page[] = [];
const app = (p: Page) => p.frameLocator('iframe');
const role = (p: Page, id: string) => p.locator('[data-role="' + id + '"]');
const tap = (p: Page, name: string) => app(p).getByRole('button', { name, exact: true }).tap();
async function phone(browser: Browser, width = 390, height = 844) {
  const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  phones.push(p);
  p.setDefaultTimeout(7000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await p.route('https://**', async (route) => {
    const file = publisher.files.find((f) => publisher.site + f.name === route.request().url());
    if (!file) return route.abort();
    await route.fulfill({ path: resolve(files, 'pinned.' + file.name.split('.').pop()),
      headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await p.goto(origin);
  await p.getByTestId('open-catan-web').tap();
  await role(p, 'install').tap();
  await role(p, 'local').waitFor();
  assert.equal(await p.locator('[data-role=mode][aria-pressed=true]').innerText(), 'Classic');
  return p;
}

async function exit(p: Page) {
  await role(p, 'leave').tap();
  await role(p, 'choose').tap();
  await role(p, 'local').waitFor();
}
async function shared(p: Page, count: number) {
  await p.locator('[data-mode=twin-isles]').tap();
  await role(p, 'local').tap();
  await tap(p, String(count));
  await p.screenshot({ path: resolve(files, 'setup-' + count + '.png') });
  await tap(p, 'Start game');
  const frame = app(p);
  const target = frame.locator('.sc-target').first();
  await target.waitFor();
  await p.screenshot({ path: resolve(files, 'board-' + count + '.png') });
  assert.equal(await role(p, 'auto-roll').getAttribute('aria-pressed'), 'true');
  for (let i = 0; i < count * 2; ++i) {
    if (i && i !== count) await tap(p, 'Show Cards');
    await target.tap();
    const ship = frame.getByRole('button', { name: 'Ship', exact: true });
    await ship.waitFor();
    if (await ship.isEnabled()) await ship.tap();
    await target.tap();
    if (i === 0) {
      await exit(p);
      await role(p, 'resume').first().tap();
    }
  }
  await frame.locator('button[data-auto-roll]').waitFor();
  await frame.locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' });
  await frame.locator('.og-show').waitFor({ state: 'detached' });
  if (await frame.locator('.robber-targets').count()) {
    await frame.locator('[aria-label^="Pirate "]').first().tap();
    if (await frame.locator('[aria-label="Steal from"]').count())
      await frame.locator('[aria-label="Steal from"] button').last().tap();
  }
  await p.screenshot({ path: resolve(files, 'play-' + count + '.png') });
  await tap(p, 'End');
  await tap(p, 'Show Cards');
  if (count > 4) await tap(p, 'Pass');
  await exit(p);
  console.log('Shared setup, resume, auto roll and end turn', count);
}

async function record(p: Page, id?: string): Promise<Table> {
  return p.evaluate((id) => {
    const prefix = 'offline-games.catan.v1.';
    return Object.keys(localStorage).filter((k) => id ? k === prefix + id : k.startsWith(prefix))
      .map((k) => JSON.parse(localStorage.getItem(k)!).table).sort((a,b) => b.saved - a.saved)[0];
  }, id);
}

async function paired(group: Page[]) {
  const [host, ...guests] = group;
  await host.locator('[data-mode=twin-isles]').tap();
  const pair = async (guest: Page) => {
    await role(host, 'pair').tap();
    await exchangeCodes(host, guest);
    await guest.locator('.lib-bar [role=status]').filter({ hasText: '1 phone paired' }).waitFor();
  };
  for (const [i, p] of group.entries()) {
    await p.locator('input[name=name]').fill(['Kay', 'Lou', 'Mia', 'Noa'][i]);
    await role(p, i ? 'join' : 'host').tap();
    if (i) {
      await pair(p);
      await tap(p, 'Ready');
    }
  }
  await tap(host, 'Start game');
  await Promise.all(group.map((p) => app(p).locator('.sc-game').waitFor()));
  const { id } = await record(host);
  async function check() {
    const saved = await record(host, id);
    const g = saved.state!.gameState!;
    assert.equal(g.scenario, 'twin-isles');
    assert.ok('private' in g && saved.state!.devCardDeckOrder.length);
    for (const guest of guests) {
      await guest.waitForFunction(({id, revision}) => {
        const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table;
        return !t.pendingAction && t.revision >= revision;
      }, { id, revision: saved.revision });
      const t = await record(guest, id);
      assert.deepEqual(t.state!.devCardDeckOrder, []);
      const view = t.state!.gameState!;
      assert.ok(!('private' in view));
      for (const k of ['edges', 'vertices', 'hexes', 'phase', 'currentPlayerId', 'log', 'turnOrder'] as const)
        assert.deepEqual(view[k], g[k]);
      for (const player of view.players) {
        if (player.id === t.client) continue;
        assert.ok('hiddenResourceCount' in player);
      }
    }
    return saved;
  }
  let saved = await check();
  for (let i = 0; i < 4 * group.length; i++) {
    const seats = await Promise.all(group.map((p) => record(p, id)));
    const active = group[seats.findIndex((t) => t.client === saved.state!.gameState!.currentPlayerId)];
    const f = app(active);
    if (i % 2) {
      const ship = f.getByRole('button', { name: 'Ship', exact: true });
      await ship.waitFor();
      if (await ship.isEnabled()) await ship.tap();
    }
    await f.locator('.sc-target').first().tap();
    await host.waitForFunction(({id, revision}) =>
      JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table.revision > revision,
      { id, revision: saved.revision });
    saved = await check();
    if (i === 2) {
      await background(guests[0], true);
      await host.locator('.lib-bar [role=status]').filter({ hasText: 'Reconnecting' }).waitFor();
      await background(guests[0], false);
      await host.locator('.lib-bar [role=status]').filter({ hasText: '2 phones paired' }).waitFor();
      assert.equal((await check()).revision, saved.revision);
    }
  }
  await Promise.all(group.map((p) =>
    app(p).locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' })));
  saved = await check();
  assert.ok(Object.keys(saved.receipts ?? {}).length === guests.length);
  for (const p of [...guests, host]) await exit(p);
  for (const p of group) {
    await p.locator('[data-save="' + id + '"] [data-role=resume]').tap();
    if (p !== host) await pair(p);
  }
  assert.equal((await check()).revision, saved.revision);
  console.log('Paired scenarios, private views, guest moves, reconnect, auto roll and re-pair passed');
}

try {
  const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  browsers.push(chrome);
  const host = await phone(chrome);
  await shared(host, 3);
  const safari = process.argv.includes('--webkit') ? await webkit.launch() : chrome;
  if (safari !== chrome) browsers.push(safari);
  const guest = await phone(safari, 320, 640);
  await shared(guest, 6);
  await paired([host, guest, await phone(chrome)]);
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(errors);
  for (const [i, p] of phones.entries()) {
    console.log((await p.locator('body').innerText()).slice(0, 450));
    if (await p.locator('iframe').count()) console.log((await app(p).locator('body').innerText()).slice(0, 450));
    await p.screenshot({ path: resolve(files, 'error-' + i + '.png') });
  }
  throw e;
} finally {
  for (const b of browsers) await b.close();
  await server.close();
}
