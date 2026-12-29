/** Real two-browser lobby, private views, stored seat and fresh QR after a reload. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { site, shot } from './belt-foundry-play';
import { home, joinLobby, openBelt, phones, watch, seen, key } from './belt-foundry-party';
import { viewport } from './belt-foundry-viewport';
import { observe, tap } from './belt-foundry-input';
import { exchangeCodes, background } from './wifi-pair';

const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const errors: string[] = [];
const second = process.env.ENGINE || 'webkit';
const table = await phones(2, errors, ['chromium', second], { width: 874, height: 402 });
const [host, guest] = table.map(s => s.page);
const both = <T>(task: (p: Page, i: number) => Promise<T>) => Promise.all([host, guest].map(task));
const cdp = await both(async p => p.context().browser()!.browserType().name() === 'chromium' ? p.context().newCDPSession(p) : undefined);
const snapshot = (p: typeof host) => p.evaluate(() => window.beltTable.state!);
const photo = (p: typeof host, name: string) => shot(p, second + '-rejoin-' + name);
try {
  await both(async (p, i) => {
    // WebKit routes local blob reads through this handler too.
    await p.route('**/*', r => {
      const target = r.request().url();
      return target.startsWith(url) || target.startsWith('blob:' + url) ? r.continue() : r.abort();
    });
    await home(p, url, i ? 'Kai' : 'Dana');
  });
  await joinLobby(host, [guest]);
  await both(async (p, i) => {
    await openBelt(p);
    await viewport(p, cdp[i], 874, 402, i ? 0 : 59, i ? 59 : 0);
    await watch(p);
    await observe(p);
  });
  await tap(host, 'host');
  await tap(host, 'mode:colony');
  await tap(host, 'rivals:0');
  await tap(guest, 'guest');
  await tap(guest, 'ready');
  await tap(host, 'ready');
  await tap(host, 'start');
  await both(async p => {
    await tap(p, 'close', '.sheet');
    await tap(p, 'resources');
    await tap(p, 'floor:market');
    const timer = p.locator('.match-time');
    const label = await timer.innerText();
    assert.match(label, /left/);
    await p.waitForFunction(t => document.querySelector('.match-time')?.textContent !== t, label);
  });
  await viewport(host, cdp[0], 402, 874, 59);
  await tap(host, 'pause', '.turn');
  await guest.waitForFunction(() => window.beltTable.state?.pause?.reason === 'host');
  await viewport(guest, cdp[1], 360, 800, 0);
  assert.match(await guest.locator('.turn').innerText(), /Dana paused/);
  assert.equal(await guest.locator('.turn .match-status button').count(), 0);
  await photo(guest, 'held');
  await tap(host, 'resume', '.turn');
  await both(async (p, i) => {
    await viewport(p, cdp[i], i ? 568 : 874, i ? 320 : 402, i ? 0 : 59, 0);
    await p.waitForFunction(() => !window.beltTable.state?.pause);
    assert(await p.locator('[data-do="floor:market"].active').isVisible());
    await photo(p, 'resources-' + i);
    await tap(p, 'leaveMarket');
  });
  await viewport(guest, cdp[1], 874, 402, 0, 59);
  await guest.locator('.ship-tabs [data-do^="switchShip:"]').first().tap();
  await tap(guest, 'in');
  const camera = () => guest.evaluate(() => [window.watchBelt.ship!.name, window.watchBelt.cellSize]);
  const before = await camera();
  const seat = await snapshot(guest);
  assert.equal(seat.seat, 1);
  await background(guest, true);
  await host.waitForFunction(() => window.beltTable.state?.pause?.reason === 'away');
  await background(guest, false);
  await host.waitForFunction(() => !window.beltTable.state?.pause);
  console.log('Host pause, guest waiting, live market countdown and away/return passed');
  await guest.reload();
  await key(guest, 'rejoin').waitFor();
  await watch(guest);
  await observe(guest);
  const card = await key(guest, 'rejoin').innerText();
  for (const text of ['Rejoin Dana', 'Colony', 'Seat 2', 'Kai', 'Seat saved']) assert(card.includes(text), card);
  await viewport(guest, cdp[1], 568, 320, 0);
  await photo(guest, 'title');
  await viewport(guest, cdp[1], 402, 874, 59);
  assert.equal(await guest.locator('.lib-back').count(), 1);
  assert(await key(guest, 'rejoin').isVisible());
  await photo(guest, 'upright');
  await viewport(guest, cdp[1], 874, 402, 0, 59);
  await tap(guest, 'rejoin');
  for (const end = Date.now() + 40000; !(await snapshot(guest)); await guest.waitForTimeout(250)) {
    if (Date.now() > end) throw Error('Could not reopen seat');
    const code = '[data-mend=code]';
    if (!(await guest.locator(code).isVisible()) || !(await host.locator(code).isVisible())) continue;
    await both(p => p.locator(code).tap());
    const qr = !process.argv.includes('--paste');
    await exchangeCodes(host, guest, qr);
    console.log(qr ? 'QR images read on both phones' : 'Pasted both codes');
  }
  for (const p of [host, guest]) if (await key(p, 'resume').isVisible()) await tap(p, 'resume');
  await both(async p => {
    await p.waitForFunction(() => window.beltTable.state?.link === 'connected' && !window.beltTable.state?.pause);
    assert.equal((await snapshot(p)).match, seat.match);
    assert.deepEqual(await p.evaluate(() => window.beltTable.leaks), []);
  });
  const restored = await snapshot(guest);
  assert.equal(restored.seat, seat.seat);
  assert.equal(restored.name, seat.name);
  assert(restored.tick >= seat.tick);
  assert.deepEqual(await camera(), before);
  await photo(guest, 'restored');
  await tap(guest, 'menu');
  await tap(guest, 'exit');
  await key(guest, 'slots').waitFor();
  assert.equal(await guest.evaluate(() => localStorage.getItem('belt-foundry.interrupted')), null);
  await tap(guest, 'slots');
  await key(guest, 'slot:0').waitFor();
  assert.match(await key(guest, 'slot:0').innerText(), /Colony · Guest · Seat 2/);
  await photo(guest, 'slots');
  assert.deepEqual(errors, []);
  console.log('Reload, saved guest, same match, seat, ship and zoom, private data, explicit departure PASS', second);
} catch (e) {
  await both(async (p, i) => { console.log(i, await seen(p)); await photo(p, 'failure-' + i); });
  throw e;
} finally {
  await Promise.all(table.map(t => t.browser.close()));
  await server.close();
}
