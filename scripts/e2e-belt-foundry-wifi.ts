/** Two real browsers, the library tile, actual WebRTC pairing and device-local saves.
 * Run with node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts */
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer, preview as serveBuild } from 'vite';
import { viewport, widths } from './belt-foundry-viewport';
import { enterAmount, choose, observe, reveal } from './belt-foundry-input';
import { encounter } from './belt-foundry-encounter';
import { exchangeCodes } from './wifi-pair';
import { clock } from '../src/games/belt-foundry/ui/icons';
import { TICK_RATE, quote } from '../src/games/belt-foundry/shared';

const shots = process.env.BELT_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const preview = process.argv.includes('--production');
const sharedLobby = process.argv.includes('--lobby');
const race = process.argv.includes('--race');
const delayed = process.argv.includes('--delayed-storage');
if (delayed) assert(!preview && !race, 'Storage contention is for the direct receipt regression only');
if (race) assert(sharedLobby && !preview, 'Use --race --lobby against Vite for accelerated play');
if (sharedLobby) assert(preview || race, '--lobby requires --production or --race');
const mobile = process.argv.includes('--mobile');
const before = process.argv.includes('--before');
const loopback = { host: '127.0.0.1', port: 0 };
const server = preview
  ? await serveBuild({
      build: { outDir: process.env.BELT_DIST ?? 'dist' },
      preview: loopback,
      logLevel: 'error',
    })
  : await (
      await createServer({ server: { ...loopback, hmr: false, watch: null }, logLevel: 'error' })
    ).listen();
