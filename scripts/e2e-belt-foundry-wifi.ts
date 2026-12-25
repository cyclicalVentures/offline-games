/** Two real browsers, the library tile, actual WebRTC pairing and device-local saves.
 * Run with node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts */
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer, preview as serveBuild } from 'vite';
import { viewport, widths } from './belt-foundry-viewport';
import { exchangeCodes } from './wifi-pair';
import { clock } from '../src/games/belt-foundry/ui/icons';
import { TICK_RATE } from '../src/games/belt-foundry/shared';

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
      viewport: i ? { width: 568, height: 320 } : { width: 844, height: 390 },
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
    for (const elem of document.querySelectorAll<HTMLElement>('.bf button,.bf a,.bf input,.bf select')) {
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
    for (const [w, h, edge] of [...widths, [393, 852, 59]]) {
      await viewport(p, cdp, w, h, edge);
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
async function pair() {
  await Promise.all([host, guest].map((p) => tap(p, 'pair')));
  if (!sharedLobby) await exchangeCodes(host, guest);
}
async function setup() {
  await Promise.all([tap(host, 'hostMatch'), tap(guest, 'guest')]);
  await tap(host, race ? 'rivals:2' : 'rivals:0');
  if (race) await tap(host, 'skill:normal');
  await host.locator('[name=seed]').fill('7');
  await inspectPair('setup', 'pair');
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
    await p.locator('[data-surface=map]>svg').waitFor();
    if (await button(p, 'skip').count()) await tap(p, 'skip');
    if (!preview && !race) await p.waitForFunction(() => !!window.bfProbe.views.length);
  }
}
async function ticket(qty: number) {
  await tap(guest, 'page:exchange');
  await tap(guest, 'good:iron');
  if (qty === 3) await button(guest, 'side:buy').filter({ hasText: /6\.5/ }).waitFor();
  await tap(guest, 'side:buy');
  await guest.locator('[name=qty]').fill(String(qty));
  await guest.locator('[name=price]').fill('7');
  await tap(guest, 'review');
  await button(guest, 'submit').waitFor();
  if (qty === 3) await capture(guest, 'wifi-review');
}
async function buy(qty: number) {
  await ticket(qty);
  const count = await guest.evaluate(() => window.bfProbe.commands.length);
  if (qty === 3) assert.equal(count, 0);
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
  await guest.waitForFunction(() => window.bfProbe.current().asks.length === 5);
  const before = await now(guest);
  const other = await now(host);
  assert.equal(before.match, other.match);
  assert.deepEqual([other.seat, other.seed, before.seat, before.seed], [0, 7, 1, null]);
  assert.deepEqual(
    [
      before.cash,
      before.escrow,
      before.depot,
      before.cargo,
      before.hands,
      before.inRange,
      before.room,
      before.availablePort,
      before.volume,
    ],
    [35000, 0, 0, 0, 0, false, 27, true, 0],
  );
  assert.deepEqual(before.asks, [
    [650, 1],
    [675, 2],
    [700, 1],
    [725, 2],
    [750, 1],
  ]);
  assert.deepEqual(other.asks, before.asks);
  const purchase = await buy(3);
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
        qty: 3,
        limit: 700,
        stop: null,
        maxSpend: 2100,
      },
    ],
  );
  assert.deepEqual(receipt, {
    id: envelope.id,
    seq: 1,
    tick: receipt.tick,
    ok: true,
    made: { type: 'order', order: null, filled: 3, cash: 2000, open: 0 },
  });
  await Promise.all([
    guest.waitForFunction(
      (tick) => {
        const v = window.bfProbe.current();
        return v.depot === 3 && v.trade?.tick === tick && v.volume === 3;
      },
      receipt.tick,
      { timeout: 10000 },
    ),
    host.waitForFunction(
      (tick) => window.bfProbe.views.some((v) => v.volume === 3 && v.trade?.tick === tick && v.published),
      receipt.tick,
      { timeout: 10000 },
    ),
  ]);
  const visible = await host.evaluate(() => window.bfProbe.views.find((v) => v.volume === 3)!);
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
      i = f.findIndex((s) => s.volume === 3);
    return [f[i - 1], f[i]];
  });
  assert.equal(first.rev, last.rev + 1);
  assert.equal(rev, first.rev, 'The guest sees the committed fill before its receipt');
  assert.deepEqual([last.cash, last.depot, last.asks, last.volume], [35000, 0, before.asks, 0]);
  assert.deepEqual(
    [first.cash, first.escrow, first.depot, first.inventory, first.hands, first.trade?.tick, first.inRange],
    [33000, 0, 3, before.inventory, 0, receipt.tick, false],
  );
  assert.deepEqual(first.asks.slice(0, 3), before.asks.slice(2));
  assert.deepEqual(
    first.fills.map((f) => [f.good, f.qty, f.price]),
    [
      ['iron', 1, 650],
      ['iron', 2, 675],
    ],
  );
  assert.equal(first.orders.length, 1);
  assert.equal(first.orders[0].state, 'filled');
  assert.equal(first.orders[0].cash, 2000);
  const hostAfter = await now(host);
  assert.deepEqual([hostAfter.asks, hostAfter.volume, hostAfter.trade], [first.asks, 3, first.trade]);
  console.log(
    'Seed 7, guest at',
    before.distance,
    'cells. Price 1×650 + 2×675. Confirmed',
    receipt,
    'view',
    last.rev,
    '→',
    first.rev,
    'receipt at',
    rev,
    'journal',
    actions[0].n,
    'published',
    stamp,
  );
  await guest.locator('.credits').filter({ hasText: '330' }).waitFor();
  await tap(guest, 'page:map');
  await tap(guest, 'cargo');
  await tap(guest, 'cargoItem:iron');
  await tap(guest, 'maximum');
  assert.equal(await guest.locator('[name=amount]').inputValue(), '3');
  await tap(guest, 'transfer');
  await guest.waitForFunction(() => window.bfProbe.current().transfers.length === 1);
  await button(guest, 'approach').waitFor();
  const waiting = await now(guest);
  assert.deepEqual(waiting.transfers, [
    { with: 'depot', load: { iron: 3 }, unload: {}, moved: 0, state: 'waitingForReach' },
  ]);
  await guest.getByText(/Waiting For Reach/i).scrollIntoViewIfNeeded();
  await guest.waitForFunction((t) => window.bfProbe.current().tick >= t + 12, waiting.tick);
  const still = await now(guest);
  assert.deepEqual(
    [still.transfers, still.depot, still.hands, still.cargo, still.inRange],
    [waiting.transfers, 3, 0, 0, false],
  );
  await guest
    .locator('.toast')
    .filter({ hasText: /queued/ })
    .waitFor({ state: 'hidden' });
  await capture(guest, 'wifi-waiting');
  console.log('Waiting out of range, inventory untouched. Approaching depot.');
  await tap(guest, 'approach');
  await tap(guest, 'center');
  await guest.waitForFunction(() => window.bfProbe.current().cargo === 3, undefined, { timeout: 90000 });
  const arrived = await now(guest);
  assert.deepEqual(
    [arrived.stock, arrived.held, arrived.inventory, arrived.room, arrived.transfers, arrived.inRange],
    [{}, {}, { ...before.inventory, iron: 3 }, 24, [], true],
  );
  const trace = await guest.evaluate(() => window.bfProbe.frames);
  const byHost = await host.evaluate(() => window.bfProbe.views);
  for (const s of byHost) {
    assert.deepEqual(
      [s.seat, s.cash, s.escrow, s.stock, s.inventory, s.orders, s.fills, s.leaks],
      [0, 35000, 0, {}, other.inventory, [], [], []],
    );
  }
  const transitions: string[] = [];
  for (const s of trace) {
    assert.deepEqual([s.seat, s.leaks, s.availablePort], [1, [], true]);
    const paid = s.rev >= first.rev;
    assert.deepEqual(
      [s.cash, s.escrow, s.volume, s.orders.length, s.fills.length],
      [paid ? 33000 : 35000, 0, paid ? 3 : 0, paid ? 1 : 0, paid ? 2 : 0],
    );
    assert.equal(s.depot + s.hands + s.cargo, paid ? 3 : 0, 'Custody at tick ' + s.tick);
    if (!s.inRange) assert.deepEqual([s.cargo, s.hands], [0, 0]);
    const step = [s.depot, s.hands, s.cargo].join('/');
    if (step !== transitions.at(-1)) transitions.push(step);
  }
  assert(trace.some((s) => s.hands > 0 && s.inRange));
  assert(trace.every((s) => s.room >= 0));
  assert.deepEqual(transitions, ['0/0/0', '3/0/0', '0/3/0', '0/0/3']);
  await checkPrivacy();
  console.log(
    'Host views',
    byHost.length,
    'guest frames',
    trace.length,
    'depot / bot / hold',
    transitions,
    'at tick',
    arrived.tick,
    'range',
    arrived.distance,
    'free',
    arrived.room,
  );
  await capture(guest, 'wifi-arrived');
  await tap(guest, 'cargo');
  const iron = button(guest, 'cargoItem:iron');
  await iron.filter({ hasText: /3 · 0 · 0/ }).waitFor();
  await iron.scrollIntoViewIfNeeded();
  await capture(guest, 'wifi-hold');
  await tap(guest, 'close');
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
  await inspectPair('reconnect', 'pair');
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
  await tap(guest, 'menu');
  await tap(guest, 'pause');
  for (const p of [guest, host]) {
    await button(p, 'resume').waitFor();
    await tap(p, 'save');
    await p.locator('.toast').filter({ hasText: /Saved/ }).waitFor();
  }
  const stored = await journal(host);
  assert.equal(stored.logs![1].last, 3);
  assert.deepEqual(stored.logs![1].receipts[0], { hash: envelope.hash, receipt });
  const prior = await now(guest);
  for (const p of [guest, host]) {
    await tap(p, 'exit');
    await button(p, 'slots').waitFor();
  }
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
  await host.getByText('Lost', { exact: true }).waitFor();
  await button(host, 'pair').waitFor();
  for (const p of [host, guest]) {
    const alert = p.locator('.setup [role=alert]');
    const box = await alert.boundingBox();
    const pair = await button(p, 'pair').boundingBox();
    assert(box && pair && box.y >= 0 && box.y + box.height <= pair.y, 'Readable refusal above Pair phone');
    console.log(mode, p === host ? 'host' : 'guest', await alert.innerText());
    assert.equal(await button(p, 'start').count(), 0);
    assert.equal(await button(p, 'ready').count(), 0);
    assert.equal(await p.evaluate(() => window.bfProbe.views.length + window.bfProbe.frames.length), 0);
    await capture(p, 'wifi-' + mode + '-' + (p === host ? 'host' : 'guest'));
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
    await p.getByText(/Resuming in/).waitFor();
    assert.equal((await now(p)).tick, held.tick);
  }
  for (const p of [host, guest]) {
    await p.locator('.sheet').waitFor({ state: 'hidden' });
    await p.waitForFunction((t) => window.bfProbe.current().tick > t, held.tick);
    if (await button(p, 'skip').count()) await tap(p, 'skip');
  }
}
async function pending() {
  await resume();
  // Bring the second ship into sight to exercise the actual rival projection,
  // including the module fields, on each phone.
  await tap(host, 'cargo');
  await tap(host, 'approach');
  await tap(host, 'center');
  await host.waitForFunction(
    () => window.bfProbe.current().ships === 2 && window.bfProbe.current().inRange,
    undefined,
    { timeout: 60000 },
  );
  await guest.waitForFunction(() => window.bfProbe.current().ships === 2);
  await checkPrivacy();
  assert.deepEqual([(await now(host)).cash, (await now(guest)).cash], [35000, 33000]);
  await capture(host, 'wifi-contact');
  const issued = await host.evaluate(() => window.bfProbe.commands.length);
  await tap(host, 'fleet');
  await host.locator('[data-do^="contact:"]').first().tap();
  assert(await button(host, 'attack').isDisabled());
  await host.locator('[data-do^="aim:"]').first().tap();
  await host.locator('[data-do^="aim:"][aria-pressed=true]').waitFor();
  assert(await button(host, 'attack').isDisabled());
  await host
    .locator('.aim-note')
    .filter({ hasText: /protect|zone/i })
    .waitFor();
  await capture(host, 'protected-module');
  await tap(host, 'close');
  assert.equal(await host.evaluate(() => window.bfProbe.commands.length), issued);
  console.log('Both ships in sight. No private rival or module fields in either projection.');
  await host.evaluate(() => {
    window.bfProbe.dropReceipt = true;
  });
  await ticket(1);
  await tap(guest, 'submit');
  await host.waitForFunction(() => window.bfProbe.withheld.length === 1);
  const receipt = await host.evaluate(() => window.bfProbe.withheld[0]);
  const envelope = await guest.evaluate(() => window.bfProbe.commands.at(-1)!);
  assert.equal(receipt.id, envelope.id);
  assert.equal(
    await guest.evaluate(() => window.bfProbe.receipts.length),
    1,
    'Only the earlier replay arrived',
  );
  assert.equal(envelope.seq, 4);
  assert(receipt.ok && receipt.made?.type === 'order');
  assert.equal(receipt.made.filled, 1);
  const spent = receipt.made.cash;
  await guest.waitForFunction(() => window.bfProbe.current().depot === 1);
  const paid = await now(guest);
  assert.deepEqual(
    [paid.cash, paid.volume, paid.cargo, paid.depot, paid.pending],
    [33000 - spent, 4, 3, 1, [envelope]],
  );
  const notes = await journal(guest);
  assert.deepEqual(notes.notes, { next: 5, pending: [envelope] });
  await tap(guest, 'menu');
  await guest.getByText(/#4 .*Awaiting host/).waitFor();
  await capture(guest, 'wifi-pending');
  // The guest vanishes after the host commits but before the app receives its
  // answer. No orderly guest exit, manual send, or synthesized ack.
  await guest.close();
  await host.waitForFunction(() => window.bfProbe.current().pause?.reason === 'disconnected', undefined, {
    timeout: 20000,
  });
  await button(host, 'pair').waitFor();
  await tap(host, 'save');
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
    [paid.cash, 4, paid.inventory, paid.stock, paid.fills, paid.orders, 1],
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

async function raceFinish() {
  await fromLibrary();
  await start();
  const pages = [host, guest];
  await Promise.all(
    pages.map(async (p) => {
      await tap(p, 'find');
      await p.locator('[data-do^="site:"]').filter({ hasText: /Iron/i }).first().tap();
      await tap(p, 'mine');
      await p.locator('.toast').filter({ hasText: 'Order confirmed' }).waitFor();
      await button(p, 'route').waitFor();
      await p.locator('.sheet').waitFor({ state: 'hidden' });
      await tap(p, 'fleet');
      await tap(p, 'stance:hold');
      await button(p, 'stance:hold').and(p.locator('.active')).waitFor();
      await tap(p, 'stance:attack');
      await button(p, 'stance:attack').and(p.locator('.active')).waitFor();
      await tap(p, 'close');
    }),
  );
  await tap(host, 'menu');
  await tap(host, 'pause');
  await Promise.all(pages.map((p) => button(p, 'resume').waitFor()));
  for (const p of [guest, host]) {
    await tap(p, 'exit');
    await button(p, 'slots').waitFor();
  }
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
    await p.getByText('Race over', { exact: true }).waitFor({ timeout: 25000 });
    await p
      .getByText(run.winner + ' · Project · ' + clock(run.finish / TICK_RATE), { exact: true })
      .waitFor();
    await capture(p, i ? 'race-guest' : 'race-host');
    await tap(p, 'race');
    const winner = p.locator('.sheet h3').filter({ hasText: run.winner });
    await winner.waitFor();
    const powered = await winner.evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
      let next = el.nextElementSibling;
      let count = 0;
      while (next && next.tagName !== 'H3') {
        if (next.textContent?.includes('· Online')) count++;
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
  await ticket(3);
  await tap(guest, 'submit');
  await guest
    .locator('.toast')
    .filter({ hasText: /Filled 3 · 20 cr/ })
    .waitFor();
  await guest.locator('.credits').filter({ hasText: '330' }).waitFor();
  await host.locator('.credits').filter({ hasText: '350' }).waitFor();
  if (mobile && !before) {
    await tap(guest, 'pickup:iron');
    assert.equal(await guest.locator('[name=amount]').inputValue(), '3');
    await capture(guest, 'pickup');
    await tap(guest, 'transfer');
    await guest.getByText(/Waiting For Reach/i).waitFor();
    const cancel = guest.locator('[data-do^="cancelTransfer:"]');
    await cancel.tap();
    await cancel.waitFor({ state: 'detached' });
    await button(guest, 'cargoItem:iron')
      .filter({ hasText: /0 · 3 · 0/ })
      .waitFor();
    await guest.locator('.credits').filter({ hasText: '330' }).waitFor();
    await tap(guest, 'close');
    console.log(
      'Guest queued entire fill in two taps, cancelled before reach. Three still in depot, 330 credits.',
    );
  }
  await tap(guest, 'page:map');
  await tap(guest, 'cargo');
  const iron = button(guest, 'cargoItem:iron');
  await iron.filter({ hasText: /0 · 3 · 0/ }).waitFor();
  await iron.tap();
  await tap(guest, 'maximum');
  await tap(guest, 'transfer');
  await guest.getByText(/Waiting For Reach/i).waitFor();
  await tap(guest, 'close');
  await tap(guest, 'menu');
  await tap(guest, 'pause');
  await Promise.all([guest, host].map((p) => button(p, 'resume').waitFor()));
  await inspectPair('paused', 'resume');
  for (const p of [guest, host]) {
    await tap(p, 'exit');
    await button(p, 'slots').waitFor();
  }
  await reopen();
  await tap(guest, 'resume');
  await button(guest, 'resume').waitFor({ state: 'hidden' });
  await tap(host, 'resume');
  for (const p of [guest, host]) await p.locator('.sheet').waitFor({ state: 'hidden' });
  await tap(guest, 'cargo');
  await guest.getByText(/Waiting For Reach/i).waitFor();
  await tap(guest, 'approach');
  await tap(guest, 'center');
  await guest
    .locator('[data-do=cargo]')
    .filter({ hasText: /40 *\/ *64/ })
    .waitFor({ timeout: 90000 });
  await tap(guest, 'cargo');
  await button(guest, 'cargoItem:iron')
    .filter({ hasText: /3 · 0 · 0/ })
    .waitFor();
  await guest.locator('.credits').filter({ hasText: '330' }).waitFor();
  await host.locator('.credits').filter({ hasText: '350' }).waitFor();
  await tap(host, 'cargo');
  await button(host, 'cargoItem:iron')
    .filter({ hasText: /0 · 0 · 0/ })
    .waitFor();
  await guest.setViewportSize({ width: 390, height: 844 });
  await capture(guest, 'wifi-portrait');
  console.log(
    'Production offline. Two seats restored a waiting transfer and delivered exactly three iron. Guest 330, host 350.',
  );
}
try {
  [host, guest] = await Promise.all([open(0), open(1)]);
  if (race) await raceFinish();
  else if (preview) {
    // Remove the web origin, keeping the local interface available to WebRTC.
    await server.close();
    offline = true;
    if (sharedLobby) await fromLibrary();
    await production();
  } else {
    if (!process.argv.includes('--versions-only')) {
      const purchase = await trade();
      await replay(purchase);
      await pending();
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
