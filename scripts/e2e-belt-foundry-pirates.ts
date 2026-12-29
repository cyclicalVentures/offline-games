/** node --import tsx scripts/e2e-belt-foundry-pirates.ts
 * Real launcher, local WebRTC, game controls, saved host and returning guest.
 * No game patches. The observer reads the chosen rules from the host. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { comeBack, home, joinLobby, key, openBelt, phones, seen, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { tap } from './belt-foundry-input';
import { viewport } from './belt-foundry-viewport';

const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const errors: string[] = [];
const table = await phones(2, errors, ['chromium', 'webkit'], { width: 568, height: 320 });
const [host, guest] = table.map(s => s.page);
const both = (f: (p: Page, i: number) => Promise<void>) => Promise.all([host, guest].map(f));
const details = (p: Page) => p.locator('.setup [aria-label="Pirate difficulty"]');
const active = (p: Page) => details(p).locator('button[aria-pressed=true]').innerText();
const ready = (p: Page) => p.waitForFunction(() => !!window.beltTable.state && !window.beltTable.state.pause);
const read = () => host.evaluate(() => {
  const s = JSON.parse(window.beltTable.real().state);
  return [s.match, s.mode, s.pirates, s.corps[2]?.difficulty, s.corps[3]?.raider];
});
try {
  await both(async (p, i) => {
    await home(p, url, table[i].name);
    await openBelt(p, 'solo');
    if (i) await viewport(p, undefined, 874, 402, 59);
    assert.equal(await active(p), 'Standard');
    await tap(p, 'rivals:0');
    assert.equal(await p.locator('.rival-levels').count(), 0);
    await tap(p, 'pirates:easy');
    assert.equal(await active(p), 'Easy');
    await tap(p, 'mode:colony');
    assert.equal(await active(p), 'Standard');
    await tap(p, 'pirates:hard');
    assert.equal(await active(p), 'Hard');
    await details(p).scrollIntoViewIfNeeded();
    const layout = await details(p).evaluate(el => ({
      overflow: el.scrollWidth - el.clientWidth,
      ok: [...el.querySelectorAll('button')].every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44 && b.clientWidth >= b.scrollWidth),
    }));
    assert.deepEqual(layout, { overflow: 0, ok: true });
    await shot(p, 'pirates-solo-' + i);
    await tap(p, 'back');
    await p.locator('.lib-back').tap();
    await p.locator('.lib-lobby').waitFor();
    await p.reload();
    await p.locator('.lib-lobby').waitFor();
  });
  await joinLobby(host, [guest]);
  await openBelt(host, 'host');
  await openBelt(guest, 'guest');
  await both(async p => { await watch(p); await key(p, 'ready').waitFor(); });
  assert.equal(await active(host), 'Easy');
  await tap(host, 'mode:colony');
  assert.equal(await active(host), 'Hard');
  await tap(host, 'rivals:1');
  await host.locator('.rival-levels summary').tap();
  await tap(host, 'difficulty:0:relaxed');
  await host.locator('.rival-levels summary').tap();
  assert.equal(await active(host), 'Hard');
  await guest.getByText('Pirates · Hard', { exact: true }).waitFor();
  await tap(host, 'pirates:standard');
  await guest.getByText('Pirates · Standard', { exact: true }).waitFor();
  await tap(host, 'pirates:hard');
  const label = guest.getByText('Pirates · Hard', { exact: true });
  await label.waitFor();
  assert.equal(await guest.locator('[data-do^="pirates:"]').count(), 0);
  await label.scrollIntoViewIfNeeded();
  await shot(guest, 'pirates-guest');
  await tap(guest, 'ready');
  await tap(host, 'ready');
  await tap(host, 'start');
  await both(async p => {
    await ready(p);
    assert.equal(await p.evaluate(() => window.beltTable.view.pirateSeat), 3);
    if (await key(p, 'close').isVisible()) await tap(p, 'close');
  });
  const saved = await read();
  assert.deepEqual(saved.slice(1), ['colony', 'hard', 'relaxed', true]);
  await tap(host, 'pause');
  await both(async p => { await p.waitForFunction(() => !!window.beltTable.state?.pause); });
  await both(async p => { await p.goto('about:blank'); });
  await host.goto(url);
  await host.locator('.lib-lobby').waitFor();
  await openBelt(host);
  await watch(host);
  await tap(host, 'slots');
  await host.locator('.save .row').first().tap();
  await host.waitForFunction(match => window.beltTable.state?.match === match, saved[0]);
  await comeBack(host, guest, url);
  await both(async (p, i) => {
    await ready(p);
    const state = await p.evaluate(() => window.beltTable.state!);
    assert.equal(state.seat, i);
    assert.equal(state.match, saved[0]);
    assert.deepEqual(await p.evaluate(() => window.beltTable.leaks), []);
  });
  assert.deepEqual(await read(), saved);
  assert.deepEqual(errors, []);
  console.log('PASS both Solo modes, zero rivals, 568×320 Chromium and 874×402 WebKit, independent preferences, pair, host edits, read-only guest, save and rejoin');
} catch (e) {
  await both(async (p, i) => { console.log(await seen(p)); await shot(p, 'pirate-failure-' + i); });
  console.log(errors);
  throw e;
} finally {
  await Promise.all(table.map(t => t.browser.close()));
  await server.close();
}
