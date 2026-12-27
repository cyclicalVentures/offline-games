/** Two phones, and the guest has the passenger ship. People come aboard, the ship flies off, the guest's page is closed on the
 * way and opened again, they get off at the colony and pay the guest. The host sees them walk about, and nothing of what they
 * need, what is aboard or what the guest earns. The match starts from the lobby like any other, only with a ship that nobody has
 * the time to build in a test, see belt-foundry-trip.ts.
 *   --webkit     both phones with Safari's engine. BELT_SHOTS keeps the pictures.
 *   --match=...  a file with the match to begin from. It is made and written there if it does not exist. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { action, choose, tap } from './belt-foundry-input';
import { NAMES, comeBack, home, joinLobby, openBelt, phones, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { PEOPLE, tripMatch } from './belt-foundry-trip';

const engine = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
const file = process.argv.find((a) => a.startsWith('--match='))?.slice(8);
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
const begin = tripMatch({ file, seats: 2, seat: 1 });
const ship = begin.hulls.find((h) => h.name === 'Express')!.id;
const { station } = begin.colony!;
good('the match to begin from');

const errors: string[] = [];
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const table = await phones(2, errors, [engine, engine]);
const [host, guest] = table.map((s) => s.page);
const both = <T>(work: (p: Page) => Promise<T>) => Promise.all([host, guest].map(work));
const pictures = (n: string) => both((p) => shot(p, `guest-${engine}-${n}-${p === host ? 'host' : 'guest'}`));
const count = async () => {
  const all = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual(problems(all), []);
  return all;
};
const own = (p: Page) =>
  p.evaluate((id) => {
    const v = window.beltTable.view;
    const s = v.ships[id];
    if (!s?.own) throw Error('It is not the ship of this phone');
    const people = Object.values(v.colony!.people);
    return {
      tick: v.tick, cash: v.me.cash + v.me.cashHeld, near: s.near.station, route: s.route.length, people: people.length, pause: !!window.beltTable.state!.pause,
      aboard: people.filter((q) => q.ship === id && q.state === 'aboard').length, fares: v.colony!.town.quotes.fares.length,
    };
  }, ship);
type Own = Awaited<ReturnType<typeof own>>;
async function until(what: string, done: (s: Own) => boolean, limit = 60_000) {
  let last = await own(guest);
  for (const end = Date.now() + limit; !done(last); last = await own(guest)) {
    if (Date.now() > end) throw Error(`${what}, but: ${JSON.stringify(last)}`);
    await guest.waitForTimeout(200);
  }
  return last;
}
/** All that the host's own player gets to know about the guest's ship and the people. */
const looksOn = () =>
  host.evaluate((id) => {
    const v = window.beltTable.view;
    return {
      ship: v.ships[id] ?? null,
      people: Object.keys(v.colony!.people).length,
      strangers: Object.values(v.colony!.strangers),
      cash: v.me.cash + v.me.cashHeld,
      leaks: window.beltTable.leaks,
    };
  }, ship);
const FIGURE = new Set(['looks', 'owner', 'place', 'at', 'doing', 'suit']);
async function private_(aboard: boolean) {
  const seen = await looksOn();
  assert.deepEqual(seen.leaks, []);
  assert.equal(seen.people, 0, 'the host has no passengers');
  if (seen.ship) for (const secret of ['cargo', 'life', 'near', 'stores']) assert(!(secret in seen.ship), secret + ' of the ship of the guest');
  for (const s of seen.strangers) for (const k of Object.keys(s)) assert(FIGURE.has(k), `the host knows ${k} of a passenger of the guest`);
  if (aboard) assert(seen.strangers.filter((s) => s.owner === 1).length > 0, 'the host sees figures aboard');
  return seen;
}
async function transfer(to: number) {
  if (!(await guest.locator('.transfer-floor').isVisible())) {
    await tap(guest, 'resources');
    await tap(guest, 'floor:transfer');
  }
  await choose(guest, 'transferShip', String(ship));
  await choose(guest, 'transferWith', 'station:' + to);
  await tap(guest, 'manifest:passengers');
}

