/**
 * Everybody closes the game completely and opens it again: the browser of every phone really ends, and a
 * new one starts with the same storage. From the game picker over Resume to the same match, seat and tick.
 *   --phones=1   a solo game with rivals. Without it a host and three guests.
 *   --webkit     Safari's engine
 *   --colony     a colony match
 * What the host has afterwards is compared with a match that nobody ever stopped, played here with the
 * same orders at the same ticks.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { createServer } from 'vite';
import { RECIPES, canonical, type Command, type Envelope, type Good, type MadeGood, type Stock } from '../src/games/belt-foundry/shared';
import { problems } from '../src/games/belt-foundry/core/audit';
import { perform } from '../src/games/belt-foundry/core/orders';
import type { State } from '../src/games/belt-foundry/core/state';
import { step } from '../src/games/belt-foundry/core/step';
import { reveal } from './belt-foundry-input';
import { NAMES, home, joinLobby, key, openBelt, phones, tap, type Seat } from './belt-foundry-party';
import { colonyGame } from './belt-foundry-play';
import { exchangeCodes } from './wifi-pair';

const engine = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
const count = Number(process.argv.find((a) => a.startsWith('--phones='))?.slice(9) ?? 4);
const mode = process.argv.includes('--colony') ? 'colony' : 'warp';
const RIVALS = 2;
/** What a first fabricator makes, and what one batch of it takes. */
const DISHES: Record<string, Stock> = Object.fromEntries(
  Object.entries(RECIPES).flatMap(([good, r]) => (r.tier === 1 ? [[good, r.inputs]] : [])),
);
const errors: string[] = [];
const began = Date.now();
let checks = 0;
const good = (what: string) => {
  checks++;
  console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const server = await (
  await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, plugins: mode === 'colony' ? [colonyGame()] : [], logLevel: 'error' })
).listen();
const origin = server.resolvedUrls!.local[0];
const homes = await Promise.all(NAMES.slice(0, count).map((n) => mkdtemp(join(tmpdir(), `belt-${n}-`))));
let table: Seat[] = [];
let pages: Page[] = [];
let host!: Page;
const power = async () => {
  table = await phones(count, errors, Array(count).fill(engine), undefined, homes);
  pages = table.map((s) => s.page);
  [host] = pages;
};
const watch = (p: Page): Promise<unknown> => p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
const states = () => Promise.all(pages.map((p) => p.evaluate(() => window.beltTable.state!)));
const real = () => host.evaluate(() => window.beltTable.real());
const each = <T>(work: (p: Page, i: number) => Promise<T>) => Promise.all(pages.map(work));
const shot = (name: string) =>
  process.env.BELT_SHOTS ? each((p, i) => p.screenshot({ path: `${process.env.BELT_SHOTS}/${engine}-resume${count}-${name}-${NAMES[i]}.png` })) : null;
async function until<T>(what: string, look: () => Promise<T | false | null | undefined>, limit = 20000): Promise<T> {
  for (const end = Date.now() + limit; ; await wait(100)) {
    const got = await look();
    if (got) return got;
    if (Date.now() > end) throw Error(`${what}, but: ${(await states().catch(String)) && JSON.stringify(await states().catch(String))}`);
  }
}
const running = () =>
  until('Everybody should be playing', async () => {
    const a = await states();
    if (a.some((s) => !s || s.pause)) return false;
    await wait(400);
    return (await states()).every((s, i) => s && !s.pause && s.tick > a[i].tick);
  });
/** The host stops the match. Everybody has the same tick then. */
async function pause() {
  await tap(host, 'pause');
  return until('All should see the pause at one tick', async () => {
    const all = await states();
    const now = await real();
    return all.every((s) => s.pause && s.tick === now.tick) && now;
  });
}
async function resume() {
  for (const p of pages) if (await key(p, 'resume').count()) await tap(p, 'resume');
  await running();
}
const ship = (p: Page) => p.evaluate(() => window.beltTable.ship);
const order = async (p: Page, command: Command) => {
  const receipt = await p.evaluate((c) => window.beltTable.order(c), command);
  return receipt;
};
const must = async (p: Page, command: Command) => {
  const receipt = await order(p, command);
  assert(receipt.ok, `${command.type}: ${JSON.stringify(receipt)}`);
};
/** Adds a room to the ship the way a player does. */
async function build(p: Page, group: string, part: string) {
  await tap(p, 'build');
  await reveal(p, 'category:' + group);
  await tap(p, 'part:' + part);
  await tap(p, 'place');
  await tap(p, 'apply');
  await p.locator('.drydock').waitFor({ state: 'hidden' });
}

