/**
 * One host and up to three guests on their own browsers, from the lobby to the match and through
 * everything that happens to phones on the way. Every part starts its own table:
 *   away    each phone in turn goes to another app and its browser really stops
 *   reload  each page is closed and opened again, the host's too, and pairs once more
 *   pause   the host pauses while guests come and go
 *   orders  orders sent twice, late, in the wrong order and at the same time
 *   again   leaving a match and coming back, and a second match, all with the same lobby
 *   blueprints  everybody's own blueprints: before the match, in it, without a link, after a reload and in the next one
 *   sound  a phone whose connection is really dead comes back by sound, to its seat, and the host's pause stays
 *   draft  the ship changes while somebody draws: nothing has to be reset, and work that is not applied stays
 *   afford  what the parts list says about every room is what this player really has
 */
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type { Page } from 'playwright-core';
import { NAMES, home, joinLobby, key, openBelt, phones, tap, type Seat } from './belt-foundry-party';
import { connectAir } from './sound-air';
import { exchangeCodes } from './wifi-pair';
import type { Command } from '../src/games/belt-foundry/shared';
import { grid, observe, pieces as onGrid, reveal } from './belt-foundry-input';
import { fingers } from './belt-foundry-touch';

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
/** In the part about sound all phones lie on one table. */
if (part === 'sound') await Promise.all(pages.map((p) => p.goto(origin)));
const air = part === 'sound' ? await connectAir(pages, { noise: 0.002 }) : undefined;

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
/** The match itself, which only the host has. */
const real = () => host.evaluate(() => window.beltTable.real().tick);
/** Nobody's clock moves. The host shows its last step once that is stored, so the phones may still have to catch up with it. */
async function still(of: Page[], ms = 900) {
  const at = of.includes(host) ? await real() : null;
  if (at !== null) await until('Everybody should see the last moment', async () => (await states(of)).every((s) => s.tick === at), 5000);
  const a = await states(of);
  await wait(ms);
  const b = await states(of);
  assert.deepEqual(b.map((s) => s.tick), a.map((s) => s.tick), 'time stands still for everybody');
  if (at !== null) assert.equal(await real(), at, 'the match itself stands still');
  return b[0].tick;
}
const shot = (name: string, of = pages) =>
  process.env.BELT_SHOTS
    ? Promise.all(of.map((p) => p.screenshot({ path: `${process.env.BELT_SHOTS}/${engine}-${part}-${name}-${NAMES[pages.indexOf(p)]}.png` })))
    : null;
