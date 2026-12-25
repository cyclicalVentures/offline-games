/**
 * Two isolated browsers play one match over real WebRTC, with real storage.
 * Run with `npx tsx tests/belt-foundry/browser/two-phones.ts [--webkit] [--reverse]`.
 * With --webkit the guest runs Safari's engine, or the host does with --reverse.
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { background, exchangeCodes, trackChannels } from '../../../scripts/wifi-pair';
import type { Command, OwnShipView } from '../../../src/games/belt-foundry/shared';
import type { Belt } from './bench';

declare global {
  interface Window {
    belt: Belt;
    testChannels: RTCDataChannel[];
  }
}
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const { port } = server.httpServer!.address() as { port: number };
const bench = `http://127.0.0.1:${port}/tests/belt-foundry/browser/bench.html`;
const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const other = process.argv.includes('--webkit')
  ? await webkit.launch({ executablePath: process.env.WEBKIT || undefined })
  : chrome;
const problems: string[] = [];

async function phone(browser: typeof chrome) {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
  // tsx names functions with a helper that the page does not have.
  await context.addInitScript('globalThis.__name = (f) => f');
  const page = await context.newPage();
  await trackChannels(page);
  page.on('pageerror', (e) => problems.push(String(e)));
  await visit(page);
  return page;
}
async function visit(page: Page) {
  await page.goto(bench);
  await page.waitForFunction(() => !!window.belt);
}
const open = (page: Page, mode: 'host' | 'guest', match?: string) =>
  page.evaluate(
    ([mode, match]) => window.belt.open({ mode, match, name: mode === 'host' ? 'Kenneth' : 'Fenix' }),
    [mode, match] as const,
  );
async function pair(host: Page, guest: Page) {
  const both = [host, guest].map((p) => p.evaluate(() => window.belt.session!.pair()));
  await exchangeCodes(host, guest);
  await Promise.all(both);
}
const until = (page: Page, state: string, timeout = 40_000) =>
  page.waitForFunction((state) => window.belt.session?.link.state === state, state, { timeout, polling: 50 });
const playing = async (...pages: Page[]) => {
  for (const page of pages)
    await page.waitForFunction(() => window.belt.session!.view && !window.belt.session!.pause, null, {
      timeout: 60_000,
      polling: 50,
    });
};
const order: Command = {
  type: 'placeOrder',
  kind: 'market',
  side: 'buy',
  good: 'steel',
  qty: 2,
  limit: null,
  stop: null,
  maxSpend: null,
};
const account = (page: Page) =>
  page.evaluate(() => {
    const { me } = window.belt.session!.view!;
    return {
      fills: Object.keys(me.fills).length,
      steel: me.depot.stock.steel ?? 0,
      cash: me.cash,
      pending: window.belt.session!.pending.length,
    };
  });
const check = (name: string) => console.log('✓ ' + name);

try {
  const engines = process.argv.includes('--reverse') ? [other, chrome] : [chrome, other];
  const [host, guest] = await Promise.all(engines.map(phone));
  await open(host, 'host');
  await open(guest, 'guest');
  await pair(host, guest);
  await Promise.all([until(host, 'connected'), until(guest, 'connected')]);
  await host.evaluate(() => window.belt.session!.configure({ seed: 7, rivals: 3 }));
  for (const page of [host, guest]) await page.evaluate(() => window.belt.session!.setReady(true));
  await host.waitForFunction(() => window.belt.session!.lobby.canStart);
  assert.equal(await guest.evaluate(() => window.belt.session!.lobby.options.seed), null);
  await host.evaluate(() => window.belt.session!.start());
  await playing(host, guest);
  const match = await host.evaluate(() => window.belt.session!.match);
  check('pairs, readies up and starts over real WebRTC');

  await guest.waitForFunction(() => window.belt.session!.link.fastPoses, null, { timeout: 5000 });
  const start = await guest.evaluate(() => {
    const [key, ship] = Object.entries(window.belt.session!.view!.ships).find(([, s]) => s.own)!;
    const angle = (ship.heading * 2 * Math.PI) / 65536;
    window.belt.views = 0;
    void window.belt.session!.send({
      type: 'move',
      ship: +key,
      x: ship.x + Math.round(20_000 * Math.cos(angle)),
      y: ship.y + Math.round(20_000 * Math.sin(angle)),
      heading: null,
      queue: false,
    });
    return { id: +key, x: ship.x, y: ship.y, tick: window.belt.session!.view!.tick };
  });
  // The new hull accelerates from rest. Sample four seconds of game time,
  // independently of the operating system's timer granularity.
  await guest.waitForFunction((tick) => window.belt.session!.view!.tick >= tick + 40, start.tick, {
    timeout: 8000,
  });
  const moved = await guest.evaluate((id) => {
    const { session, views } = window.belt;
    return {
      drawn: session!.poses.at(id, performance.now())!,
      tick: session!.view!.tick,
      views,
      ship: session!.view!.ships[id],
    };
  }, start.id);
  const seen = await host.evaluate(() => window.belt.session!.view!.tick);
  const traveled = Math.hypot(moved.drawn.x - start.x, moved.drawn.y - start.y);
  console.log('Guest travel at 40 ticks', traveled, moved.views, 'views');
  assert.ok(traveled > 4000, 'The guest ship must be seen moving');
  assert.ok(
    moved.tick - start.tick > 30 && Math.abs(seen - moved.tick) < 12,
    `Both clocks must agree: ${seen} and ${moved.tick}`,
  );
  assert.ok(moved.views >= 14 && moved.views <= 30, `About five views a second, got ${moved.views} in four`);
  assert.equal((moved.ship as OwnShipView).own, true);
  check('moves the guest ship on both phones, with positions on the fast lane');

  const times = await guest.evaluate(async (ship) => {
    const { session, answers } = window.belt;
    for (let i = 0; i < 20; i++) {
      const at = performance.now();
      const receipt = await session!.send({
        type: 'setCollect',
        ship,
        on: i % 2 === 1,
      });
      if (!receipt.ok) throw Error(receipt.code);
      answers.push(performance.now() - at);
    }
    return answers.sort((a, b) => a - b).map((n) => Math.round(n));
  }, start.id);
  check(`answers a guest's order in ${times[10]} ms, ${times[18]} ms at worst but one`);

  // The guest's page goes to the background and comes back.
  await background(guest, true);
  await host.waitForFunction(() => window.belt.session!.pause?.reason === 'away', null, {
    timeout: 5000,
    polling: 20,
  });
  const frozen = await host.evaluate(() => window.belt.session!.view!.tick);
  await host.waitForTimeout(1500);
  assert.ok(
    (await host.evaluate(() => window.belt.session!.view!.tick)) - frozen <= 2,
    'Time must stand still',
  );
  await background(guest, false);
  await playing(host, guest);
  check('stands still while a page is hidden, then goes on by itself');

  // The main connection dies in the middle of a trade. The backup takes over.
  const before = await account(guest);
  await guest.evaluate((order) => {
    const open = window.testChannels.filter((c) => c.readyState === 'open' && c.label === 'decklink');
    void window.belt.session!.send(order);
    // Close it after the order had time to be noted, before the answer can be back.
    setTimeout(() => open[0].close(), 3);
  }, order);
  await guest.waitForFunction(
    () => !window.belt.session!.pending.length && window.belt.session!.link.state === 'connected',
    null,
    { timeout: 40_000 },
  );
  await playing(host, guest);
  const after = await account(guest);
  assert.equal(after.fills - before.fills >= 1, true);
  assert.equal(after.steel, before.steel + 2, 'Exactly one purchase');
  check('buys once when the connection breaks in the middle of the trade');

  // The guest reloads with an order that has no answer yet.
  await guest.evaluate((order) => {
    // Nothing the host says gets through any more.
    window.testChannels.forEach((c) => (c.onmessage = null));
    for (const c of window.testChannels)
      c.addEventListener('message', (e) => e.stopImmediatePropagation(), true);
    void window.belt.session!.send(order).catch(() => {});
  }, order);
  await host.waitForTimeout(600);
  await visit(guest);
  await until(host, 'lost');
  const [slot] = await guest.evaluate(() => window.belt.listSaves());
  assert.deepEqual([slot.match, slot.mode, slot.names[1]], [match, 'guest', 'Fenix']);
  await open(guest, 'guest', match);
  await pair(host, guest);
  await playing(host, guest);
  const reloaded = await account(guest);
  assert.deepEqual([reloaded.steel, reloaded.pending], [after.steel + 2, 0]);
  check('finds its seat again after a reload and settles the open order once');

  // The host page dies just before, or just after, the order is stored.
  let steel = reloaded.steel;
  for (const when of ['before', 'after'] as const) {
    await host.evaluate((when) => {
      const die = (): never => {
        // From here on this page is as good as dead.
        RTCDataChannel.prototype.send = () => {};
        location.reload();
        throw Error('The page is gone');
      };
      const { put } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.put = function (value, key) {
        const order = this.name === 'journal' && !!(value as { action: unknown }).action;
        if (order && when === 'before') {
          this.transaction.abort();
          die();
        }
        // The answer comes after the commit. That is the moment to go.
        if (order) this.transaction.addEventListener('complete', die, { capture: true });
        return put.call(this, value, key);
      };
    }, when);
    const reload = host.waitForEvent('load', { timeout: 15_000 });
    await guest.evaluate((order) => {
      const { session } = window.belt;
      void session!.send(order).then((receipt) => Object.assign(window, { receipt }));
    }, order);
    await reload;
    await host.waitForFunction(() => !!window.belt);
    assert.equal((await account(guest)).pending, 1);
    assert.equal((await account(guest)).steel, steel, 'Nobody may see a trade before it is safe');
    await open(host, 'host', match);
    await guest.waitForFunction(
      () => ['lost', 'reconnecting'].includes(window.belt.session!.link.state),
      null,
      { timeout: 40_000 },
    );
    await pair(host, guest);
    await Promise.all([until(host, 'connected'), until(guest, 'connected')]);
    for (const page of [host, guest]) await page.evaluate(() => window.belt.session!.resume());
    await playing(host, guest);
    await guest.waitForFunction(() => 'receipt' in window);
    const receipt = await guest.evaluate(
      () => (window as unknown as { receipt: { ok: boolean; made: { filled: number } } }).receipt,
    );
    assert.deepEqual([receipt.ok, receipt.made.filled], [true, 2]);
    steel += 2;
    assert.equal((await account(guest)).steel, steel);
    await guest.evaluate(() => delete (window as unknown as { receipt?: unknown }).receipt);
    check(`buys once when the host dies right ${when} storing the order`);
  }

  await guest.evaluate(() => window.belt.session!.close());
  await until(host, 'lost');
  await host.evaluate(() => window.belt.session!.close());
  const saves = await host.evaluate(() => window.belt.listSaves());
  assert.equal(saves.length, 1);
  assert.equal(saves[0].mode, 'host');
  assert.deepEqual(
    problems.filter((p) => !p.includes('The page is gone')),
    [],
  );
  check('saves and leaves cleanly, without a single page error');
} finally {
  await Promise.all([chrome.close(), other === chrome ? null : other.close()]);
  await server.close();
}