/** Every order the host has carried out since `start`, with its tick. */
interface Order {
  tick: number;
  seat: number;
  command: Command;
  id: string;
  ok: boolean;
}
let start = '';
const log: Order[] = [];
let taken = 0;
async function collect() {
  const list = await host.evaluate((from) => window.beltTable.applied.slice(from), taken);
  taken += list.length;
  log.push(...list);
}
/** The same match, played here from `start` in one go. */
function straight(end: number): State {
  const state = JSON.parse(start) as State;
  let i = 0;
  const orders = () => {
    for (; log[i]?.tick === state.tick; i++) assert.equal(perform(state, log[i].seat, log[i].command).ok, log[i].ok, log[i].command.type);
  };
  for (orders(); state.tick < end; orders()) step(state);
  assert.equal(i, log.length, 'every order has its place');
  return state;
}
/** Where two matches differ first, in words. */
function difference(a: unknown, b: unknown, at = 'match'): string {
  if (canonical(a) === canonical(b)) return '';
  if (a && b && typeof a === 'object' && typeof b === 'object')
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = difference(Reflect.get(a, k), Reflect.get(b, k), `${at}.${k}`);
      if (found) return found;
    }
  return `${at}: ${JSON.stringify(a)?.slice(0, 80)} and ${JSON.stringify(b)?.slice(0, 80)}`;
}
const same = (a: State, b: State, what: string) => assert.equal(difference(a, b), '', what);

/** What is under way in a match, by player. */
function busy(state: State) {
  return state.corps.map((c) => {
    const hulls = state.hulls.filter((h) => h.owner === c.seat);
    return {
      name: c.name,
      batches: hulls.flatMap((h) => h.parts).filter((p) => p.fab?.left).length,
      building: hulls.reduce((n, h) => n + h.ghosts.length, 0),
      working: c.bots.filter((b) => b.job).length,
      carrying: c.bots.filter((b) => b.n || b.packet).length,
      legs: hulls.reduce((n, h) => n + h.route.length, 0),
      deliveries: c.transfers.length,
      thinking: !!c.mind,
    };
  });
}

/** Opens a saved match by its name on the list. */
async function choosePhone(p: Page, title: string) {
  await p.goto(origin);
  await p.locator('.lib-lobby').waitFor();
  await openBelt(p);
  await watch(p);
  await tap(p, 'slots');
  await p.locator('.save .row').first().waitFor();
  const names = await p.locator('.save .row > span:first-child').evaluateAll((all) => all.map((e) => e.firstChild!.textContent!.split(' · ')[0]));
  assert.deepEqual([...names].sort(), [...new Set(names)].sort(), 'no two saves have the same name');
  return { names, open: () => p.locator('.save .row').filter({ hasText: title }).tap() };
}
async function rename(p: Page, from: string, to: string) {
  await p.locator('.save').filter({ hasText: from }).locator('[data-do^=renameSlot]').tap();
  await p.locator('.ask input').fill(to);
  await tap(p, 'yes');
  await p.locator('.save .row').filter({ hasText: to }).waitFor();
}
/** The phones find each other again. The host has the match open first. */
async function gather() {
  for (const guest of pages.slice(1)) {
    for (const p of [host, guest]) await p.locator('[data-mend=code]').tap();
    await exchangeCodes(host, guest);
  }
  await until('Everybody should be connected', async () => (await states()).every((s) => s && ['none', 'connected'].includes(s.link)));
}

