/** A passenger trip in the built game, with no server left: the app is opened once, its server is stopped, and after that
 * everything comes from the phone. People come aboard, the ship flies off, the page is closed and opened again, and a second
 * match goes on shortly before the colony, where they get off and pay. It reads only what is on the screen, because a built game
 * has nothing for tests in it. BELT_DIST names the folder of the build. BELT_SHOTS keeps the pictures.
 *   --webkit     Safari's engine
 *   --match=...  as in e2e-belt-foundry-trip.ts */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { perform } from '../src/games/belt-foundry/core/orders';
import type { State } from '../src/games/belt-foundry/core/state';
import { step } from '../src/games/belt-foundry/core/step';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { action, choose, tap } from './belt-foundry-input';
import { mode, shot, site } from './belt-foundry-play';
import { PEOPLE, tripMatch } from './belt-foundry-trip';

assert.equal(mode, 'production', 'run it with --production');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const file = process.argv.find((a) => a.startsWith('--match='))?.slice(8);
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);

const begin = tripMatch({ file });
const ship = begin.hulls.find((h) => h.name === 'Express')!.id;
const { station } = begin.colony!;
/** The same match some seconds before the ship gets to the colony, with everybody aboard. */
function arriving(): State {
  const play = (state: State, until: (s: State) => boolean) => {
    for (let i = 0; !until(state); i++) {
      if (i > 6000) throw Error('It took too long');
      step(state);
    }
    return state;
  };
  const aboard = (s: State) => s.colony!.people.list.filter((p) => p.berth?.hull === ship && !p.errand && p.at.on === 'hull').length;
  const state = structuredClone(begin);
  state.match = 'trip-2';
  assert(perform(state, 0, { type: 'board', ship, count: PEOPLE }).ok);
  play(state, (s) => aboard(s) === PEOPLE);
  assert(perform(state, 0, { type: 'visitDepot', ship, station, queue: false }).ok);
  const there = play(structuredClone(state), (s) => !s.hulls.find((h) => h.id === ship)!.route.length).tick;
  return play(state, (s) => s.tick >= there - 150);
}
const matches = [
  { title: 'Leaving', state: begin },
  { title: 'Arriving', state: arriving() },
];
good('two matches to begin from');

const errors: string[] = [];
const server = await site('production');
const url = server.resolvedUrls!.local[0];
const browser = await engine.launch();
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'allow' });
const name = (n: string) => `offline-${engine.name()}-${n}`;
async function page() {
  const p = await context.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message));
  // The app looks for updates at an address where nobody answers any more. The browser writes that down, and it is no fault.
  p.on('console', (m) => m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Could not connect/.test(m.text()) && errors.push('console: ' + m.text()));
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    const native = matchMedia.bind(window);
    window.matchMedia = (query) => (query === '(display-mode: standalone)' ? native('all') : native(query));
  });
  await p.goto(url);
  await p.getByTestId('open-belt-foundry').waitFor({ timeout: 60000 });
  return p;
}
async function open(p: Page, title: string) {
  await p.getByTestId('open-belt-foundry').tap();
  await p.locator('.bf .menu-bg').waitFor();
  await tap(p, 'slots');
  await p.locator('.save .row').filter({ hasText: title }).tap();
  await p.locator('canvas[data-surface=map]').waitFor();
  if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
}
async function transfer(p: Page, to: number, tab: string) {
  await tap(p, 'resources');
  await tap(p, 'floor:transfer');
  await choose(p, 'transferShip', String(ship));
  await choose(p, 'transferWith', 'station:' + to);
  await tap(p, 'manifest:' + tab);
}
const words = (p: Page) => p.locator('.bf').innerText();
/** Waits for words on the screen, or for them to be gone. */
async function reads(p: Page, what: RegExp, limit = 40_000) {
  for (const end = Date.now() + limit; ; await p.waitForTimeout(200)) {
    const now = await words(p);
    if (what.test(now)) return now;
    if (Date.now() > end) throw Error(`${what} is not on the screen: ${now.replace(/\s+/g, ' ').slice(0, 500)}`);
  }
}
const cash = async (p: Page) => Number(/([\d,.]+) cr free/.exec(await words(p))![1].replaceAll(',', ''));

