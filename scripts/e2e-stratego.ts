/** Exercise the real launcher and authenticated RTC game streams. No signing or release build. */
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { exchangeCodes, interruptPhone, trackChannels } from './wifi-pair';
import { prefix, type Guest, type Host } from '../src/games/stratego/table';

const output = await mkdtemp(join(tmpdir(), 'signal-ridge-'));
console.log('Screens in ' + output);
const vite = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false, open: false }, logLevel: 'error',
});
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const pages: Page[] = [], errors: string[] = [];
const all = (fn: (p: Page, index: number) => Promise<unknown>) => Promise.all(pages.map(fn));
const saved = async <T>(p: Page) => p.evaluate((k) => {
  const id = Object.keys(localStorage).find((s) => s.startsWith(k));
  return id && JSON.parse(localStorage.getItem(id)!).save;
}, prefix) as Promise<T>;
const tile = (p: Page, cell: number) => p.locator('[data-cell="' + cell + '"]');
const synced = (p: Page) => p.locator('[data-sync]').filter({ hasText: /Saved|Both armies hidden/ }).waitFor();
const back = (p: Page) => p.locator('.lib-back').first().click();
const open = (p: Page) => p.getByTestId('open-stratego').click();
async function pair(host: Page, guest: Page, qr: boolean) {
  for (const p of [host, guest]) {
    const lobby = p.locator('.lib-lobby');
    if (!await lobby.evaluate((e) => (e as HTMLDetailsElement).open)) await lobby.locator('summary').click();
    await p.locator(p === host ? '[data-lobby=host]' : '[data-lobby=join]').click();
  }
  await exchangeCodes(host, guest, qr);
  await guest.locator('.lib-lobby[data-connected]').waitFor();
}
async function targets(p: Page) {
  await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const problem = await p.evaluate(() => {
    const root = document.querySelector('.sr-play')!;
    const small = [...root.querySelectorAll('button,a')].filter((b) => {
      const r = b.getBoundingClientRect();
      return !!r.width && (r.height < 43.99 || r.width < 43.99);
    });
    return [small.length, document.documentElement.scrollWidth > innerWidth,
      document.documentElement.scrollHeight > innerHeight + 1];
  });
  assert.deepEqual(problem, [0, false, false]);
}
try {
  await vite.listen();
  const url = vite.resolvedUrls!.local[0];
  for (const name of ['Pine', 'Lake', 'Peak']) {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      reducedMotion: name === 'Lake' ? 'reduce' : 'no-preference' });
    pages.push(p);
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 190)); });
    await p.route('**/*', (r) => r.request().url().startsWith(url) ? r.continue() : r.abort());
    await trackChannels(p);
    await p.addInitScript((name) => {
      localStorage.setItem('player.displayName', name);
      // Inspect the actual game frames at the guest, before the UI can filter them.
      const audit = { views: 0, leaked: false };
      Object.defineProperty(window, 'ridgeAudit', { value: audit });
      // Test clients can send a malformed order on their own game stream.
      const send = RTCDataChannel.prototype.send;
      RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: Uint8Array<ArrayBuffer>) {
        if (data instanceof Uint8Array && data[0] === 1) {
          const text = new TextDecoder().decode(data.subarray(37));
          if (text.startsWith('{"type":"sync"'))
            Object.defineProperty(window, 'ridgeSync', { configurable: true, value: { channel: this, data } });
        }
        return send.call(this, data);
      } as typeof send;
      const original = RTCDataChannel.prototype.addEventListener;
      RTCDataChannel.prototype.addEventListener = function (this: RTCDataChannel, ...args: Parameters<typeof original>) {
        if (args[0] === 'message' && !Object.hasOwn(this, 'checking')) {
          Object.defineProperty(this, 'checking', { value: true });
          original.call(this, 'message', ((e: MessageEvent) => {
            if (!(e.data instanceof ArrayBuffer) || new Uint8Array(e.data)[0] !== 1) return;
            const raw = new TextDecoder().decode(new Uint8Array(e.data, 37));
            if (!raw.startsWith('{')) return;
            const m = JSON.parse(raw);
            if (m.type !== 'view') return;
            const v = m.view;
            audit.views++;
            if (/origins|positions|fleeing|edits|recent|seed|"state"|"ranks"/.test(raw) ||
              v.board.some((rank: number) => rank > 0 && rank !== 13 || name === 'Peak' && rank && Math.abs(rank) !== 13) ||
              v.last && !v.last.battle && Object.keys(v.last).sort().join() !== 'from,side,to')
              audit.leaked = true;
          }) as EventListener);
        }
        return original.apply(this, args);
      };
    }, name);
    await p.goto(url);
    await p.getByTestId('open-stratego').waitFor();
  }
  const [red, blue, watch] = pages;
  async function checkPrivacy(minimum: number) {
    for (const p of [blue, watch]) {
      const audit = await p.evaluate(() => (window as unknown as { ridgeAudit: { views: number; leaked: boolean } }).ridgeAudit);
      assert(audit.views >= minimum && !audit.leaked);
      assert(!/origins|positions|fleeing|edits|recent|seed|"state"|"ranks"/.test(
        await p.evaluate(() => localStorage.getItem('offline-games.wifi.events') || '')));
    }
    assert(!await saved(watch));
  }
  await red.screenshot({ path: join(output, 'launcher.png'), fullPage: true });
  await pair(red, blue, true);
  await pair(red, watch, false);
  await open(red);
  await red.locator('[data-seat-choice]').filter({ hasText: 'Lake' }).click();
  assert(await blue.getByTestId('open-stratego').isVisible(), 'browsing must not start a match');
  await red.screenshot({ path: join(output, 'choose.png') });
  await red.locator('[data-start]').click();
  await all(async (p, i) => {
    await p.locator(`[data-seat="${['0', '1', 'watch'][i]}"][data-phase="setup"]`).waitFor();
    await synced(p);
    assert.equal(await p.locator('[data-tile=own]').count(), i === 2 ? 0 : 40);
    assert.equal(await p.locator('[data-tile=hidden]').count(), i === 2 ? 80 : 40);
    assert.equal(await p.locator('[data-tile=lake]').count(), 8);
    await targets(p);
  });
  console.log('QR and paste paired. Start opened both guests. Seats and cover counts match.');
  for (const p of [watch, blue]) {
    const views = await p.evaluate((forgeSeat) => {
      const { ridgeSync: { channel, data }, ridgeAudit } = window as unknown as {
        ridgeSync: { channel: RTCDataChannel; data: Uint8Array<ArrayBuffer> };
        ridgeAudit: { views: number };
      };
      const { match } = JSON.parse(new TextDecoder().decode(data.subarray(37)));
      const body = new TextEncoder().encode(JSON.stringify({
        type: 'order', match, revision: 0, order: { kind: 'ready' }, ...(forgeSeat ? { seat: 0 } : {}),
      }));
      const packet = new Uint8Array(37 + body.length);
      packet.set(data.subarray(0, 37));
      packet.set(body, 37);
      channel.send(packet);
      channel.send(data); // ordered barrier, requests a fresh snapshot
      return ridgeAudit.views;
    }, p === blue);
    await p.waitForFunction((before) =>
      (window as unknown as { ridgeAudit: { views: number } }).ridgeAudit.views > before, views);
    assert.deepEqual((await saved<Host>(red)).state.ready, [false, false]);
  }
  await watch.setViewportSize({ width: 320, height: 568 });
  await targets(watch);
  await watch.setViewportSize({ width: 568, height: 320 });
  await targets(watch);
  await watch.setViewportSize({ width: 768, height: 1024 });
  await targets(watch);
  await blue.setViewportSize({ width: 844, height: 390 });
  await targets(blue);
  await blue.screenshot({ path: join(output, 'landscape.png') });
  await red.screenshot({ path: join(output, 'portrait.png') });
  await red.locator('[data-overview]').tap();
  await red.locator('[data-focus-map]').waitFor();
  await red.screenshot({ path: join(output, 'overview.png') });
  await red.locator('[data-focus-map]').tap();
  await blue.locator('[data-guide]').tap();
  await blue.getByText(/Copyright \(c\) 2015 Ben/).waitFor({ state: 'attached' });
  await blue.screenshot({ path: join(output, 'guide.png') });
  await blue.locator('.sr-guide button').click();
  await blue.locator('[data-shuffle]').tap();
  await synced(blue);
  const before = (await saved<Host>(red)).state;
  const a = 64, b = before.board.findIndex((rank, i) => i >= 61 && i <= 68 && rank !== before.board[a]);
  assert(b >= 0);
  await tile(red, a).dragTo(tile(red, b));
  assert.equal((await saved<Host>(red)).state.board[a], before.board[b]);
  // Set up special battles using only legal taps, whatever the private shuffle was.
  async function place(p: Page, goals: number[][]) {
    const done = new Set<number>();
    for (const [cell, rank] of goals) {
      const board = (await saved<Host>(red)).state.board;
      if (board[cell] !== rank) {
        const from = board.findIndex((r, i) => r === rank && !done.has(i));
        assert(from >= 0);
        await tile(p, from).tap();
        await tile(p, cell).tap();
        await synced(p);
        assert.equal((await saved<Host>(red)).state.board[cell], rank);
      }
      done.add(cell);
    }
  }
  await place(red, [[60, 2], [61, 11], [64, 1], [68, 2], [69, 3]]);
  await place(blue, [[30, -1], [31, -2], [34, -10], [35, -5], [38, -2], [39, -12]]);
  await blue.locator('[data-ready]').tap();
  await red.getByText('Lake is ready').waitFor();
  const setup = (await saved<Host>(red)).state;
  assert.deepEqual(setup.ready, [false, true]);
  async function resume() {
    const original = await saved<Host>(red);
    await all(back);
    await all((p) => p.locator('.lib-lobby[data-connected]').waitFor());
    await open(blue);
    await blue.locator('[data-resume]').first().click();
    await open(red);
    await red.locator('[data-resume]').first().click();
    await all(synced);
    assert.deepEqual((await saved<Host>(red)).state, original.state);
    assert.equal((await saved<Guest>(blue)).view?.ply, original.state.ply);
  }
  await resume();
  await red.locator('[data-ready]').tap();
  await all((p) => p.locator('[data-phase=play]').waitFor());
  console.log('Drag, tap, shuffle, one-sided Ready and both saved seats restored.');
  const orders = [[60, 30], [38, 68], [64, 54], [34, 44], [54, 44], [35, 45],
    [69, 59], [45, 55], [59, 49], [55, 45], [49, 39], [31, 61]];
  const fights = new Map([[1, 'Red holds'], [2, 'Both fall'], [5, 'Red holds'], [11, 'Red holds'], [12, 'Blue takes']]);
  for (const [i, [from, to]] of orders.entries()) {
    const p = pages[i % 2];
    await tile(p, from).tap();
    await tile(p, to).and(p.locator('[data-legal]')).tap();
    await all((phone) => phone.locator(`[data-ply="${i + 1}"]`).waitFor());
    const title = fights.get(i + 1);
    if (title) {
      await all((phone) => phone.locator('.sr-battle h2').filter({ hasText: title }).waitFor());
      if (i === 4) {
        await red.waitForTimeout(1050);
        await red.screenshot({ path: join(output, 'battle.png') });
      }
      await all((phone) => phone.locator('.sr-battle button').tap());
    }
    if (i === 2) {
      await interruptPhone(blue, 800);
      await all(synced);
      await resume();
      console.log('Guest standby promotion and live save/resume preserved move three.');
    }
    if (i === 4) {
      await checkPrivacy(6);
      const original = await saved<Host>(red);
      await all(back);
      await all((phone) => phone.locator('.lib-lobby').waitFor());
      await all((phone) => phone.goto(url));
      await pair(red, blue, false);
      await pair(red, watch, false);
      await open(red);
      await red.locator('[data-resume]').first().click();
      await all(synced);
      assert.deepEqual((await saved<Host>(red)).state, original.state);
      assert.equal((await saved<Guest>(blue)).view?.ply, 5);
      console.log('Cold reload, fresh codes and host resume restored both seats and spectator.');
    }
    if (i === 6) {
      await interruptPhone(red, 800);
      await all(synced);
    }
  }
  await all((p) => p.getByText('Blue wins').waitFor());
  assert.deepEqual((await saved<Host>(red)).state.result, { winner: 1, reason: 'flag' });
  await checkPrivacy(8);
  await all(back);
  await red.getByTestId('open-four').click();
  await red.locator('[data-role=local]').click();
  await red.locator('[data-col="0"]').click();
  await red.locator('.four-cell[data-seat="1"]').first().waitFor();
  assert.deepEqual(errors, []);
  console.log('12 moves, five battles, flag result, actual private frames and Four Fathoms passed.');
} catch (error) {
  console.error(errors);
  await all(async (p, i) => {
    console.error(i, p.url(), (await p.locator('body').innerText()).slice(0, 320));
    await p.screenshot({ path: join(output, 'failure-' + i + '.png') });
  });
  throw error;
} finally {
  await browser.close();
  await vite.close();
}
