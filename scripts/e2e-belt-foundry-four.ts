/**
 * One host and up to three guests on their own browsers, from the lobby to the match and through
 * everything that happens to phones on the way. Every part starts its own table:
 *   away    each phone in turn goes to another app and its browser really stops
 *   reload  each page is closed and opened again, the host's too, and pairs once more
 *   pause   the host pauses while guests come and go
 *   orders  orders sent twice, late, in the wrong order and at the same time
 *   again   a second match with the same lobby, with other players' things kept apart
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type { Page } from 'playwright-core';
import { NAMES, home, joinLobby, key, openBelt, phones, tap, type Seat } from './belt-foundry-party';
import { exchangeCodes } from './wifi-pair';

const arg = (name: string, other: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
const part = arg('part', 'away');
const engine = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
const count = Number(arg('phones', '4'));
const rivals = arg('rivals', '2');
const server = await (
  await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' })
).listen();
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const began = Date.now();
let checks = 0;
const good = (what: string) => {
  checks++;
  console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
};
const table: Seat[] = await phones(count, errors, Array(count).fill(engine));
const pages = table.map((s) => s.page);
const [host] = pages;

const state = (p: Page) => p.evaluate(() => window.beltTable.state);
type State = NonNullable<Awaited<ReturnType<typeof state>>>;
const states = async (of = pages) => (await Promise.all(of.map(state))) as State[];
async function until<T>(what: string, look: () => Promise<T | false | null | undefined>, limit = 15000): Promise<T> {
  const end = Date.now() + limit;
  for (;;) {
    const got = await look();
    if (got) return got;
    if (Date.now() > end) {
      const now = await Promise.all(pages.map((p) => Promise.race([state(p).catch(String), wait(1500).then(() => 'no answer')])));
      throw Error(`${what}, but: ${now.map((s) => JSON.stringify(s)).join('\n')}`);
    }
    await wait(80);
  }
}
const running = (of = pages, limit = 15000) =>
  until(
    'Everybody should be playing',
    async () => {
      const a = await states(of);
      if (a.some((s) => !s || s.pause || s.link === 'lost')) return false;
      await wait(400);
      const b = await states(of);
      return b.every((s, i) => s && !s.pause && s.tick > a[i].tick);
    },
    limit,
  );
/** Nobody's clock moves. */
async function still(of: Page[], ms = 900) {
  const a = await states(of);
  await wait(ms);
  const b = await states(of);
  assert.deepEqual(b.map((s) => s.tick), a.map((s) => s.tick), 'time stands still for everybody');
  return b[0].tick;
}
const shot = (name: string, of = pages) =>
  process.env.BELT_SHOTS
    ? Promise.all(of.map((p) => p.screenshot({ path: `${process.env.BELT_SHOTS}/${engine}-${part}-${name}-${NAMES[pages.indexOf(p)]}.png` })))
    : null;
const watch = (p: Page) => p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
async function seated() {
  for (const p of pages) {
    await p.addInitScript(() => {
      window.microphoneOpened = 0;
      const { mediaDevices } = navigator;
      if (!mediaDevices) return;
      const open = mediaDevices.getUserMedia.bind(mediaDevices);
      mediaDevices.getUserMedia = (wish) => {
        window.microphoneOpened++;
        return open(wish);
      };
    });
  }
  await Promise.all(table.map((s) => home(s.page, origin, s.name)));
  await joinLobby(host, pages.slice(1));
  // Places go to whoever comes first.
  for (const [i, p] of pages.entries()) {
    await openBelt(p, i ? 'guest' : 'host');
    await watch(p);
    await key(p, 'ready').waitFor();
  }
  await play();
}
async function play() {
  for (const p of pages) await tap(p, 'ready');
  await host.locator('[data-do=start]:enabled').waitFor();
  await tap(host, 'rivals:' + rivals);
  await tap(host, 'start');
  for (const p of pages) await p.locator('canvas[data-surface=map]').waitFor();
  await running();
  const all = await states();
  assert.deepEqual(all.map((s) => s.seat), pages.map((_, i) => i));
  assert.deepEqual(all.map((s) => s.name), NAMES.slice(0, count));
  assert(all.every((s) => s.match === all[0].match && s.corps === count && s.rivals === +rivals));
  for (const p of pages) assert.deepEqual(await p.evaluate(() => window.beltTable.leaks), []);
}
/** What a phone does when its player goes to another app or comes back. */
const visible = (p: Page, on: boolean) =>
  p.evaluate((on) => {
    if (on) Reflect.deleteProperty(document, 'hidden');
    else Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent(on ? 'pageshow' : 'pagehide', { persisted: true }));
  }, on);
