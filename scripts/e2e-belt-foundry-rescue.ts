/** Two phones, with four people stranded in a wreck. One order must fly the rescue ship to them and bring them aboard.
 * Only the rescuer sees the survivors' needs and gets paid on delivery. Use --guest to pilot the rescue ship from the guest.
 * --webkit, --engines=webkit,chromium, --match=... as in e2e-belt-foundry-guest.ts. Use a separate file for --guest. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { action, observe, tap } from './belt-foundry-input';
import { phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { PEOPLE, beginWith, checkEstimate, checkPayment, engines, openTransfer, rescueMatch } from './belt-foundry-trip';

const pair = engines();
const rescuer = process.argv.includes('--guest') ? 1 : 0;
const role = rescuer ? 'guest' : 'host';
const engine = pair.join('-') + '-' + role;
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
const { state: begin, wreck, ship } = rescueMatch(process.argv.find((a) => a.startsWith('--match='))?.slice(8), rescuer);
const { station } = begin.colony!;
good('the match to begin from');

const errors: string[] = [];
const server = await site('dev');
const table = await phones(2, errors, pair);
const [host, guest] = table.map((s) => s.page);
const [pilot, other] = rescuer ? [guest, host] : [host, guest];
const both = <T>(work: (p: Page) => Promise<T>) => Promise.all([pilot, other].map(work));
const pictures = (n: string) => both((p) => shot(p, `rescue-${engine}-${n}-${p === host ? 'host' : 'guest'}`));
const count = async () => {
  const all = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual(problems(all), []);
  return all;
};
const see = (p: Page) =>
  p.evaluate((ship) => {
    const v = window.beltTable.view;
    const s = v.ships[ship];
    const people = Object.values(v.colony!.people);
    return {
      tick: v.tick, pause: !!window.beltTable.state!.pause, cash: v.me.cash + v.me.cashHeld, leaks: window.beltTable.leaks,
      people: people.map((q) => q.state), dead: people.filter((q) => q.health <= 0).length,
      ship: s?.own ? { near: s.near.station, wrecks: s.near.wrecks ?? [], route: s.route.length, rescue: s.life?.rescue, free: s.life?.free } : null,
    };
  }, ship);
type Seen = Awaited<ReturnType<typeof see>>;
async function until(what: string, done: (pilot: Seen, other: Seen) => boolean, limit = 25_000) {
  let [a, b] = await both(see);
  for (const end = Date.now() + limit; !done(a, b); [a, b] = await both(see)) {
    if (Date.now() > end) throw Error(`${what}, but: ${JSON.stringify([a, b])}`);
    await host.waitForTimeout(200);
  }
  assert.deepEqual([...a.leaks, ...b.leaks], []);
  return [a, b] as const;
}
/** Where a place of the belt is under the finger, with the map moved there. */
const show = (x: number, y: number, px: number) =>
  pilot.evaluate(([x, y, px]) => {
    window.watchBelt.lookAtPlace({ x, y }, px);
    return window.watchBelt.world({ x, y });
  }, [x, y, px]);
async function openWreck() {
  if (await action(pilot, 'close').isVisible()) await tap(pilot, 'close');
  const rock = await pilot.evaluate((id) => window.beltTable.view.rocks[id], wreck);
  const at = await show(rock.x, rock.y, 5);
  await pilot.touchscreen.tap(at.x, at.y);
  await pilot.locator('.sheet:visible', { hasText: 'Wreck of Express' }).waitFor();
}

try {
  await beginWith(host, guest, server.resolvedUrls!.local[0], begin);
  await observe(pilot);
  const [, lost] = await until('Both should play', (a, b) => !a.pause && !b.pause && a.tick > begin.tick + 10);
  assert.deepEqual(lost.people, Array(PEOPLE).fill('stranded'), 'the other player knows that its people are stranded');
  // The ship from the lobby is in front, and the one with the beds is somewhere else.
  await pilot.evaluate((id) => window.watchBelt.lookAt(id, 5), ship);
  await pilot.touchscreen.tap(...(await pilot.evaluate((id) => {
    const at = window.watchBelt.world(window.beltTable.view.ships[id]);
    return [at.x, at.y] as [number, number];
  }, ship)));
  await openWreck();
  assert.equal((await see(pilot)).ship!.wrecks.includes(wreck), false, 'the airlocks are too far apart for boarding');
  assert.equal(await action(pilot, 'rescue').isEnabled(), true, 'the ship can fly to the wreck');
  await pictures('far');
  await tap(pilot, 'rescue');
  const [off, waiting] = await until('The ship should set out for the rescue', (a) => a.ship!.route > 0 && a.ship!.rescue === wreck);
  assert.equal(off.people.length, 0);
  assert.deepEqual(waiting.people, Array(PEOPLE).fill('stranded'));
  good('one order sends the ship to the wreck while the survivors remain with the other player');
  for (let i = 0; i < 45 && (await see(pilot)).ship!.rescue === wreck; i++) await host.evaluate(() => window.beltTable.skip(20));
  await until('It should lie beside the wreck', (a) => !a.ship!.route && a.ship!.wrecks.includes(wreck) && a.ship!.rescue === undefined);
  const [saved, left] = await until('Four should come aboard', (a) => a.people.filter((s) => s === 'aboard').length === PEOPLE);
  assert.equal(saved.dead, 0);
  assert.equal(left.people.length, 0, 'the survivors left their former company');
  const mid = await count();
  assert.deepEqual([rescuer, 1 - rescuer].map((i) => {
    const t = mid.colony!.people.tallies[i];
    return [t.rescued, t.dead];
  }), [[PEOPLE, 0], [0, 0]]);
  await pictures('aboard');
  good(`${PEOPLE} people came over from the other player's wreck`);

  await openTransfer(pilot, ship, 'station:' + station);
  await tap(pilot, 'approach');
  await until('The ship should fly to the colony', (a) => a.ship!.route > 0);
  // Without a thruster in front it turns round to brake, and turns once more when it is there.
  const arrived = (a: Seen) => a.ship!.near === station && !a.ship!.route;
  for (let i = 0; i < 40 && !arrived(await see(pilot)); i++) await host.evaluate(() => window.beltTable.skip(100));
  const [there, poor] = await until('It should get there', arrived);
  assert.equal(there.people.length, PEOPLE, 'nobody died on the way');
  await openTransfer(pilot, ship, 'station:' + station);
  await tap(pilot, 'manifest:passengers');
  await tap(pilot, 'selectAboard');
  await checkEstimate(pilot, ship);
  const ready = await count();
  await tap(pilot, 'sendTransfer');
  const [paid, still] = await until('Everybody should get off', (a) => !a.people.length);
  assert(paid.cash > there.cash, 'the pilot is paid');
  assert.equal(still.cash, poor.cash, 'the former owner earns nothing');
  const all = await count();
  await checkPayment(host, ready, all, rescuer, paid.cash - there.cash);
  assert.deepEqual([rescuer, 1 - rescuer].map((i) => {
    const t = all.colony!.people.tallies[i];
    return [t.rescued, t.delivered, t.dead];
  }), [[PEOPLE, PEOPLE, 0], [0, 0, 0]]);
  await pictures('paid');
  good(`they got off at the colony, and the ${role} got ${((paid.cash - there.cash) / 100).toFixed(2)} cr`);
  assert.deepEqual(errors, []);
  console.log('PASS', engine, 'rescue');
} catch (e) {
  await pictures('failed').catch(() => undefined);
  console.log('page errors:', errors);
  throw e;
} finally {
  await Promise.all(table.map((s) => s.browser.close()));
  await server.close();
}
process.exit(0);