const watch = (p: Page): Promise<unknown> => p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
/** What is on the grid, as it would be stored. */
const pieces = async (p: Page) => JSON.parse(JSON.stringify(await onGrid(p))) as Awaited<ReturnType<typeof onGrid>>;
const watchAll = async (p: Page) => {
  await watch(p);
  await observe(p);
};
async function seated(first?: () => Promise<void>) {
  for (const p of pages) {
    await p.addInitScript(() => {
      const { RTCPeerConnection } = window;
      window.wifiLinks = [];
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config?: RTCConfiguration) {
          super(config);
          window.wifiLinks.push(this);
        }
      };
    });
    // The room full of phones counts for itself who wants a microphone.
    if (air) continue;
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
  await first?.();
  await joinLobby(host, pages.slice(1));
  // Places go to whoever comes first.
  for (const [i, p] of pages.entries()) {
    await openBelt(p, i ? 'guest' : 'host');
    await watchAll(p);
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
      await watchAll(p);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      if (i) await shot('rejoin', [p]);
      for (const q of i ? [p] : rest) {
        for (const phone of [host, q]) await phone.locator('[data-mend=code]').tap();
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
  async again() {
    const lobby = () => Promise.all(pages.map((p) => p.evaluate(() => document.documentElement.hasAttribute('data-wifi-lobby'))));
    const [{ match }] = await states();
    // In and out three times, and once more while the last goodbye is still on its way.
    for (const [n, i] of [1, count - 1, 1, 1].entries()) {
      const p = pages[i];
      const [before] = await states([p]);
      await exit(p);
      await until(`Everybody should wait for ${NAMES[i]}`, async () => (await states(others(i))).every((s) => s.pause?.waitingFor.includes(i)));
      if (n < 3) await wait(500 * n);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      await together();
      same(before, (await states())[i], NAMES[i]);
    }
    good('guests left the match and took their seat again four times without any code');
    await exit(host);
    await tap(host, 'slots');
    await tap(host, 'slot:0');
    await together();
    assert.equal((await states())[0].match, match);
    good('the host too');
    for (const p of [...pages].reverse()) await exit(p);
    assert.deepEqual(await lobby(), pages.map(() => true), 'leaving a match does not end the lobby');
    for (const [i, p] of pages.entries()) {
      await tap(p, i ? 'guest' : 'host');
      await key(p, 'ready').waitFor();
    }
    await play();
    const next = (await states())[0].match;
    assert.notEqual(next, match);
    const saves = await Promise.all(pages.map((p) => p.evaluate(() => window.beltTable.saves())));
    saves.forEach((list, i) => {
      assert.deepEqual(list.map((s) => s.match).sort(), [match, next].sort(), NAMES[i]);
      assert(list.every((s) => s.mode === (i ? 'guest' : 'host')));
    });
    assert.deepEqual(await opened(), pages.map(() => 0));
    good('a second match with the same lobby and no code; both matches are on every phone');
  },
  async blueprints() {
    const before = await libraries();
    assert.deepEqual(before.map((l) => l.map((d) => d.name)), pages.map((_, i) => ['Solo ' + NAMES[i]]));
    good('blueprints made before any match are there in it');
    // Everybody at the same time, each with something else.
    const work = await Promise.all(
      pages.map(async (p, i) => {
        await tap(p, 'build');
        await corridors(p, i + 1);
        await keep(p, NAMES[i] + ' good');
        const right = await pieces(p);
        await tap(p, 'part:corridor');
        const f = await fingers(p);
        await tap(p, 'outGrid');
        await f.paint(await grid(p, -8 - i, -5), await grid(p, -7 - i, -5));
        await tap(p, 'clearTool');
        assert(await key(p, 'apply').isDisabled(), 'a loose piece cannot be built');
        await keep(p, NAMES[i] + ' bad');
        const wrong = await pieces(p);
        assert(wrong.length > right.length);
        // More work that nobody saves.
        await tap(p, 'undo');
        await corridors(p, 1);
        const draft = await pieces(p);
        await tap(p, 'leaveGrid');
        await tap(p, 'build');
        assert.deepEqual(await pieces(p), draft, 'the draft is still there');
        return { right, wrong, draft };
      }),
    );
    const plain = (list: readonly { type: string; x: number; y: number; rot: number }[]) => list.map(({ type, x, y, rot }) => ({ type, x, y, rot }));
    const check = async (extra: string[]) => {
      const all = await libraries();
      all.forEach((list, i) => {
        const me = NAMES[i];
        assert.deepEqual(list.map((d) => d.name).sort(), ['Solo ' + me, me + ' good', me + ' bad', ...(extra.length ? [me + extra[0]] : [])].sort());
        assert.deepEqual(plain(list.find((d) => d.name === me + ' good')!.pieces), plain(work[i].right));
        assert.deepEqual(plain(list.find((d) => d.name === me + ' bad')!.pieces), plain(work[i].wrong));
        assert.deepEqual(list.find((d) => d.name === 'Solo ' + me), before[i][0]);
      });
      return all;
    };
    await check([]);
    await shot('builder');
    good('host and guests saved one that can be built and one that cannot; unsaved work stayed beside them');
    // The host's phone sleeps. Saving needs nobody.
    await leave(0);
    await until('The guests should be waiting', async () => (await states(others(0))).every((s) => s.pause));
    await Promise.all(pages.slice(1).map((p, i) => keep(p, NAMES[i + 1] + ' alone')));
    await comeBack(0);
    await keep(host, NAMES[0] + ' alone');
    await running();
    const full = await check([' alone']);
    good('saved while the link to the host was down');
    // Nothing of it on any other phone, in what it shows, stores or was sent.
    for (const [i, p] of pages.entries()) {
      const text = await p.evaluate(() => window.beltTable.everything());
      for (const other of NAMES.slice(0, count))
        if (other !== NAMES[i]) for (const tail of ['good', 'bad', 'alone']) assert(!text.includes(`${other} ${tail}`), `${NAMES[i]} has a blueprint of ${other}`);
      assert(text.includes(NAMES[i] + ' good'));
    }
    good('no phone knows a blueprint of somebody else');
    await Promise.all(pages.map((p) => p.reload()));
    for (const p of pages) {
      await p.locator('.bf .home').waitFor();
      await watchAll(p);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
    }
    for (const q of pages.slice(1)) {
      for (const phone of [host, q]) await phone.locator('[data-mend=code]').tap();
      await exchangeCodes(host, q);
    }
    await together();
    assert.deepEqual(await libraries(), full, 'exactly the same after a reload');
    for (const [i, p] of pages.entries()) {
      await tap(p, 'build');
      assert.deepEqual(await pieces(p), work[i].draft, 'unsaved work too');
    }
    good('all four pages closed and opened: same seats, same blueprints, same unsaved work');
    await Promise.all(
      pages.map(async (p, i) => {
        await take(p, NAMES[i] + ' bad');
        assert.deepEqual(plain(await pieces(p)), plain(work[i].wrong));
        assert(await key(p, 'apply').isDisabled());
        await take(p, NAMES[i] + ' good');
        assert.deepEqual(plain(await pieces(p)), plain(work[i].right));
        await tap(p, 'apply');
        await p.locator('.workshop').waitFor({ state: 'hidden' });
      }),
    );
    await until('The host should have done one refit for each', async () => {
      const done = await host.evaluate(() => window.beltTable.applied.filter((a) => a.type === 'refit' && a.ok).map((a) => a.seat));
      return String(done.sort()) === String(pages.map((_, i) => i));
    });
    good('the wrong one cannot be applied; each good one was built by exactly one order at the host');
    for (const p of [...pages].reverse()) await exit(p);
    for (const [i, p] of pages.entries()) {
      await tap(p, i ? 'guest' : 'host');
      await key(p, 'ready').waitFor();
    }
    await play();
    assert.deepEqual(await libraries(), full);
    await Promise.all(
      pages.map(async (p, i) => {
        await tap(p, 'build');
        await take(p, NAMES[i] + ' good');
        assert.deepEqual(plain(await pieces(p)), plain(work[i].right));
        assert(!(await key(p, 'apply').isDisabled()));
      }),
    );
    await shot('next-match');
    good('the same blueprints in the next match, ready to build');
  },
  async draft() {
    const says = (p: Page) => p.locator('.drawing output').innerText();
    const stored = (p: Page) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('belt-foundry.plan.2.')));
    const live = (p: Page) =>
      p.evaluate(() => {
        const s = window.watchBelt.ship!;
        return { rooms: Object.keys(s.modules).map(Number), plans: Object.entries(s.ghosts).map(([id, g]) => ({ id: +id, type: g.type })) };
      });
    const planned = (p: Page, type: string, on = true) =>
      until(`${type} should ${on ? '' : 'not '}be planned`, async () => (await live(p)).plans.some((g) => g.type === type) === on);
    const lay = async (p: Page, type: string) => {
      await reveal(p, 'category:Industry');
      await tap(p, 'part:' + type);
      await tap(p, 'place');
    };
    const edit = async (p: Page) => {
      if (!(await key(p, 'build').count())) await tap(p, 'construction');
      await tap(p, 'build');
      await p.locator('.drydock canvas').waitFor();
    };
    const order = (p: Page, command: Command) => p.evaluate((c) => window.beltTable.order(c), command);
    /** Every room that the ship has or gets is on the grid once, under its number, and nothing else has one. */
    const whole = async (p: Page, extra: string[]) => {
      const list = await until('The grid should show the ship as it is', async () => {
        const [list, now] = [await onGrid(p), await live(p)];
        const numbers = list.flatMap((m) => m.id ?? []).sort((a, b) => a - b);
        return String(numbers) === String([...now.rooms, ...now.plans.map((g) => g.id)].sort((a, b) => a - b)) && list;
      });
      assert.deepEqual(list.filter((m) => m.id === undefined).map((m) => m.type), extra);
      assert.doesNotMatch(await says(p), /changed|reset/i);
    };
    await Promise.all(
      pages.map(async (p, i) => {
        const ship = await p.evaluate(() => window.beltTable.ship);
        // A room that takes a while: the bots bring what there is, the rest is missing.
        await edit(p);
        await lay(p, 'fab3');
        await tap(p, 'apply');
        await p.locator('.workshop').waitFor({ state: 'hidden' });
        await planned(p, 'fab3');
        // Only a look. In 0.15.0 this left a draft that no longer fitted after the next line.
        await edit(p);
        await tap(p, 'leaveGrid');
        assert.deepEqual(await stored(p), []);
        assert((await order(p, { type: 'cancelRefit', ship })).ok);
        await planned(p, 'fab3', false);
        await edit(p);
        await whole(p, []);
        good(`${NAMES[i]} looked at the ship, the plan was cancelled, and there is nothing to reset`);
        // The same while the builder is open and there is work in it.
        await lay(p, 'fab3');
        await tap(p, 'apply');
        await p.locator('.workshop').waitFor({ state: 'hidden' });
        await planned(p, 'fab3');
        await edit(p);
        await lay(p, 'fab1');
        await whole(p, ['fab1']);
        assert((await order(p, { type: 'cancelRefit', ship })).ok);
        await planned(p, 'fab3', false);
        await whole(p, ['fab1']);
        assert(await key(p, 'apply').isEnabled());
        good(`${NAMES[i]} drew while the ship changed: the ship is up to date, the work is still there and can be applied`);
        await tap(p, 'leaveGrid');
        // A draft as 0.15.0 kept it, made on a ship with one more room.
        await p.evaluate(() => {
          const k = Object.keys(localStorage).find((k) => k.startsWith('belt-foundry.plan.2.'))!;
          const d = JSON.parse(localStorage.getItem(k)!);
          const extra = { type: 'radar', x: 20, y: 20, rot: 0, id: 99999 };
          localStorage.setItem(k, JSON.stringify({ ...d, pieces: [...d.pieces, extra], original: [...d.original, extra] }));
        });
      }),
    );
    // Everybody closes the game and comes back.
    await Promise.all(pages.map((p) => p.reload()));
    for (const p of pages) {
      await p.locator('.bf .home').waitFor();
      await watchAll(p);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
    }
    for (const q of pages.slice(1)) {
      for (const phone of [host, q]) await phone.locator('[data-mend=code]').tap();
      await exchangeCodes(host, q);
    }
    await together();
    await Promise.all(
      pages.map(async (p, i) => {
        await edit(p);
        await whole(p, ['fab1']);
        // Nothing to undo after a reload, so the way out is on the screen.
        await key(p, 'resetPlan').waitFor();
        await shot('restored', [p]);
        const before = await live(p);
        await tap(p, 'apply');
        await p.locator('.workshop').waitFor({ state: 'hidden' });
        await until('The room should be there or planned', async () => {
          const now = await live(p);
          return now.rooms.length + now.plans.length === before.rooms.length + before.plans.length + 1;
        });
        const now = await live(p);
        for (const id of [...before.rooms, ...before.plans.map((g) => g.id)]) assert(now.rooms.includes(id) || now.plans.some((g) => g.id === id), `room ${id}`);
        assert.deepEqual(await stored(p), []);
        // What the host really has.
        const { state: match } = await host.evaluate(() => window.beltTable.real());
        const hull = (JSON.parse(match) as { hulls: { owner: number; parts: { id: number }[]; ghosts: { id: number }[] }[] }).hulls.find((h) => h.owner === i && h.parts.length)!;
        const ids = [...hull.parts, ...hull.ghosts].map((m) => m.id);
        assert.equal(new Set(ids).size, ids.length);
        assert.deepEqual(ids.sort((a, b) => a - b), [...now.rooms, ...now.plans.map((g) => g.id)].sort((a, b) => a - b));
        good(`${NAMES[i]} came back to the draft from before, applied it, and every room kept its number`);
        // Reset without a detour.
        await edit(p);
        await lay(p, 'fab1');
        await tap(p, 'leaveGrid');
        await edit(p);
        await tap(p, 'resetPlan');
        await tap(p, 'yes');
        await whole(p, []);
        assert.deepEqual(await stored(p), []);
        await key(p, 'undo').waitFor();
      }),
    );
    good('Reset is on the screen when nothing can be undone');
  },
  async afford() {
    // Read from the page, and worked out here from what the player has.
    const list = (p: Page) =>
      p.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll<HTMLElement>('.drydock .partrow')].map((row) => {
            const b = row.querySelector<HTMLElement>('[data-part]')!;
            const count = (word: string) => {
              const text = new RegExp(word + ' ([^.]*)').exec(b.ariaLabel!)?.[1] ?? '';
              return Object.fromEntries(text ? text.split(', ').map((t) => [t.slice(t.indexOf(' ') + 1), parseInt(t)]) : []);
            };
            return [b.dataset.part!, { grey: row.classList.contains('short'), missing: count('Missing'), bring: count('Bring') }];
          }),
        ),
      );
    const wanted = (p: Page) => p.evaluate(() => window.beltTable.affordable(window.watchBelt.pieces));
    const agree = async (what: string) => {
      const seen = await Promise.all(
        pages.map(async (p) => {
          await until(what, async () => JSON.stringify(await list(p)) === JSON.stringify(await wanted(p)), 5000).catch(async (e) => {
            assert.deepEqual(await list(p), await wanted(p), what);
            throw e;
          });
          return list(p);
        }),
      );
      return seen;
    };
    const unfold = async (p: Page) => {
      for (;;) {
        const shut = p.locator('.drydock .branch[aria-expanded=false]').first();
        if (!(await shut.count())) return;
        await shut.evaluate((e) => (e as HTMLElement).click());
      }
    };
    for (const p of pages) {
      await tap(p, 'build');
      await unfold(p);
    }
    const first = await agree('At the start');
    const n = Object.keys(first[0]).length;
    const grey = Object.values(first[0]).filter((r) => r.grey).length;
    assert(n > 20 && grey > 0 && grey < n);
    await shot('afford-start');
    good(`${n} parts, ${grey} of them grey: each says exactly what is missing, on every phone`);
    // Two rooms that each could be paid alone, but not together.
    const [guest] = pages.slice(1);
    const cheap = await guest.evaluate(() => window.beltTable.pair());
    for (const t of cheap) assert(!first[1][t].grey, t);
    await key(guest, 'part:' + cheap[0]).scrollIntoViewIfNeeded();
    await tap(guest, 'part:' + cheap[0]);
    await tap(guest, 'place');
    const [same, less] = await agree('With one room on the grid');
    assert.deepEqual(same, first[0], 'what a guest plans changes nothing for the host');
    assert(less[cheap[1]].grey, `${cheap[1]} cannot be paid on top of ${cheap[0]}`);
    await key(guest, 'part:' + cheap[1]).scrollIntoViewIfNeeded();
    await shot('afford-planned', [guest]);
    good(`${cheap.join(' and ')} could be paid one at a time; with the first on the grid the second turns grey`);
    await tap(guest, 'undo');
    assert.deepEqual((await agree('After undo'))[1], first[1]);
    // The stock changes while the list is open.
    for (const [i, p] of pages.entries()) {
      const answer = await p.evaluate((n) => {
        const { order, ship } = window.beltTable;
        return order({ type: 'jettison', ship, goods: { steel: n } });
      }, 25 + i);
      assert(answer.ok, JSON.stringify(answer));
    }
    const later = await agree('After steel left the ship');
    assert.notDeepEqual(later[0], later[1], 'both have another number of steel');
    assert(Object.values(later[1]).filter((r) => r.grey).length > grey);
    await shot('afford-less');
    good('steel left both ships while the list was open: every number followed, each phone its own');
    // Building something that lacks parts is allowed. It waits, and the host says so.
    const dear = Object.entries(later[1]).find(([t, r]) => r.grey && t.startsWith('storage'))?.[0] ?? Object.entries(later[1]).find(([, r]) => r.grey)![0];
    await key(guest, 'part:' + dear).scrollIntoViewIfNeeded();
    await tap(guest, 'part:' + dear);
    await tap(guest, 'place');
    assert.match(await key(guest, 'materials').innerText(), /\d+ missing/);
    await tap(guest, 'apply');
    await guest.locator('.workshop').waitFor({ state: 'hidden' });
    await guest.waitForFunction(() => Object.keys(window.watchBelt.ship!.ghosts).length === 1);
    const done = await host.evaluate(() => window.beltTable.applied.filter((a) => a.type === 'refit'));
    assert.deepEqual(done.map((a) => [a.seat, a.ok]), [[1, true]]);
    await shot('afford-waiting', [guest]);
    good(`${dear} without enough parts: one order, accepted, and the room waits for its parts`);
  },
  async sound() {
    const room = air!;
    const asked = () => pages.map((p) => room.asked(p));
    const card = (p: Page) => p.locator('.mend:not([hidden])');
    const says = (p: Page) => card(p).innerText({ timeout: 2000 }).catch(() => '');
    const i = 1;
    const guest = pages[i];
    const [me, him] = [NAMES[0], NAMES[i]];
    assert.deepEqual(asked(), pages.map(() => 0), 'nobody was asked for a microphone so far');
    // The first time. Nothing opens before both players said yes.
    let before = (await state(guest))!;
    await guest.reload();
    await guest.locator('.bf .home').waitFor();
    await watchAll(guest);
    await tap(guest, 'slots');
    await tap(guest, 'slot:0');
    for (const [p, name] of [[host, him], [guest, me]] as const) {
      await card(p).waitFor();
      assert.match(await says(p), new RegExp('Lost the connection to ' + name));
    }
    await wait(1200);
    await shot('ask', [host, guest]);
    assert.deepEqual(asked(), pages.map(() => 0), 'a question comes first');
    let since = Date.now();
    await host.locator('[data-mend=allow]').tap();
    await until('The host should be listening', async () => /Microphone on/.test(await says(host)));
    await shot('first', [host, guest]);
    await guest.locator('[data-mend=allow]').tap();
    await until('Both should be linked again', async () => (await states()).every((s) => s?.link === 'connected'), 45000);
    const first = Date.now() - since;
    await together();
    same(before, (await state(guest))!, him);
    assert(asked().every((n, k) => k === 0 || k === i || !n), 'phones that are not involved stay out of it');
    good(`${him} reloaded: both read whom to hold their phone next to, one yes each, same seat after ${(first / 1000).toFixed(1)} s, no code`);

    // The host pauses on purpose. Then the guest is in another app until the connection is dead.
    await tap(host, 'pause');
    await until('All should see the pause', async () => (await states()).every((s) => s.pause?.reason === 'host'));
    const at = await still(pages);
    before = (await state(guest))!;
    let count = asked();
    await leave(i);
    const away = Date.now();
    await until('The host should offer to look for the lost phone', async () => new RegExp(him).test(await says(host)), 110000);
    const offered = Date.now() - away;
    await shot('host-waits', [host]);
    assert.equal(asked()[i], count[i], 'a phone in another app cannot use its microphone');
    // A deliberate pause does not hide that somebody is missing, and nobody can go on without them.
    assert.equal(await still(others(i)), at);
    since = Date.now();
    // A phone also takes the network away from an app it stops, so the old connection cannot wake up.
    table[i].stop(false);
    await guest.evaluate(() => window.wifiLinks.forEach((link) => link.close()));
    await visible(guest, true);
    if (process.argv.includes('--log'))
      void (async () => {
        const seen = ['', ''];
        for (let n = 0; n < 200; n++, await wait(200))
          for (const [k, p] of [host, guest].entries()) {
            const line = (await says(p)).replace(/\s+/g, ' ') + ' / ' + (await p.evaluate(() => window.wifiLinks.map((l) => l.connectionState + ',' + l.iceConnectionState).join(' ') + ' ' + JSON.stringify(window.beltTable.state?.link)));
            if (line !== seen[k]) console.log(`    ${((Date.now() - since) / 1000).toFixed(1)} s ${NAMES[k]}: ${(seen[k] = line)}`);
          }
      })().catch(() => {});
    await until('The guest should read what to do', async () => new RegExp(me).test(await says(guest)), 30000);
    const told = Date.now() - since;
    await shot('found', [host, guest]);
    const texts = new Set<string>();
    await until('Both should be linked again without a tap', async () => {
      texts.add((await says(guest)).replace(/\s+/g, ' '));
      return (await states()).every((s) => s?.link === 'connected');
    }, 60000);
    const back = Date.now() - since;
    same(before, (await state(guest))!, him);
    assert.equal(await guest.locator('dialog[open]').count() + (await host.locator('dialog[open]').count()), 0, 'no code was needed');
    await wait(1700);
    const now = await states();
    assert(now.every((s) => s.pause?.reason === 'host' && s.pause.resumesIn === null), JSON.stringify(now.map((s) => s.pause)));
    assert.equal(await still(pages, 1800), at, 'the pause of the host stays until the host ends it');
    assert.equal(await card(guest).count() + (await card(host).count()), 0, 'the card is gone');
    await shot('still-paused', [host, guest]);
    good(`${him} was away and the connection gone, ${me} was told after ${(offered / 1000).toFixed(0)} s; ${him} came back: card after ${(told / 1000).toFixed(1)} s, seat after ${(back / 1000).toFixed(1)} s without a tap; still paused by ${me} at ${at}`);
    console.log('    ' + [...texts].join(' | '));
    await tap(host, 'resume');
    await until('A countdown should come first', async () => (await state(host))!.pause?.resumesIn != null, 4000);
    await running();
    good('Resume by the host, countdown, everybody plays');

    // A short absence. The connection lives, so nobody listens.
    count = asked();
    await leave(i);
    await wait(3000);
    await comeBack(i);
    await running();
    assert.deepEqual(asked(), count, 'a healthy connection needs no microphone');
    good('a short look into another app: nobody opened a microphone');

    // The microphone is refused on the guest. It says so and offers the code, and stops asking.
    await room.microphone(guest, 'denied');
    before = (await state(guest))!;
    await guest.evaluate(() => window.wifiLinks.forEach((link) => link.close()));
    await until('The guest should offer another way', async () => /code/i.test(await says(guest)) && /microphone/i.test(await says(guest)), 40000);
    await wait(4000);
    count = asked();
    await shot('denied', [host, guest]);
    const words = (await says(guest)).replace(/\s+/g, ' ');
    await wait(6000);
    assert(asked()[i] - count[i] <= 1, 'it does not go on asking');
    for (const p of [host, guest]) await p.locator('[data-mend=code]').tap({ timeout: 25000 });
    await exchangeCodes(host, guest);
    await until('Both should be linked again', async () => (await states()).every((s) => s?.link === 'connected'), 30000);
    await together();
    same(before, (await state(guest))!, him);
    good(`microphone refused: “${words}”, one code, same seat`);
    assert((await Promise.all(pages.map((p) => room.open(p)))).every((n) => !n), 'every microphone is closed');
    good('all microphones are closed again');
  },
};
/** Leaves the match over its menu, back to the title. */
async function exit(p: Page) {
  if (await p.locator('.drydock').count()) await tap(p, 'leaveGrid');
  await tap(p, 'menu');
  await tap(p, 'exit');
  await key(p, 'slots').waitFor();
}
/** Connected again. Whoever is asked agrees to go on. */
async function together() {
  await until('All should be connected again', async () => (await states()).every((s) => s && s.link === 'connected'));
  for (const q of pages) if (await key(q, 'resume').count()) await tap(q, 'resume');
  await running();
}
const libraries = () =>
  Promise.all(
    pages.map((p) =>
      p.evaluate(async (path) => ((await import(path)) as typeof import('../src/games/belt-foundry/ui/designs')).designs(), '/src/games/belt-foundry/ui/designs.ts'),
    ),
  );