/** Goes to another app: the page hears about it, then nothing on that phone runs any more. */
async function leave(i: number) {
  await visible(pages[i], false);
  await wait(250);
  table[i].stop(true);
}
async function comeBack(i: number) {
  table[i].stop(false);
  await visible(pages[i], true);
}
const same = (a: State, b: State, what: string) => {
  for (const k of ['match', 'seat', 'name', 'mode', 'ship', 'corps', 'rivals'] as const) assert.equal(b[k], a[k], `${what}: ${k}`);
};
const others = (i: number) => pages.filter((_, j) => j !== i);
const ownShip = (p: Page) => p.evaluate(() => window.beltTable.state!.ship);
const opened = () => Promise.all(pages.map((p) => p.evaluate(() => window.microphoneOpened)));

const parts: Record<string, () => Promise<void>> = {
  async away() {
    for (const i of [1, 2, 3, 0].slice(0, count)) {
      if (i >= count) continue;
      const [before] = await states([pages[i]]);
      await leave(i);
      const rest = others(i);
      await until(`Everybody should see that ${NAMES[i]} is away`, async () =>
        (await Promise.all(rest.map((p) => p.locator('.hold h2').first().innerText().catch(() => '')))).every((t) => t.includes(NAMES[i])),
      );
      const tick = await still(rest, 2500);
      await shot('away-' + NAMES[i], rest);
      const since = Date.now();
      await comeBack(i);
      await until('A countdown should come first', async () => (await states([host]))[0].pause?.resumesIn != null, 9000);
      await running();
      const all = await states();
      // The time away is not made up for: no more ticks than seconds since the countdown.
      const most = ((Date.now() - since) / 1000) * 10;
      assert(all.every((s) => s.tick - tick <= most), `${all[0].tick - tick} ticks in ${most / 10} s`);
      same(before, all[i], NAMES[i]);
      good(`${NAMES[i]}${i ? '' : ' (host)'} away 3 s+ with the browser stopped: all stood still at ${tick}, back after ${((Date.now() - since) / 1000).toFixed(1)} s, ${all[0].tick - tick} ticks since, same seat`);
    }
    assert.deepEqual(await opened(), pages.map(() => 0), 'a link that comes back needs no microphone');
    good('no phone opened its microphone');
  },
  async orders() {
    const fleet = await Promise.all(pages.map((p) => p.evaluate(() => window.beltTable.state!.ship)));
    assert.equal(fleet.length, count);
    // Everybody at once, four orders each.
    const answers = await Promise.all(
      pages.map((p, i) =>
        p.evaluate(async (i) => {
          const { ship } = window.beltTable;
          return Promise.all([1, 2, 3, 4].map((n) => window.beltTable.order({ type: 'rename', ship, name: `P${i} v${n}` })));
        }, i),
      ),
    );
    assert(answers.flat().every((r) => r.ok), JSON.stringify(answers));
    const names = () => Promise.all(pages.map(ownShip));
    const wanted = pages.map((_, i) => `P${i} v4`);
    await until('The last name should stand', async () => String(await names()) === String(wanted));
    const applied = () => host.evaluate(() => window.beltTable.applied.map((a) => a.seat + ':' + a.id));
    const first = await applied();
    assert.equal(first.length, 4 * count);
    assert.equal(new Set(first).size, first.length);
    good(`${4 * count} orders from ${count} phones at once: each done once`);
    for (const p of pages.slice(1)) {
      const again = await p.evaluate(() => window.beltTable.repeat(3));
      assert.equal(again, 12);
      await p.evaluate((ship) => window.beltTable.forge({ type: 'rename', ship, name: 'Forged' }), await p.evaluate(() => window.beltTable.ship));
    }
    await wait(700);
    assert.deepEqual(await applied(), first, 'an old order is not done again');
    assert.deepEqual(await names(), wanted);
    good('old orders three times more in the wrong order, and a changed one under an old number: none done');
    // One phone falls asleep right after its order; the answer comes when it is back.
    const [, p] = pages;
    await p.evaluate(() => {
      const { ship } = window.beltTable;
      void window.beltTable.order({ type: 'rename', ship, name: 'Late' });
    });
    await leave(1);
    await wait(2500);
    await comeBack(1);
    await running();
    await until('The order should have come through', async () => (await ownShip(p)) === 'Late' && !(await state(p))!.pending);
    const last = await applied();
    assert.equal(last.length, first.length + 1);
    good('an order given just before leaving: done once');
    for (const q of pages) assert.deepEqual(await q.evaluate(() => window.beltTable.leaks), []);
    good('nobody has anything of the others in their copy');
  },
  async pause() {
    await tap(host, 'pause');
    await until('All should see the pause', async () => (await states()).every((s) => s.pause?.reason === 'host'));
    const at = await still(pages);
    for (const p of pages.slice(1)) {
      assert.equal(await key(p, 'resume').count(), 0, 'only the host can go on');
      assert.match(await p.locator('.hold h2').first().innerText(), /Kenneth paused the match/);
    }
    await shot('host-pause');
    good('one tap of the host: everybody stands still and reads who paused');
    for (const i of pages.keys()) {
      if (!i) continue;
      await leave(i);
      await until('The host should see who is missing', async () => (await state(host))?.pause?.waitingFor.includes(i));
      // Nobody can go on without somebody who is missing.
      const go = key(host, 'resume');
      if (await go.count()) await go.tap();
      await wait(600);
      assert.equal(await still(others(i), 700), at);
      await comeBack(i);
      await until('The hold for the missing phone should go and the pause should stay', async () => {
        const all = await states();
        return all.every((s) => s.link !== 'lost' && s.pause && s.pause.resumesIn === null && !s.pause.waitingFor.includes(i));
      });
      assert.equal((await state(host))!.pause!.reason, 'host');
      assert.equal(await still(pages, 1500), at, 'the pause of the host stays');
      good(`${NAMES[i]} went and came back: still paused at ${at}`);
    }
    await tap(host, 'resume');
    await until('A countdown should come first', async () => (await state(host))!.pause?.resumesIn != null, 4000);
    await shot('countdown');
    await running();
    assert.deepEqual(await opened(), pages.map(() => 0));
    good('Resume, countdown, everybody plays; no microphone opened');
  },
  async reload() {
    for (const i of [...pages.keys()].reverse()) {
      const p = pages[i];
      const before = (await state(p))!;
      await p.reload();
      const rest = others(i);
      await until(`Everybody should see that ${NAMES[i]} is gone`, async () =>
        (await states(rest)).every((s) => s.pause && s.pause.waitingFor.includes(i)),
      );
      const tick = await still(rest);
      // The page opens the game again by itself. The match is on the list.
      await p.locator('.bf .home').waitFor();
      await watch(p);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      if (i) await shot('rejoin', [p]);
      for (const q of i ? [p] : rest) {
        await tap(host, 'pair');
        await tap(q, 'pair');
        await exchangeCodes(host, q);
      }
      await until('All should be connected again', async () => {
        const all = await states();
        return all.every((s) => s && s.link === 'connected');
      });
      // A match from storage waits for everybody.
      for (const q of pages) if (await key(q, 'resume').count()) await tap(q, 'resume');
      await running();
      const after = (await states())[i];
      same(before, after, NAMES[i]);
      assert(after.tick >= tick - 20, `went back from ${tick} to ${after.tick}`);
      good(`${NAMES[i]}${i ? '' : ' (host)'} closed and opened the page, one code: same seat, ${tick} → ${after.tick}`);
    }
    assert.equal(new Set((await states()).map((s) => s.match)).size, 1);
  },
};
try {
  await seated();
  good(`${count} phones in one match with ${rivals} rivals, one pairing each`);
  await parts[part]();
  assert.deepEqual(errors, []);
  console.log(`PASS four ${part} ${engine}: ${checks} checks in ${((Date.now() - began) / 1000).toFixed(0)} s`);
} catch (e) {
  console.log(e instanceof Error ? e.stack : e);
  console.log('page errors', errors);
  for (const s of table) s.stop(false);
  await shot('failed');
  process.exitCode = 1;
} finally {
  for (const s of table) s.stop(false);
  await Promise.all(table.map((s) => s.browser.close().catch(() => {})));
  await server.close();
  process.exit();
}