let p: Page | undefined;
try {
  p = await page();
  await p.locator('app-update[data-offline-ready=true]').first().waitFor({ state: 'attached', timeout: 60000 });
  await p.evaluate(
    async ([list, rules]) => {
      const request = indexedDB.open('offline-games.belt-foundry', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('slots', { keyPath: 'match' });
        for (const store of ['checkpoints', 'guests', 'journal']) request.result.createObjectStore(store);
      };
      const db = await new Promise<IDBDatabase>((done, fail) => {
        request.onsuccess = () => done(request.result);
        request.onerror = () => fail(request.error);
      });
      const t = db.transaction(['slots', 'checkpoints'], 'readwrite');
      for (const [title, state] of JSON.parse(list) as [string, string][]) {
        const { match, tick } = JSON.parse(state) as { match: string; tick: number };
        t.objectStore('slots').put({ match, title, mode: 'solo', names: ['Kestrel'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules });
        t.objectStore('checkpoints').put({ state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules }, match);
      }
      await new Promise((done) => (t.oncomplete = done));
      db.close();
    },
    [JSON.stringify(matches.map(({ title, state }) => [title, JSON.stringify(state)])), RULES],
  );
  // From here on there is nothing at that address.
  await p.close();
  await server.close();
  await assert.rejects(fetch(url));
  p = await page();
  good('the app opens without its server');

  await open(p, 'Leaving');
  await transfer(p, 0, 'passengers');
  await tap(p, 'transferMax');
  await tap(p, 'sendTransfer');
  await reads(p, new RegExp(`${PEOPLE}/${PEOPLE} berths taken · ${PEOPLE} aboard`));
  await shot(p, name('aboard'));
  await choose(p, 'transferWith', 'station:' + station);
  await tap(p, 'approach');
  await reads(p, /Moving/);
  await shot(p, name('off'));
  await p.close();
  p = await page();
  await open(p, 'Leaving');
  await reads(p, new RegExp(`${PEOPLE}/${PEOPLE}[\\s\\S]*Moving`));
  await p.close();
  good(`${PEOPLE} people came aboard, the ship flew off, and it still flies after the page was closed`);

  p = await page();
  await open(p, 'Arriving');
  await transfer(p, station, 'passengers');
  await reads(p, /In transfer range/, 60_000);
  const before = await cash(p);
  await tap(p, 'selectAboard');
  const offer = Number(/Estimated payout · ([\d,.]+)/.exec(await reads(p, /Estimated payout/))![1].replaceAll(',', ''));
  await shot(p, name('deliver'));
  // In range is not yet slow enough for people to cross. Then the host refuses, and the player presses again.
  const pressed = Date.now();
  let times = 0;
  do {
    assert(Date.now() - pressed < 15_000, 'nobody may get off: ' + (await words(p)));
    await tap(p, 'sendTransfer');
    times++;
    await p.waitForTimeout(700);
  } while (/Deliver \d/.test(await words(p)));
  if (times > 1) console.log(`    pressed ${times} times before they could go, for ${((Date.now() - pressed) / 1000).toFixed(1)} s`);
  await reads(p, /0 aboard/);
  // They pay one by one, at the door of the colony.
  let got = 0;
  for (const end = Date.now() + 40_000; got < offer * 0.9 && Date.now() < end; got = (await cash(p)) - before) await p.waitForTimeout(300);
  assert(Math.abs(got - offer) <= offer * 0.1, `the screen said ${offer}, and ${got} came`);
  await shot(p, name('paid'));
  good(`everybody got off, ${got.toFixed(0)} cr came, the screen had said ${offer}`);
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name(), 'offline');
} catch (e) {
  if (p && !p.isClosed()) await shot(p, name('failed')).catch(() => undefined);
  console.log('page errors:', errors);
  throw e;
} finally {
  await browser.close();
}
process.exit(0);