async function corridors(p: Page, n: number) {
  await reveal(p, 'category:Structure');
  await tap(p, 'part:corridor');
  for (let i = 0; i < n; i++) {
    if (!(await key(p, 'place').count())) await tap(p, 'part:corridor');
    await tap(p, 'place');
  }
  if (await key(p, 'clearTool').count()) await tap(p, 'clearTool');
}
/** Saves what is on the grid under a name. */
async function keep(p: Page, name: string) {
  await tap(p, 'designs');
  await p.locator('input[name=designName]').fill(name);
  await tap(p, 'saveNew');
  await p.locator('.sheet').waitFor({ state: 'hidden' });
}
/** Puts a saved one on the grid. */
async function take(p: Page, name: string) {
  await tap(p, 'designs');
  await p.locator(`[aria-label="Open ${name}"]`).tap();
  await p.locator('.sheet').waitFor({ state: 'hidden' });
}
/** Everybody makes one in the title menu, before there is a lobby, without a network. */
async function solo() {
  await Promise.all(
    pages.map(async (p, i) => {
      await openBelt(p);
      await observe(p);
      await tap(p, 'workshop');
      await tap(p, 'newDesign');
      await p.locator('.drydock canvas').waitFor();
      await p.context().setOffline(true);
      await corridors(p, i + 1);
      await tap(p, 'apply');
      await p.locator('input[name=designName]').fill('Solo ' + NAMES[i]);
      await tap(p, 'saveDesign');
      await p.locator('.sheet').waitFor({ state: 'hidden' });
      await tap(p, 'leaveGrid');
      await p.locator(`[aria-label="Open Solo ${NAMES[i]}"]`).waitFor();
      await p.context().setOffline(false);
      await tap(p, 'home');
      await p.locator('.lib-back').tap();
      await p.locator('.lib-lobby').waitFor();
    }),
  );
}
try {
  await seated(part === 'blueprints' ? solo : undefined);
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