try {
  await power();
  await each((p, i) => home(p, origin, NAMES[i]));
  // A match of their own on every phone, which nobody touches again.
  const quiet = await each(async (p) => {
    await openBelt(p, 'solo');
    await watch(p);
    await tap(p, 'rivals:0');
    await tap(p, 'start');
    await p.locator('canvas[data-surface=map]').waitFor();
    await p.waitForFunction(() => window.beltTable.state && window.beltTable.state.tick > 5);
    await tap(p, 'menu');
    await tap(p, 'exit');
    await tap(p, 'slots');
    await rename(p, 'Match 1', 'Quiet game');
    const [{ match }] = await p.evaluate(() => window.beltTable.saves());
    const row = await p.evaluate((m) => window.beltTable.kept(m), match);
    await tap(p, 'back');
    await p.locator('.lib-back').tap();
    await p.locator('.lib-lobby').waitFor();
    return { match, row };
  });
  good('a solo match of their own on every phone, with a name');

  if (count > 1) await joinLobby(host, pages.slice(1));
  for (const [i, p] of pages.entries()) {
    await openBelt(p, count === 1 ? 'solo' : i ? 'guest' : 'host');
    await watch(p);
    if (count > 1) await key(p, 'ready').waitFor();
  }
  if (count > 1) for (const p of pages) await tap(p, 'ready');
  // A map with everything for steel next to every home.
  await host.locator('input[name=seed]').fill('2');
  await tap(host, 'rivals:' + RIVALS);
  await host.locator('[data-do=start]:enabled').waitFor();
  await tap(host, 'start');
  await each((p) => p.locator('canvas[data-surface=map]').waitFor());
  await running();
  start = (await pause()).state;
  assert.equal(!!(JSON.parse(start) as State).colony, mode === 'colony');
  taken = await host.evaluate(() => window.beltTable.applied.length);
  const { match } = (await states())[0];
  await resume();

  // A busy match. The host trades at the depot, the others mine.
  await each((p) => build(p, 'Industry', 'fab1'));
  const skip = (n: number) => host.evaluate((n) => window.beltTable.skip(n), n);
  const now = async () => JSON.parse((await real()).state) as State;
  const by = async (what: string, limit: number, done: (s: State) => boolean, pace = 50) => {
    for (let n = 0; ; n += pace) {
      const s = await now();
      if (done(s)) return s;
      if (n >= limit) throw Error(`${what} took more than ${limit} ticks: ${JSON.stringify(busy(s))}`);
      await skip(pace);
    }
  };
  const mine = (s: State, i: number) => s.hulls.find((h) => h.owner === i)!;
  const fab = (s: State, i: number) => mine(s, i).parts.find((p) => p.type === 'fab1');
  const humans = pages.map((_, i) => i);
  let s = await by('Fabricators', 1500, (s) => humans.every((i) => fab(s, i)));
  const ids = await each(ship);
  // The depot that the host's ship goes to for what it buys.
  const near = await host.evaluate(() => {
    const { map, ships } = window.beltTable.view;
    const own = Object.values(ships).find((s) => s.own)!;
    const gaps = map.stations.map((s) => Math.hypot(s.x - own.x, s.y - own.y) - s.radius);
    return gaps.indexOf(Math.min(...gaps));
  });
  await each(async (p, i) => {
    const to = { ship: ids[i], module: fab(s, i)!.id };
    if (!i) {
      await must(p, { type: 'visitDepot', ship: ids[0], station: null, queue: false });
      // Another map, another market. It takes what somebody sells enough of.
      for (const [good, wants] of Object.entries(DISHES)) {
        for (const [ore, n] of Object.entries(wants)) await order(p, { type: 'placeOrder', kind: 'market', side: 'buy', good: ore as Good, station: near, qty: n * 6, limit: null, stop: null, maxSpend: null });
        // With what a freighter brings.
        const got = await p.evaluate((near) => {
          const { depot, freight = {} } = window.beltTable.view.me;
          const sum = { ...depot.stations[near].stock };
          for (const { good, qty, ready } of Object.values(freight)) if (!ready) sum[good] = (sum[good] ?? 0) + qty;
          return sum;
        }, near);
        if (!Object.entries(wants).every(([ore, n]) => (got[ore as Good] ?? 0) >= n * 3)) continue;
        await must(p, { type: 'setRecipe', ...to, good: good as MadeGood, limit: null });
        break;
      }
    } else {
      const rock = await p.evaluate(() => {
        const view = window.beltTable.view;
        const own = Object.values(view.ships).find((s) => s.own)!;
        return +Object.entries(view.rocks).sort(([, a], [, b]) => Math.hypot(a.x - own.x, a.y - own.y) - a.radius - Math.hypot(b.x - own.x, b.y - own.y) + b.radius)[0][0];
      });
      await must(p, { type: 'mine', ship: ids[i], rock, queue: false });
      await must(p, { type: 'visitDepot', ship: ids[i], station: null, queue: true });
    }
    // An order that nobody fills stays open.
    await must(p, { type: 'placeOrder', kind: 'limit', side: 'buy', good: 'core', station: 0, qty: 1, limit: 100 + i, stop: null, maxSpend: null });
  });
  await by('The way to the depot', 9000, (s) => !mine(s, 0).route.length, 150);
  await by('The freighter', 1500, (s) => s.freight.trips.every((t) => t.landed || t.loads.every((l) => l.owner)), 50);
  const bought = await host.evaluate((near) => window.beltTable.view.me.depot.stations[near].stock, near);
  await must(host, { type: 'transfer', from: 'depot', to: ids[0], goods: bought });
  // Whatever each of the others dug up, their fabricator makes something of it.
  const cooks = new Set<number>();
  for (let n = 0; cooks.size < count - 1 && n < 60; n++) {
    s = await now();
    await each(async (p, i) => {
      if (!i || cooks.has(i)) return;
      const has = await p.evaluate(() => Object.values(window.beltTable.view.ships).flatMap((s) => (s.own ? [s.cargo.stock] : []))[0]);
      const good = Object.keys(DISHES).find((g) => Object.entries(DISHES[g]).every(([ore, n]) => (has[ore as Good] ?? 0) >= n * 2)) as MadeGood | undefined;
      if (!good) return;
      cooks.add(i);
      await must(p, { type: 'setRecipe', ship: ids[i], module: fab(s, i)!.id, good, limit: null });
    });
    await skip(100);
  }
  assert.equal(cooks.size, count - 1, 'everybody found something to make goods of');
  // A room that lacks materials, so its place stays open and bots bring what there is.
  await each((p, i) => must(p, { type: 'stop', ship: ids[i] }));
  s = await by('Coming to rest', 1200, (s) => humans.every((i) => !mine(s, i).route.length && Math.hypot(mine(s, i).vx, mine(s, i).vy) < 0.001), 20);
  await each((p) => build(p, 'Industry', 'fab3'));
  // Two legs ahead of the last ship.
  for (const n of [1, 2]) await must(pages.at(-1)!, { type: 'move', ship: ids.at(-1)!, x: Math.round(mine(s, count - 1).x) + 40000 * n, y: Math.round(mine(s, count - 1).y) - 15000 * n, heading: null, queue: n > 1 });
  await by('A moment with everything under way', 1500, (s) => {
    const all = busy(s).slice(0, count);
    return all.every((c) => c.working && c.building) && all[0].batches > 0 && all.at(-1)!.legs > 0 && all.filter((c) => c.batches).length >= Math.ceil(count / 2);
  }, 3);
  // Bots may take some of it between looking and ordering. Then look again.
  const sent = await host.evaluate(async (from) => {
    const tries: unknown[] = [];
    for (let n = 0; n < 8; n++) {
      const [cargo] = Object.values(window.beltTable.view.ships).flatMap((s) => (s.own ? [s.cargo] : []));
      const goods = Object.fromEntries(
        Object.entries(cargo.stock).flatMap(([g, n]) => (n > (Reflect.get(cargo.held, g) ?? 0) ? [[g, n - (Reflect.get(cargo.held, g) ?? 0)]] : [])),
      );
      const receipt = await window.beltTable.order({ type: 'transfer', from, to: 'depot', goods });
      tries.push(receipt);
      if (receipt.ok || receipt.code !== 'noCargo') break;
    }
    return tries;
  }, ids[0]);
  assert((sent.at(-1) as { ok: boolean }).ok, 'transfer: ' + JSON.stringify(sent));
  await by('A delivery', 100, (s) => !!busy(s)[0].deliveries && busy(s).slice(0, count).some((c) => c.carrying) && s.tick % 10 === 7, 1);

  const before = await pause();
  await collect();
  assert.equal((await states()).every((s) => !s.pending), true);
  const doing = busy(JSON.parse(before.state) as State);
  for (const c of doing) console.log('    ' + JSON.stringify(c));
  // Behind them the pirates of a colony match have a seat. They plan nothing ahead.
  assert(doing.slice(count, count + RIVALS).every((c) => c.thinking), 'the rivals have their plans');
  const copies = await each((p) => p.evaluate(() => window.beltTable.copy));
  const seats = (await states()).map(({ seat, name, mode, match }) => ({ seat, name, mode, match }));
  const old = await each((p) => p.evaluate(() => window.beltTable.sent));
  same(JSON.parse(before.state) as State, straight(before.tick), 'the host played what a match without a browser plays');
  await shot('before');
  good(`a busy match at tick ${before.tick}, paused by the host: work, routes, deliveries, open orders, rivals with plans`);

  // Everybody closes the game.
  await Promise.all(table.map((t) => t.browser.close()));
  await power();
  taken = 0;
  await each(async (p, i) => {
    const list = await choosePhone(p, 'Match 1');
    assert.deepEqual([...list.names].sort(), ['Match 1', 'Quiet game']);
    await rename(p, 'Match 1', 'Cabin crew');
    if (!i) await shot('list');
    await p.locator('.save .row').filter({ hasText: 'Cabin crew' }).tap();
  });
  await until('The host should have the match', async () => (await host.evaluate(() => window.beltTable.state))?.match === match);
  const restored = await real();
  assert.equal(restored.tick, before.tick);
  assert.equal(restored.state, before.state, 'the saved match is the same, letter by letter');
  assert.equal(restored.seats, before.seats, 'and what is remembered of the orders');
  taken = await host.evaluate(() => window.beltTable.applied.length);
  await gather();
  assert.deepEqual((await states()).map(({ seat, name, mode, match }) => ({ seat, name, mode, match })), seats);
  await each(async (p, i) => {
    const now = await p.evaluate(() => window.beltTable.copy);
    assert.equal(difference(JSON.parse(copies[i]), JSON.parse(now), NAMES[i]), '', 'every phone shows what it showed before');
  });
  for (const p of pages) assert.deepEqual(await p.evaluate(() => window.beltTable.leaks), []);
  await wait(1200);
  assert.equal((await real()).tick, before.tick, 'nothing moves before everybody says so');
  assert((await states()).every((s) => s.pause), 'and the match is still paused');
  await shot('after');
  good(`all ${count} browsers closed and opened: same save by name, same seats, same tick ${restored.tick}, the same match letter by letter`);

  // Old orders once more, then new ones.
  const known = await host.evaluate(() => window.beltTable.applied.length);
  await each((p, i) => p.evaluate((old) => window.beltTable.again(old), old[i] as Envelope[]));
  await wait(600);
  assert.equal(await host.evaluate(() => window.beltTable.applied.length), known, 'no old order is done again');
  await resume();
  await each(async (p, i) => {
    await must(p, { type: 'rename', ship: ids[i], name: 'Back ' + NAMES[i] });
    await must(p, { type: 'placeOrder', kind: 'market', side: 'buy', good: 'wire', station: 0, qty: 1 + i, limit: null, stop: null, maxSpend: null });
    if (await key(p, 'stop').count()) await tap(p, 'stop');
  });
  await skip(500);
  await wait(1500);
  const later = await pause();
  await collect();
  const twin = straight(later.tick);
  same(JSON.parse(later.state) as State, twin, 'the match goes on as if nobody had closed anything');
  assert.deepEqual(problems(twin), []);
  assert.equal(new Set(log.map((o) => o.id)).size, log.length, 'every order once');
  assert.equal(log.filter((o) => o.command.type === 'rename').length, count);
  good(`${log.length} orders by tick ${later.tick}, each once. The same as a match that was never stopped`);
  // And it stays that way without anybody watching.
  const copy = JSON.parse(later.state) as State;
  for (let n = 0; n < 1500; n++) for (const m of [copy, twin]) step(m);
  same(copy, twin, 'also 1500 ticks later');
  good('and still 1500 ticks later');

  // The phones just lose the game in the middle of it, without a goodbye.
  await resume();
  await each((p, i) => must(p, { type: 'rename', ship: ids[i], name: 'Again ' + NAMES[i] }));
  await wait(700);
  await collect();
  const last = (await real()).tick;
  for (const t of table) t.kill();
  await wait(500);
  await power();
  await each(async (p) => {
    const list = await choosePhone(p, 'Cabin crew');
    assert.deepEqual([...list.names].sort(), ['Cabin crew', 'Quiet game'], 'the name stays');
    await list.open();
  });
  await until('The host should have the match', async () => (await host.evaluate(() => window.beltTable.state))?.match === match);
  const rescued = await real();
  assert(rescued.tick >= last - 15 && rescued.tick <= last + 15, `from ${last} to ${rescued.tick}`);
  same(JSON.parse(rescued.state) as State, straight(rescued.tick), 'a match that was cut off is a moment of the same match');
  taken = await host.evaluate(() => window.beltTable.applied.length);
  await gather();
  await resume();
  await skip(200);
  const end = await pause();
  await collect();
  same(JSON.parse(end.state) as State, straight(end.tick), 'and goes on the same way');
  good(`all browsers cut off at tick ${last}: back at ${rescued.tick}, every confirmed order is in it, and it goes on the same way`);

  for (const [i, p] of pages.entries()) assert.equal(await p.evaluate((m) => window.beltTable.kept(m), quiet[i].match), quiet[i].row);
  good('the other saved match on every phone is untouched');
  assert.deepEqual(errors, []);
  console.log(`PASS resume ${count} ${engine}: ${checks} checks in ${((Date.now() - began) / 1000).toFixed(0)} s`);
} catch (e) {
  console.log(e instanceof Error ? e.stack : e);
  console.log('page errors', errors);
  await Promise.race([Promise.resolve(shot('failed')).catch(() => {}), wait(5000)]);
  process.exitCode = 1;
} finally {
  await Promise.all(table.map((t) => t.browser.close().catch(() => {})));
  await server.close();
  await Promise.all(homes.map((h) => rm(h, { recursive: true, force: true })));
  process.exit();
}
