/** One passenger trip in a colony match, all of it on the screens of a phone and with the real host: people come aboard at an
 * exchange, the ship flies off, the game is closed on the way and opened again, they get off at the colony and pay, bots sell
 * and buy there, the clock runs out, and the host adds 20 minutes. Every unit and every cent is counted along the way.
 *   --webkit     Safari's engine
 *   --size=...   another phone than 844x390, for example 568x320. On the way it is held upright once and turned back.
 *   --match=...  a file with the match to begin from. It is made and written there if it does not exist. It has a passenger
 *                ship at an exchange after 14 minutes, which nobody has the time to build in a test.
 * BELT_SHOTS keeps the pictures. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, webkit, type BrowserContext, type Page } from 'playwright-core';
import { EXTRA_MINUTES, MODULES, inspect, type Good, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';
import { problems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { step } from '../src/games/belt-foundry/core/step';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { endow } from '../tests/belt-foundry/colony/economy-hands';
import { colonyMatch } from '../tests/belt-foundry/colony/fixture';
import { shipAt, waiting } from '../tests/belt-foundry/colony/people-ships';
import { action, choose, observe, tap } from './belt-foundry-input';
import { launch, mode, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

assert.equal(mode, 'dev');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = (process.argv.find((a) => a.startsWith('--size='))?.slice(7) ?? '844x390').split('x').map(Number);
const edge = width === 844 ? 47 : width > 900 ? 62 : 0;
const file = process.argv.find((a) => a.startsWith('--match='))?.slice(8);
const PEOPLE = 4;
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);

const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const row = (types: readonly ModuleType[], below: boolean) => {
  let x = 0;
  return types.map((type) => {
    const { w, h } = MODULES[type];
    x += w;
    return put(type, x - w, below ? 1 : -h);
  });
};
/** Four beds and air for them, and two big thrusters. */
const EXPRESS: Placed[] = [
  ...Array.from({ length: 14 }, (_, i) => put('corridor', i - 1, 0)),
  ...[-3, -2, -1, 1, 2, 3].map((y) => put('corridor', -1, y)),
  put('airlock', 13, 0),
  ...row(['quarters', 'quarters', 'cabin', 'cabin', 'command'], false),
  ...row(['bigReactor', 'bigReactor', 'oxygen', 'oxygen', 'smallStorage'], true),
  put('largeThruster', -5, -3, 2),
  put('largeThruster', -5, 1, 2),
];
function begin(): State {
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as State;
  assert.deepEqual(inspect(EXPRESS).issues, []);
  const state = colonyMatch({ match: 'trip', seats: 1, seed: 11, minutes: 30 });
  while (state.tick < 14 * 600) step(state);
  shipAt(state, 0, EXPRESS, { water: 40, wafer: 40, stellium: 20 }).name = 'Express';
  waiting(state, PEOPLE);
  // What ten settlers make in a few minutes. Nobody lives there yet.
  endow(state, { lattice: 5 });
  // Bots bring water to the generators, and the reactors charge.
  for (let i = 0; i < 300; i++) step(state);
  assert.deepEqual(problems(state), []);
  if (file) writeFileSync(file, JSON.stringify(state));
  return state;
}

const start = begin();
const ship = start.hulls.find((h) => h.name === 'Express')!.id;
const colony = start.colony!.station;
good(`the match to begin from, at tick ${start.tick}`);
const errors: string[] = [];
const layout: string[] = [];
const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const browser = await engine.launch();
const context: BrowserContext = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });

const name = (n: string) => `trip-${engine.name()}-${width}-${n}`;
/** A page with the game in it, and the saved match open. */
async function open(first = false) {
  const p = await context.newPage();
  await launch(p, url, errors, true);
  await observe(p);
  await p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
  if (first)
    await p.evaluate(
      async ([path, state, rules]) => {
        const { BrowserStore } = (await import(path)) as typeof import('../src/games/belt-foundry/net/store');
        const { match, tick } = JSON.parse(state) as { match: string; tick: number };
        await new BrowserStore().commit(match, {
          slot: { match, title: 'Trip', mode: 'solo', names: ['Kestrel'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
          checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules },
          journal: [],
        });
      },
      ['/src/games/belt-foundry/net/store.ts', JSON.stringify(start), RULES],
    );
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.beltTable.state);
  // It waits for the player after it was opened.
  if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
  await p.waitForFunction(() => !window.beltTable.state!.pause);
  const cdp = engine === chromium ? await context.newCDPSession(p) : undefined;
  const area = await viewport(p, cdp, width, height, edge);
  const look = async (n: string) => {
    await p.waitForTimeout(250);
    await shot(p, name(n));
    layout.push(...(await flaws(p, area)).map((f) => name(n) + ': ' + f));
  };
  /** Held upright it asks to be turned, and nothing else can be touched. Turned back, everything is as it was. */
  const turn = async () => {
    const ship = await p.evaluate(() => JSON.stringify(window.beltTable.state!.ship));
    await viewport(p, cdp, height, width, edge);
    await p.locator('.bf .turn').waitFor();
    assert.match(await p.locator('.bf .turn').innerText(), /Turn your phone sideways/);
    await shot(p, name('upright'));
    await viewport(p, cdp, width, height, edge);
    await p.locator('.bf .turn').waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(() => JSON.stringify(window.beltTable.state!.ship)), ship);
  };
  return { p, look, turn };
}
/** What the player's own phone knows. */
const read = (p: Page) =>
  p.evaluate((id) => {
    const v = window.beltTable.view;
    const s = v.ships[id];
    if (!s?.own) throw Error('The ship is gone');
    const people = Object.values(v.colony!.people);
    return {
      tick: v.tick, cash: v.me.cash + v.me.cashHeld, near: s.near.station, route: s.route.length, x: s.x, y: s.y,
      aboard: people.filter((q) => q.ship === id && q.state === 'aboard').length, people: people.length,
      stock: s.cargo.stock, waiting: v.colony!.waiting.map((w) => w.count), clock: v.colony!.clock.ends, over: !!v.result,
      fares: v.colony!.town.quotes.fares, life: s.life,
    };
  }, ship);
type Seen = Awaited<ReturnType<typeof read>>;
async function until(p: Page, what: string, done: (s: Seen) => boolean, limit = 40_000) {
  let last = await read(p);
  for (const end = Date.now() + limit; !done(last); last = await read(p)) {
    if (Date.now() > end) throw Error(`${what}, but: ${JSON.stringify(last)}`);
    await p.waitForTimeout(200);
  }
  return last;
}
/** Everything the host has, counted here. */
async function count(p: Page) {
  const { state } = await p.evaluate(() => window.beltTable.real());
  const all = JSON.parse(state) as State;
  assert.deepEqual(problems(all), []);
  return all;
}
const skip = (p: Page, ticks: number) => p.evaluate((n) => window.beltTable.skip(n), ticks);
async function transfer(p: Page, station: number, tab: 'goods' | 'passengers') {
  if (!(await action(p, 'sendTransfer').isVisible()) && !(await p.locator('.transfer-floor').isVisible())) {
    await tap(p, 'resources');
    await tap(p, 'floor:transfer');
  }
  await choose(p, 'transferShip', String(ship));
  await choose(p, 'transferWith', 'station:' + station);
  await tap(p, 'manifest:' + tab);
}
const words = (p: Page) => p.locator('.transfer-floor').innerText();