const origin = server.resolvedUrls!.local[0];
let offline = false;
const browsers = await Promise.all(
  [0, 1].map((i) =>
    i && process.argv.includes('--webkit')
      ? webkit.launch()
      : chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] }),
  ),
);
const devices = await Promise.all(
  browsers.map((b, i) =>
    b.newContext({
      viewport: process.env.BELT_FILM
        ? { width: 956, height: 440 }
        : i
          ? { width: 568, height: 320 }
          : { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: preview ? 'allow' : 'block',
    }),
  ),
);
const failures: string[] = [];
const button = (p: Page, key: string) => p.locator('[data-do="' + key + '"]:not([inert] *):visible').first();
const tap = (p: Page, key: string) => button(p, key).tap();
const now = (p: Page) => p.evaluate(() => window.bfProbe.current());
const journal = (p: Page) => p.evaluate(() => window.bfProbe.journal());
async function capture(p: Page, name: string) {
  const bad = await p.evaluate(() => {
    const issues: string[] = [];
    if (
      document.documentElement.scrollWidth > innerWidth ||
      document.documentElement.scrollHeight > innerHeight
    )
      issues.push('overflow');
    for (const elem of document.querySelectorAll<HTMLElement>('.bf button,.bf a,.bf input,.bf [role=option]')) {
      const r = elem.getBoundingClientRect();
      if (!r.width || !r.height || elem.closest('[inert]')) continue;
      if (
        r.width < 43.9 ||
        r.height < 43.9 ||
        ((r.left < -1 || r.right > innerWidth + 1) && !elem.closest('.palette,.tabs,.target-chart'))
      )
        issues.push(elem.dataset.do ?? elem.tagName);
    }
    return issues;
  });
  if (bad.length) failures.push(name + ' ' + bad.join(', '));
  if (shots) await p.screenshot({ path: shots + '/' + name + '.png' });
}
async function open(i: number) {
  const p = await devices[i].newPage();
  p.setDefaultTimeout(11000);
  p.on('pageerror', (e) => {
    console.error(e);
    failures.push(e.message);
  });
  await p.addInitScript('globalThis.__name = (f) => f');
  await p.goto(origin);
  if (preview && !offline) {
    await p.locator('app-update[data-offline-ready=true]').waitFor({ state: 'attached', timeout: 18000 });
  }
  if (sharedLobby) return p;
  await p.getByTestId('open-belt-foundry').click();
  await p.locator('.bf .home').waitFor();
  if (!preview)
    await p.evaluate(async (url) => {
      await import(url);
    }, '/tests/belt-foundry-ui-peer.ts');
  return p;
}
let host: Page, guest: Page;
async function inspectPair(state: string, control: string) {
  if (!mobile) return;
  for (const p of [host, guest]) {
    const initial = p.viewportSize()!;
    const engine = p.context().browser()!.browserType().name();
    const cdp = engine === 'chromium' ? await p.context().newCDPSession(p) : undefined;
    const key = state === 'setup' && p === host ? 'pair' : control;
    await button(p, key).waitFor();
    for (const [w, h, edge, opposite] of widths) {
      await viewport(p, cdp, w, h, edge, opposite);
      const name = engine + '-' + w + '-' + state;
      await capture(p, name);
      const action = button(p, key);
      const visible = await action.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [r.top + 1, r.bottom - 1].every((y) =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)),
        );
      });
      if (!visible) failures.push(name + ' ' + key + ' needs scroll');
    }
    await viewport(p, cdp, initial.width, initial.height, 0);
    await cdp?.detach();
  }
}
const navigation: number[] = [];
async function fromLibrary(resume = false) {
  const pages = [host, guest];
  if (!resume) {
    for (const [i, p] of pages.entries()) {
      navigation[i] = await p.evaluate(() => performance.timeOrigin);
      const panel = p.locator('.lib-lobby');
      if (!(await panel.evaluate((el) => (el as HTMLDetailsElement).open)))
        await panel.locator('summary').click();
      await p.locator('[data-lobby=' + (i ? 'join' : 'host') + ']').click();
    }
    await exchangeCodes(host, guest, true);
  } else {
    await Promise.all(pages.map((p) => p.locator('.bf .lib-back').tap()));
  }
  for (const [i, p] of pages.entries()) {
    await p.locator('.lib-lobby[data-connected]').waitFor();
    assert.equal(await p.evaluate(() => performance.timeOrigin), navigation[i]);
    await p.getByTestId('open-belt-foundry').tap();
    await p.locator('.bf .home').waitFor();
  }
  console.log(
    resume
      ? 'Both returned to Games with the original connection and re-entered.'
      : 'Both launched from a paired library.',
  );
}
/** Phones in the lobby find each other alone. Others show one code each. */
async function pair() {
  if (sharedLobby) return;
  for (const p of [host, guest])
    // A phone that is missed in a saved match asks for it on a card of its own.
    await p.locator('[data-mend=code]:visible, .setup [data-do=pair]:visible').last().tap();
  await exchangeCodes(host, guest);
}
/** The menu stays in reach while everybody waits. */
async function fromMenu(p: Page, action: 'save' | 'exit') {
  await tap(p, 'menu');
  await tap(p, action);
  if (action === 'exit') await button(p, 'slots').waitFor();
}
async function setup() {
  await Promise.all([tap(host, 'host'), tap(guest, 'guest')]);
  await tap(host, race ? 'rivals:2' : 'rivals:0');
  await host.locator('[name=seed]').fill('7');
  if (!sharedLobby) await inspectPair('setup', 'pair');
  await pair();
}
async function start() {
  await capture(host, 'wifi-title');
  await setup();
  await button(host, 'start').waitFor();
  assert(await button(host, 'start').isDisabled());
  await Promise.all([tap(host, 'ready'), tap(guest, 'ready')]);
  await button(host, 'start').and(host.locator(':enabled')).waitFor();
  await capture(host, 'wifi-lobby');
  await inspectPair('ready', 'ready');
  await tap(host, 'start');
  for (const p of [host, guest]) {
    await p.locator('canvas[data-surface=map]').waitFor();
    if (await button(p, 'skip').count()) await tap(p, 'skip');
    if (!preview && !race) await p.waitForFunction(() => !!window.bfProbe.views.length);
  }
}
async function ticket(qty: number, good = 'iron', budget = 60) {
  await tap(guest, 'resources');
  await tap(guest, 'floor:market');
  await tap(guest, 'good:' + good);
  await button(guest, 'side:buy').filter({ hasText: /[0-9]/ }).waitFor();
  await tap(guest, 'side:buy');
  await enterAmount(guest, 'qty', String(qty));
  await enterAmount(guest, 'budget', String(budget));
  await button(guest, 'submit').waitFor();
  if (qty === 7) await capture(guest, 'wifi-review');
}
async function buy(qty: number) {
  await ticket(qty);
  const count = await guest.evaluate(() => window.bfProbe.commands.length);
  if (qty === 7) assert.equal(count, 0);
  if (delayed) {
    // Real IndexedDB contention. Queue only reads in a short exclusive
    // transaction, leaving the game's own write and its receipt untouched.
    await host.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('offline-games.belt-foundry');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction('journal', 'readwrite');
      const store = tx.objectStore('journal');
      const until = performance.now() + 1200;
      const keepOpen = () => {
        if (performance.now() < until) store.get(0).onsuccess = keepOpen;
      };
      tx.oncomplete = tx.onabort = () => db.close();
      keepOpen();
    });
  }
  await tap(guest, 'submit');
  await guest.waitForFunction(
    (n) => {
      const { commands, receipts } = window.bfProbe;
      const command = commands[n];
      return (
        command && receipts.some(({ receipt }) => receipt.id === command.id && receipt.seq === command.seq)
      );
    },
    count,
    { timeout: 10000 },
  );
  const { envelope, answers } = await guest.evaluate((n) => {
    const { commands, receipts } = window.bfProbe;
    const envelope = commands[n];
    return { envelope, answers: receipts.filter(({ receipt }) => receipt.id === envelope.id) };
  }, count);
  assert.equal(answers.length, 1);
  return { envelope, ...answers[0] };
}
async function trade() {
  await start();
  await guest.waitForFunction(() => window.bfProbe.current().asks.length >= 2);
  const before = await now(guest);
  const other = await now(host);
  assert.equal(before.match, other.match);
  assert.deepEqual([other.seat, other.seed, before.seat, before.seed], [0, 7, 1, null]);
  assert.deepEqual(
    [
      before.escrow,
      before.depot,
      before.cargo,
      before.hands,
      before.inRange,
      before.availablePort,
      before.volume,
    ],
    [0, 0, 0, 0, false, true, 0],
  );
  assert(before.room >= 7 && before.cash >= 6000);
  assert.deepEqual(other.asks, before.asks);
  const expected = quote(before.book, 'buy', 0, 7, { maxSpend: 6000 });
  assert.equal(expected.filled, 7);
  const purchase = await buy(7);
  const { envelope, receipt, rev } = purchase;
  assert.deepEqual(
    [envelope.seat, envelope.match, envelope.seq, envelope.command],
    [
      1,
      before.match,
      1,
      {
        type: 'placeOrder',
        side: 'buy',
        kind: 'market',
        good: 'iron',
        station: 0, qty: 7,
        limit: null,
        stop: null,
        maxSpend: 6000,
      },
    ],
  );
  assert.deepEqual(receipt, {
    id: envelope.id,
    seq: 1,
    tick: receipt.tick,
    ok: true,
    made: { type: 'order', order: null, filled: 7, cash: expected.cash, open: 0, cut: 0, why: null },
  });
  await Promise.all([
    guest.waitForFunction(
      ([tick, there]) => {
        const v = window.bfProbe.current();
        return v.depot === there && v.trade?.tick === tick && v.volume === 7;
      },
      [receipt.tick, 7 - expected.apart] as const,
      { timeout: 10000 },
    ),
    host.waitForFunction(
      (tick) => window.bfProbe.views.some((v) => v.volume === 7 && v.trade?.tick === tick && v.published),
      receipt.tick,
      { timeout: 10000 },
    ),
  ]);
  const visible = await host.evaluate(() => window.bfProbe.views.find((v) => v.volume === 7)!);
  // The receipt and exchange print identify the trade tick. Publication uses
  // the current tick after storage completes, possibly across a journal mark.
  assert.equal(visible.trade?.tick, receipt.tick);
  assert(visible.tick >= receipt.tick);
  if (delayed) assert(visible.tick > receipt.tick, 'Expected storage to delay publication');
  const stamp = visible.published;
  assert(stamp);
  const entry = Number(stamp.split('.')[1]);
  assert(Number.isSafeInteger(entry) && entry > 0);
  assert.equal(stamp, visible.tick + '.' + entry);
  await host.waitForFunction(
    async (n) => (await window.bfProbe.journal()).entries.some((e) => e.n === n),
    entry,
    { timeout: 10000 },
  );
  const row = await journal(host);
  const actions = row.entries.filter((e) => e.action);
  assert.equal(actions.length, 1);
  assert.deepEqual(actions[0].action, { envelope, receipt });
  const action = actions[0];
  assert.equal(action.tick, receipt.tick);
  assert(entry >= action.n);
  const marks = row.entries.filter((e) => e.n > action.n && e.n <= entry);
  assert.equal(marks.length, entry - action.n);
  for (const [i, mark] of marks.entries()) {
    assert.equal(mark.n, action.n + i + 1);
    assert.equal(mark.action, null);
    assert(mark.tick > receipt.tick && mark.tick <= visible.tick);
  }
  assert.equal(row.entries.filter((e) => e.tick <= visible.tick).at(-1)?.n, entry);
  assert.deepEqual(await guest.evaluate(() => window.bfProbe.receipts), [{ receipt, rev }]);
  const [last, first] = await guest.evaluate(() => {
    const f = window.bfProbe.frames,
      i = f.findIndex((s) => s.volume === 7);
    return [f[i - 1], f[i]];
  });
  assert.equal(first.rev, last.rev + 1);
  assert.equal(rev, first.rev, 'The guest sees the committed fill before its receipt');
  assert.deepEqual([last.cash, last.depot, last.asks, last.volume], [before.cash, 0, before.asks, 0]);
  assert.deepEqual(
    [first.cash, first.escrow, first.depot, first.inventory, first.hands, first.trade?.tick, first.inRange],
    [before.cash - expected.cash, 0, 7 - expected.apart, before.inventory, 0, receipt.tick, false],
  );
  const offered = ({ book }: typeof first) => book.depth.asks.reduce((a, b) => a + b, 0);
  assert.equal(offered(first), offered(before) - 7);
  // What lay at the other depot comes with a freighter.
  await guest.waitForFunction(() => window.bfProbe.current().depot === 7, undefined, { timeout: 90000 });
  await tap(guest, 'showOrders');
  await guest.locator('[data-do^="pickup:iron:"]').first().tap();
  assert.equal(await guest.locator('[name=amount]').inputValue(), '7');
  assert(await button(guest, 'sendTransfer').isDisabled());
  await capture(guest, 'wifi-depot');
  await tap(guest, 'approach');
  await button(guest, 'stop').waitFor();
  await tap(guest, 'center');
  await tap(host, 'resources');
  await tap(host, 'depot');
  await tap(host, 'approach');
  await guest.waitForFunction(() => window.bfProbe.current().inRange, undefined, { timeout: 150000 });
  await tap(guest, 'transfer');
  await button(guest, 'sendTransfer').and(guest.locator(':enabled')).waitFor();
  await button(guest, 'sendTransfer')
    .filter({ hasText: /Receive 7 Iron/i })
    .waitFor();
  const arrival = await now(guest);
  await tap(guest, 'sendTransfer');
  await guest.waitForFunction(() => window.bfProbe.current().hands > 0, undefined, { timeout: 30000 });
  const carrying = await now(guest);
  assert.equal(carrying.hands + carrying.cargo + carrying.depot, 7 + arrival.cargo);
  await capture(guest, 'wifi-carry');
  await guest.waitForFunction(
    (n) => window.bfProbe.current().cargo === n && !window.bfProbe.current().transfers.length,
    7 + arrival.cargo,
    { timeout: 45000 },
  );
  const delivered = await now(guest);
  assert.deepEqual(
    [delivered.cargo, delivered.hands, delivered.depot, delivered.transfers.length],
    [arrival.cargo + 7, 0, 0, 0],
  );
  assert.equal(delivered.cash, before.cash - expected.cash);
  assert.equal((await now(host)).cash, other.cash);
  console.log(
    'Seven iron delivered. Paid',
    expected.cash,
    'cents. Published',
    stamp,
    'revision',
    rev,
    'carrying',
    carrying.hands,
    'delivered tick',
    delivered.tick,
  );
  await tap(guest, 'close');
  await checkPrivacy();
  return purchase;
}
async function checkPrivacy() {
  for (const page of [host, guest]) {
    assert.deepEqual(
      await page.evaluate(() => [
        ...window.bfProbe.failures,
        ...window.bfProbe.views.flatMap((s) => s.leaks),
        ...window.bfProbe.frames.flatMap((s) => s.leaks),
      ]),
      [],
    );
  }
  const saved = await journal(guest);
  assert.deepEqual([saved.mode, saved.checkpoint, saved.entries], ['guest', false, []]);
  assert.equal((await now(guest)).seed, null);
}
async function reopen() {
  if (sharedLobby) await fromLibrary(true);
  else {
    await Promise.all([guest, host].filter((p) => !p.isClosed()).map((p) => p.close()));
    [host, guest] = await Promise.all([open(0), open(1)]);
  }
  for (const p of [host, guest]) {
    await tap(p, 'slots');
    await tap(p, 'slot:0');
  }
  await pair();
  await inspectPair('restored', 'resume');
  for (const p of [host, guest]) {
    if (!preview && !race)
      await p.waitForFunction(
        () => window.bfProbe.views.length && window.bfProbe.current().pause?.reason === 'restored',
      );
    await button(p, 'resume').waitFor();
  }
}
async function replay({ envelope, receipt }: Awaited<ReturnType<typeof trade>>) {
  await tap(guest, 'pause');
  for (const p of [guest, host]) {
    await button(p, 'resume').waitFor();
    await fromMenu(p, 'save');
    await p.locator('.toast').filter({ hasText: /Saved/ }).waitFor();
    await tap(p, 'close');
  }
  const stored = await journal(host);
  assert.equal(stored.logs![1].last, 3);
  assert.deepEqual(stored.logs![1].receipts[0], { hash: envelope.hash, receipt });
  const prior = await now(guest);
  for (const p of [guest, host]) await fromMenu(p, 'exit');
  await reopen();
  const restored = await now(guest),
    hostRestored = await now(host);
  assert.equal(restored.rev, 1);
  assert.notEqual(restored.epoch, prior.epoch);
  assert.equal(restored.match, prior.match);
  assert.deepEqual(
    [
      restored.tick,
      restored.asks,
      restored.cash,
      restored.stock,
      restored.inventory,
      restored.volume,
      restored.fills,
    ],
    [prior.tick, prior.asks, prior.cash, prior.stock, prior.inventory, prior.volume, prior.fills],
  );
  await capture(guest, 'wifi-restored');
  const before = await journal(host);
  assert.equal(hostRestored.published, restored.tick + '.' + before.after);
  await guest.evaluate((envelope) => window.bfProbe.retry(envelope), envelope);
  await guest.waitForFunction(() => window.bfProbe.receipts.length > 0);
  assert.deepEqual(await guest.evaluate(() => window.bfProbe.commands), [envelope]);
  assert.deepEqual(await guest.evaluate(() => window.bfProbe.receipts), [{ receipt, rev: 1 }]);
  assert.deepEqual(await journal(host), before);
  assert.deepEqual(await now(guest), restored);
  assert.deepEqual(await now(host), hostRestored);
  await checkPrivacy();
  console.log(
    'Reopened both devices. Replay of seq 1 returned identical receipt. Restored guest rev',
    restored.rev,
    'host journal',
    before.after,
    'published',
    hostRestored.published,
    'last seq',
    before.logs![1].last,
    'all unchanged.',
  );
}
async function mismatch(mode: 'protocol' | 'catalog') {
  const saves = () => Promise.all([host, guest].map((p) => p.evaluate(() => window.bfProbe.saveIds())));
  const prior = await saves();
  await guest.evaluate((mode) => (window.bfProbe.incompatible = mode), mode);
  await setup();
  await guest.getByText(/different versions of Belt Foundry/i).waitFor();
  await host.getByText(/different versions of Belt Foundry/i).waitFor();
  for (const p of [host, guest]) {
    const alert = p.locator('.setup [role=alert]');
    await capture(p, 'wifi-' + mode + '-' + (p === host ? 'host' : 'guest'));
    const readable = await alert.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.height > 0 &&
        r.top >= 0 &&
        r.bottom <= innerHeight &&
        [r.top + 2, r.bottom - 2].every((y) => el.contains(document.elementFromPoint(r.left + 20, y)))
      );
    });
    assert(readable, 'The refusal is in sight and nothing covers it');
    console.log(mode, p === host ? 'host' : 'guest', await alert.innerText());
    // Nobody sat down, so there is nothing to start.
    assert.equal(await button(p, 'start').and(p.locator(':enabled')).count(), 0);
    assert.equal(await button(p, 'ready').count(), p === host ? 1 : 0);
    assert.equal(await p.evaluate(() => window.bfProbe.views.length + window.bfProbe.frames.length), 0);
    await tap(p, 'back');
    await button(p, 'slots').waitFor();
  }
  assert.deepEqual(await saves(), prior);
}
async function fresh() {
  await Promise.all([host.close(), guest.close()]);
  [host, guest] = await Promise.all([open(0), open(1)]);
}