try {
  await Promise.all([host, guest].map((p, i) => home(p, origin, NAMES[i])));
  await joinLobby(host, [guest]);
  await openBelt(host, 'host');
  await openBelt(guest, 'guest');
  await both(watch);
  await tap(host, 'mode:colony');
  await tap(host, 'minutes:30');
  await tap(host, 'rivals:0');
  await both((p) => tap(p, 'ready'));
  await host.locator('[data-do=start]:enabled').waitFor();
  // The host starts the match in its usual way, and what is on the map comes from the file.
  await host.evaluate(
    async ([path, text]) => {
      const { HostSession } = (await import(path)) as typeof import('../src/games/belt-foundry/net/host');
      const { start } = HostSession.prototype;
      HostSession.prototype.start = function () {
        return start.call(this, (state) => {
          const { match, corps } = state;
          const saved = JSON.parse(text) as typeof state;
          saved.corps.forEach((c, i) => corps[i].human && (c.name = corps[i].name));
          Object.assign(state, saved, { match });
        });
      };
    },
    ['/src/games/belt-foundry/net/host.ts', JSON.stringify(begin)],
  );
  await tap(host, 'start');
  await both((p) => p.locator('canvas[data-surface=map]').waitFor());
  await both((p) => p.waitForFunction(() => window.beltTable.state));
  const before = await until('Both should play', (s) => !s.pause && s.tick > begin.tick + 10);
  assert.equal(before.near, 0);
  const { cash } = await private_(false);
  good('both play, and the passenger ship belongs to the guest');

  await transfer(0);
  await tap(guest, 'transferMax');
  await tap(guest, 'sendTransfer');
  await until('Four should come aboard', (s) => s.aboard === PEOPLE);
  await private_(true);
  await pictures('aboard');
  good(`${PEOPLE} people came aboard, and the host sees figures only`);

  await choose(guest, 'transferWith', 'station:' + station);
  await tap(guest, 'approach');
  const off = await until('The ship should fly', (s) => s.route > 0 && s.near === null);
  await comeBack(host, guest, origin);
  const again = await until('Both should play again', (s) => !s.pause && s.tick > off.tick);
  assert.equal(again.aboard, PEOPLE);
  assert(again.route > 0, 'it still knows where to go');
  await count();
  good(`the guest's page was closed at ${off.tick} and opened again, everybody is aboard and the ship flies on`);

  for (let i = 0; i < 30 && (await own(guest)).near !== station; i++) await host.evaluate(() => window.beltTable.skip(100));
  const there = await until('It should get there', (s) => s.near === station && !s.route);
  assert.equal(there.aboard, PEOPLE, 'nobody died on the way');
  await transfer(station);
  await tap(guest, 'selectAboard');
  await action(guest, 'sendTransfer').waitFor();
  const offer = Number(/Estimated payout · ([\d,.]+)/.exec(await guest.locator('.transfer-floor').innerText())?.[1].replaceAll(',', ''));
  await tap(guest, 'sendTransfer');
  const paid = await until('Everybody should get off', (s) => !s.people);
  const fares = (paid.cash - there.cash) / 100;
  assert(Math.abs(fares - offer) <= offer * 0.1, `the screen said ${offer}, and ${fares} came`);
  await pictures('paid');
  const all = await count();
  assert.equal((await private_(false)).cash, cash, 'the host earned nothing');
  assert.equal(all.colony!.people.tallies[1].delivered, PEOPLE);
  good(`everybody got off, and the guest got ${fares.toFixed(0)} cr. The screen had said ${offer}`);
  assert.deepEqual(errors, []);
  console.log('PASS', engine, 'the guest has the passengers');
} catch (e) {
  await pictures('failed').catch(() => undefined);
  console.log('page errors:', errors);
  throw e;
} finally {
  await Promise.all(table.map((s) => s.browser.close()));
  await server.close();
}
process.exit(0);