let page: Page | undefined;
try {
  // People come aboard.
  let { p, look, turn } = await open(true);
  page = p;
  await look('map');
  const before = await read(p);
  assert.equal(before.near, 0);
  assert(before.waiting[0] >= PEOPLE, 'people wait at the exchange');
  await transfer(p, 0, 'passengers');
  await tap(p, 'transferMax');
  assert.match(await words(p), new RegExp(`Board ${PEOPLE}`));
  await look('board');
  await tap(p, 'sendTransfer');
  const aboard = await until(p, 'Four should come aboard', (s) => s.aboard === PEOPLE);
  assert.equal(aboard.life!.taken, PEOPLE);
  good(`${PEOPLE} people came aboard in ${((aboard.tick - before.tick) / 10).toFixed(0)} s`);

  // Off to the colony, and the game is closed on the way.
  await choose(p, 'transferWith', 'station:' + colony);
  await tap(p, 'approach');
  const off = await until(p, 'The ship should fly', (s) => s.route > 0 && s.near === null && Math.hypot(s.x - before.x, s.y - before.y) > 5000);
  await look('off');
  await p.close();
  ({ p, look, turn } = await open());
  page = p;
  const again = await read(p);
  // The host saves every few seconds, and at once when it is closed in order.
  assert(again.tick >= off.tick - 100, `it goes on at ${again.tick}, and was at ${off.tick}`);
  assert.equal(again.aboard, PEOPLE);
  assert(again.route > 0, 'it still knows where to go');
  await count(p);
  good(`closed on the way at ${off.tick}, opened again at ${again.tick}, everybody aboard`);

  await turn();
  assert.equal((await read(p)).aboard, PEOPLE);
  good('held upright and turned back on the way');

  // The sheet of the passengers, and one of them.
  await tap(p, 'passengers').catch(async () => {
    // The first ship is in front after the match was opened.
    await transfer(p, colony, 'passengers');
    await tap(p, 'leaveMarket');
  });
  await look('passengers');
  const person = p.locator('[data-do^="person:"]:visible').first();
  if (await person.count()) {
    await person.tap();
    for (const need of ['Oxygen', 'Food', 'Water', 'Hygiene', 'Recreation']) await p.locator('.vitals', { hasText: need }).waitFor();
    await look('person');
  } else layout.push(name('person') + ': no way from the ship to its passengers');
  if (await action(p, 'close').isVisible()) await tap(p, 'close');

  // Time passes on the host. Then they get off.
  for (let i = 0; i < 30 && (await read(p)).near !== colony; i++) await skip(p, 100);
  const there = await until(p, 'It should get there', (s) => s.near === colony && !s.route);
  assert.equal(there.aboard, PEOPLE, 'nobody died on the way');
  good(`at the colony after ${((there.tick - off.tick) / 600).toFixed(1)} minutes, health ${there.life!.health}%, happiness ${there.life!.happiness}%`);
  assert(there.fares.length, 'the colony offers fares');
  await transfer(p, colony, 'passengers');
  await tap(p, 'selectAboard');
  const offer = Number(/Estimated payout · ([\d,.]+)/.exec(await words(p))?.[1].replaceAll(',', ''));
  assert(offer > 0, await words(p));
  await look('deliver');
  await tap(p, 'sendTransfer');
  const paid = await until(p, 'Everybody should get off', (s) => !s.people);
  const fares = (paid.cash - there.cash) / 100;
  assert(Math.abs(fares - offer) <= Math.max(PEOPLE, offer * 0.1), `the screen said ${offer}, and ${fares} came`);
  await count(p);
  good(`everybody got off, ${fares.toFixed(0)} cr came, the screen had said ${offer}`);

  // Bots sell what the colony wants, and buy what only it has.
  await tap(p, 'manifest:goods');
  await choose(p, 'transferGood', 'wafer');
  await tap(p, 'transferMax');
  await look('sell');
  await tap(p, 'sendTransfer');
  const sold = await until(p, 'The wafers should be sold', (s) => s.cash > paid.cash && (s.stock.wafer ?? 0) < (paid.stock.wafer ?? 0));
  await tap(p, 'direction:receive');
  const only: Good = 'lattice';
  await choose(p, 'transferGood', only);
  await look('buy');
  await tap(p, 'sendTransfer');
  await until(p, 'Goods of the colony should come aboard', (s) => (s.stock[only] ?? 0) > 0);
  await count(p);
  good(`${(paid.stock.wafer ?? 0) - (sold.stock.wafer ?? 0)} wafers sold, and ${only} bought`);
  await tap(p, 'leaveMarket');

  // The end of the clock, and 20 minutes more.
  for (let i = 0; i < 400 && !(await read(p)).over; i++) await skip(p, Math.min(400, Math.max(1, (await read(p)).clock - (await read(p)).tick)));
  await p.locator('.outcome').waitFor();
  const over = await count(p);
  assert.equal(over.result!.reason, 'cash');
  assert.equal(over.result!.tick, over.colony!.clock.ends);
  await look('results');
  await tap(p, 'extend');
  const more = await until(p, 'The match should go on', (s) => !s.over && s.tick > over.tick + 20);
  assert.equal(more.clock, over.tick + EXTRA_MINUTES * 600);
  await p.locator('.outcome').waitFor({ state: 'hidden' });
  await look('extended');
  await count(p);
  good('the clock ran out, and the host added 20 minutes to the same match');
  assert.deepEqual(errors, []);
  assert.deepEqual(layout, []);
  console.log('PASS', engine.name(), width + '×' + height);
} catch (e) {
  if (page) await shot(page, name('failed')).catch(() => undefined);
  console.log('page errors:', errors, 'layout:', layout);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