async function resume() {
  await tap(guest, 'resume');
  await button(guest, 'resume').waitFor({ state: 'hidden' });
  const held = await now(guest);
  assert.deepEqual(held.pause?.waitingFor, [0]);
  await tap(host, 'resume');
  for (const p of [host, guest]) {
    await p.locator('.hold .count').waitFor();
    assert.equal((await now(p)).tick, held.tick);
  }
  for (const p of [host, guest]) {
    await p.locator('.hold').waitFor({ state: 'hidden' });
    await p.waitForFunction((t) => window.bfProbe.current().tick > t, held.tick);
    if (await button(p, 'skip').count()) await tap(p, 'skip');
  }
}
async function pending() {
  await resume();
  // Bring the host into sight and confirm that no private fields crossed the link.
  await host.waitForFunction(
    () => window.bfProbe.current().ships >= 2 && window.bfProbe.current().inRange,
    undefined,
    { timeout: 150000 },
  );
  await guest.waitForFunction(() => window.bfProbe.current().ships >= 2);
  await checkPrivacy();
  await capture(host, 'wifi-contact');
  const prior = await now(guest);
  await ticket(1);
  await host.evaluate(() => {
    window.bfProbe.dropReceipt = true;
  });
  await tap(guest, 'submit');
  await host.waitForFunction(() => window.bfProbe.withheld.length > 0);
  const receipt = await host.evaluate(() => window.bfProbe.withheld[0]);
  const envelope = await guest.evaluate(() => window.bfProbe.commands.at(-1)!);
  assert.equal(envelope.seq, 4);
  assert(receipt.ok && receipt.made?.type === 'order' && receipt.made.filled === 1);
  const spent = receipt.made.cash;
  await guest.waitForFunction(() => window.bfProbe.current().depot === 1);
  const paid = await now(guest);
  assert.deepEqual(
    [paid.cash, paid.volume, paid.cargo, paid.depot, paid.pending],
    [prior.cash - spent, prior.volume + 1, prior.cargo, 1, [envelope]],
  );
  const notes = await journal(guest);
  assert.deepEqual(notes.notes, { next: 5, pending: [envelope] });
  await tap(guest, 'leaveMarket');
  await tap(guest, 'menu');
  await guest.getByText(/#4 .*Awaiting host/).waitFor();
  await capture(guest, 'wifi-pending');
  // The guest vanishes after the host commits but before the app receives its
  // answer. No orderly guest exit, manual send, or synthesized ack.
  await guest.close();
  await host.waitForFunction(() => window.bfProbe.current().pause?.reason === 'disconnected', undefined, {
    timeout: 20000,
  });
  await host.locator('.mend').waitFor();
  await host.locator('[data-mend=skip]').tap();
  await fromMenu(host, 'save');
  await host.locator('.toast').filter({ hasText: /Saved/ }).waitFor();
  const saved = await journal(host);
  assert.equal(saved.logs![1].last, 4);
  assert.deepEqual(saved.logs![1].receipts.at(-1), { hash: envelope.hash, receipt });
  await capture(host, 'wifi-disconnected');
  await reopen();
  await guest.waitForFunction(
    () => !!window.bfProbe.receipts.length && !window.bfProbe.current().pending.length,
  );
  const back = await now(guest);
  assert.equal(back.match, paid.match);
  assert.deepEqual(await guest.evaluate(() => window.bfProbe.commands), [envelope]);
  assert.deepEqual(await guest.evaluate(() => window.bfProbe.receipts), [{ receipt, rev: 1 }]);
  assert.deepEqual(
    [back.cash, back.volume, back.inventory, back.stock, back.fills, back.orders, back.rev],
    [paid.cash, paid.volume, paid.inventory, paid.stock, paid.fills, paid.orders, 1],
  );
  assert.deepEqual((await journal(guest)).notes, { next: 5, pending: [] });
  const recovered = await journal(host);
  assert.deepEqual(
    [recovered.after, recovered.logs, recovered.entries],
    [saved.after, saved.logs, saved.entries],
  );
  await checkPrivacy();
  console.log(
    'Suppressed guest acknowledgement. Saved seq 4 automatically resent and drained after close and reopen. Receipt',
    receipt,
    'rev',
    back.rev,
    'journal',
    saved.after,
    'cash',
    back.cash,
  );
}

async function fabrication() {
  await resume();
  const key = (name: string) => tap(guest, name);
  for (const p of [guest, host]) {
    if (await button(p, 'stop').count()) await tap(p, 'stop');
  }
  await guest.waitForFunction(() => window.bfProbe.workshop().still, undefined, { timeout: 30000 });
  // The drill may have passed a carbon vein on the way to the depot.
  // Use the player's cargo controls to ensure an actual shortage.
  const carbon = (await now(guest)).inventory.carbon ?? 0;
  if (carbon) {
    console.log('Releasing', carbon, 'incidental carbon before requesting the recipe');
    await key('cargo');
    await key('jettison');
    await choose(guest, 'discardKind', 'carbon');
    await enterAmount(guest, 'discard', String(carbon));
    await key('releaseCargo');
    await key('yes');
    await guest.waitForFunction(() => !window.bfProbe.current().inventory.carbon);
  }
  await key('build');
  await reveal(guest, 'category:Industry');
  for (const k of ['part:fab1', 'place', 'apply']) await key(k);
  await guest.waitForFunction(() => !!window.bfProbe.workshop().room);
  const installed = await guest.evaluate(() => window.bfProbe.workshop());
  const inspect = async () => {
    await key('systems');
    await guest
      .getByRole('button', { name: /Fabricator I/ })
      .first()
      .tap();
  };
  await inspect();
  await choose(guest, 'recipe', 'steel');
  await key('unlimited');
  await guest.waitForFunction(() => {
    const m = window.bfProbe.workshop().room!;
    return (
      m.fab?.limit === null &&
      m.status.blockers.some(
        (b) => b.code === 'noMaterial' && b.good === 'carbon' && !b.have && b.supply === 'none',
      )
    );
  });
  await guest
    .locator('.sheet')
    .getByText(/No carbon/)
    .first()
    .waitFor();
  await capture(guest, 'wifi-no-carbon');
  await key('close');
  await ticket(2, 'carbon');
  await key('submit');
  await tap(guest, 'showOrders');
  await guest.locator('[data-do^="pickup:carbon:"]').first().tap();
  await key('sendTransfer');
  await key('close');
  await inspect();
  await guest.waitForFunction(
    () => {
      const m = window.bfProbe.workshop().room!;
      return (
        m.status.state === 'running' && m.fab?.batch && m.energy?.stored && m.staff?.have === m.staff?.need
      );
    },
    undefined,
    { timeout: 60000 },
  );
  const working = await guest.evaluate(() => window.bfProbe.workshop().room!);
  assert(working.staff && working.staff.have > 0);
  await capture(guest, 'wifi-making-steel');
  await guest.waitForFunction((n) => window.bfProbe.workshop().steel === n, installed.steel + 6, {
    timeout: 30000,
  });
  await checkPrivacy();
  console.log('Guest built Fab I, saw 0 carbon, transferred 2 and stored 6 steel. Staff', working.staff);
}
async function raceFinish() {
  await fromLibrary();
  await start();
  const pages = [host, guest];
  await Promise.all(
    pages.map(async (p) => {
      await tap(p, 'resources');
      await tap(p, 'resource:iron');
      await p.locator('[data-do^="site:"]').first().tap();
      await tap(p, 'mine');
      await button(p, 'stop').waitFor();
      await button(p, 'route').waitFor();
      await p.locator('.sheet').waitFor({ state: 'hidden' });
      await tap(p, 'route');
      await tap(p, 'stance:hold');
      await button(p, 'stance:hold').and(p.locator('.active')).waitFor();
      await tap(p, 'stance:attack');
      await button(p, 'stance:attack').and(p.locator('.active')).waitFor();
      await tap(p, 'close');
    }),
  );
  await tap(guest, 'pause');
  await Promise.all(pages.map((p) => button(p, 'resume').waitFor()));
  for (const p of [guest, host]) await fromMenu(p, 'exit');
  const run = await host.evaluate(async (path) => {
    const helper = (await import(path)) as typeof import('../tests/belt-foundry-ui-race');
    return helper.advanceRace();
  }, '/tests/belt-foundry-ui-race.ts');
  console.log('Host saved match, accelerated through normal ticks', run);
  assert(run.start < run.resume && run.resume < run.finish);
  await reopen();
  await tap(guest, 'resume');
  await button(guest, 'resume').waitFor({ state: 'hidden' });
  await tap(host, 'resume');
  for (const [i, p] of pages.entries()) {
    await p.getByText(run.winner + ' won', { exact: true }).waitFor({ timeout: 25000 });
    await p.getByText('Warp drive running after ' + clock(run.finish / TICK_RATE), { exact: true }).waitFor();
    await capture(p, i ? 'race-guest' : 'race-host');
    await tap(p, 'seeMap');
    await tap(p, 'race');
    const winner = p.locator('.sheet h3').filter({ hasText: run.winner });
    await winner.waitFor();
    const powered = await winner.evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
      let next = el.nextElementSibling;
      let count = 0;
      while (next && next.tagName !== 'H3') {
        if (next.textContent?.includes('Online')) count++;
        next = next.nextElementSibling;
      }
      return count;
    });
    assert.equal(powered, 3);
    await capture(p, i ? 'standings-guest' : 'standings-host');
  }
  console.log('Both WebRTC seats finished at normal speed and showed the same project winner.');
}
async function production() {
  await start();
  await ticket(7);
  await tap(guest, 'submit');
  await guest
    .locator('.trade-result [role=status]')
    .filter({ hasText: /Filled 7\/7/ })
    .waitFor();
  await tap(guest, 'showOrders');
  await guest.locator('[data-do^="pickup:iron:"]').first().tap();
  assert.equal(await guest.locator('[name=amount]').inputValue(), '7');
  assert(await button(guest, 'sendTransfer').isDisabled());
  await tap(guest, 'approach');
  await button(guest, 'stop').waitFor();
  await tap(guest, 'pause');
  await Promise.all([guest, host].map((p) => button(p, 'resume').waitFor()));
  await inspectPair('paused', 'resume');
  for (const p of [guest, host]) await fromMenu(p, 'exit');
  await reopen();
  await tap(guest, 'resume');
  await tap(host, 'resume');
  for (const p of [guest, host]) await p.locator('.hold').waitFor({ state: 'hidden' });
  await tap(guest, 'transfer');
  await tap(guest, 'direction:receive');
  await tap(guest, 'cargoItem:iron');
  await tap(guest, 'maximum');
  assert.equal(await guest.locator('[name=amount]').inputValue(), '7');
  await button(guest, 'sendTransfer').and(guest.locator(':enabled')).waitFor({ timeout: 150000 });
  await tap(guest, 'sendTransfer');
  // Reserved goods disappear from Receive. They appear under Send once they actually land.
  await button(guest, 'cargoItem:iron').waitFor({ state: 'hidden' });
  await tap(guest, 'direction:send');
  await button(guest, 'cargoItem:iron').filter({ hasText: /7 available/ }).waitFor({ timeout: 60000 });
  await capture(guest, 'wifi-delivered');
  await tap(guest, 'close');
  await tap(guest, 'systems');
  await tap(guest, 'bots');
  await guest.locator('.sheet h2').filter({ hasText: /bots/i }).waitFor();
  console.log(
    'Production offline. Both seats restored, guest completed a physical transfer of seven iron after resuming travel.',
  );
}
try {
  [host, guest] = await Promise.all([open(0), open(1)]);
  if (process.argv.includes('--encounter')) {
    assert(!sharedLobby && !preview && !race && !process.argv.includes('--webkit'));
    await Promise.all([host, guest].map(observe));
    await start();
    await encounter(host, guest, ticket, capture);
    await checkPrivacy();
  } else if (race) await raceFinish();
  else if (preview) {
    // Remove the web origin, keeping the local interface available to WebRTC.
    await server.close();
    offline = true;
    if (sharedLobby) await fromLibrary();
    await production();
  } else {
    if (!process.argv.includes('--versions-only')) {
      const purchase = await trade();
      console.log(
        'Guest game frames through delivery',
        await guest.evaluate(() => window.bfProbe.downlink()),
      );
      await replay(purchase);
      await pending();
      await fabrication();
      await fresh();
    }
    await mismatch('protocol');
    await fresh();
    await mismatch('catalog');
  }

  if (before) console.log('Before', failures);
  else assert.deepEqual(failures, []);
} catch (error) {
  for (const p of [guest!, host!])
    if (p && !p.isClosed()) {
      console.error(
        (await p.locator('body').innerText()).slice(-550),
        await p
          .evaluate(() => ({
            frames: window.bfProbe.frames.length,
            receipt: window.bfProbe.receipts.at(-1),
            errors: window.bfProbe.failures.slice(-2),
          }))
          .catch(() => null),
      );
    }
  throw error;
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  if (!offline) await server.close();
}
