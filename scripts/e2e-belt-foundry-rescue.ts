/** Two phones, and people who wait in a wreck. The guest's passenger ship is in pieces far from everything, with four people in it.
 * The host's player sees the wreck, flies there, takes the people aboard, brings them to the colony and is paid. The guest learns
 * nothing about how they are after that, and earns nothing. How the ship was lost is made in belt-foundry-trip.ts.
 *   --webkit, --engines=webkit,chromium, --match=...  as in e2e-belt-foundry-guest.ts. BELT_SHOTS keeps the pictures. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { CELL } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { PEOPLE, beginWith, engines, openTransfer, rescueMatch } from './belt-foundry-trip';

const pair = engines();
const engine = pair.join('-');
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
const { state: begin, wreck, ship } = rescueMatch(process.argv.find((a) => a.startsWith('--match='))?.slice(8));
const { station } = begin.colony!;
good('the match to begin from');

const errors: string[] = [];
const server = await site('dev');
const table = await phones(2, errors, pair);
const [host, guest] = table.map((s) => s.page);
const both = <T>(work: (p: Page) => Promise<T>) => Promise.all([host, guest].map(work));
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
      ship: s?.own ? { near: s.near.station, wrecks: s.near.wrecks ?? [], route: s.route.length, free: s.life?.free } : null,
    };
  }, ship);
type Seen = Awaited<ReturnType<typeof see>>;
async function until(what: string, done: (host: Seen, guest: Seen) => boolean, limit = 25_000) {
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
  host.evaluate(([x, y, px]) => {
    window.watchBelt.lookAtPlace({ x, y }, px);
    return window.watchBelt.world({ x, y });
  }, [x, y, px]);
async function openWreck() {
  if (await action(host, 'close').isVisible()) await tap(host, 'close');
  const rock = await host.evaluate((id) => window.beltTable.view.rocks[id], wreck);
  const at = await show(rock.x, rock.y, 5);
  await host.touchscreen.tap(at.x, at.y);
  await host.locator('.sheet:visible', { hasText: 'Wreck of Express' }).waitFor();
}

try {
  await beginWith(host, guest, server.resolvedUrls!.local[0], begin);
  await observe(host);
  const [, lost] = await until('Both should play', (a, b) => !a.pause && !b.pause && a.tick > begin.tick + 10);
  assert.deepEqual(lost.people, Array(PEOPLE).fill('stranded'), 'the guest knows that its people are stranded');
  // The ship from the lobby is in front, and the one with the beds is somewhere else.
  await host.evaluate((id) => window.watchBelt.lookAt(id, 5), ship);
  await host.touchscreen.tap(...(await host.evaluate((id) => {
    const at = window.watchBelt.world(window.beltTable.view.ships[id]);
    return [at.x, at.y] as [number, number];
  }, ship)));
  await openWreck();
  assert.equal(await action(host, 'rescue').isEnabled(), false, 'it is too far away');
  await pictures('far');
  good('the host sees the wreck with people in it, too far away for a rescue');

  await tap(host, 'close');
  const [rock, from] = await host.evaluate(([w, s]) => [window.beltTable.view.rocks[w], window.beltTable.view.ships[s]].map(({ x, y }) => ({ x, y })), [wreck, ship]);
  const far = Math.hypot(from.x - rock.x, from.y - rock.y);
  // A bot reaches 45 cells from airlock to airlock, and those can be at the far ends of both.
  const beside = 25 * CELL;
  const at = await show(rock.x + ((from.x - rock.x) / far) * beside, rock.y + ((from.y - rock.y) / far) * beside, 5);
  await tap(host, 'move');
  await host.touchscreen.tap(at.x, at.y);
  await until('The ship should set out', (a) => a.ship!.route > 0);
  for (let i = 0; i < 30 && (await see(host)).ship!.route; i++) await host.evaluate(() => window.beltTable.skip(20));
  await until('It should lie beside the wreck', (a) => !a.ship!.route && a.ship!.wrecks.includes(wreck));
  await openWreck();
  await tap(host, 'rescue');
  const [saved, left] = await until('Four should come aboard', (a) => a.people.filter((s) => s === 'aboard').length === PEOPLE);
  assert.equal(saved.dead, 0);
  assert.equal(left.people.length, 0, 'the guest has nobody any more');
  const mid = await count();
  assert.deepEqual(mid.colony!.people.tallies.slice(0, 2).map((t) => [t.rescued, t.dead]), [[PEOPLE, 0], [0, 0]]);
  await pictures('aboard');
  good(`${PEOPLE} people came over from the wreck of the guest's ship`);

  await openTransfer(host, ship, 'station:' + station);
  await tap(host, 'approach');
  await until('The ship should fly to the colony', (a) => a.ship!.route > 0);
  // Without a thruster in front it turns round to brake, and turns once more when it is there.
  const arrived = (a: Seen) => a.ship!.near === station && !a.ship!.route;
  for (let i = 0; i < 40 && !arrived(await see(host)); i++) await host.evaluate(() => window.beltTable.skip(100));
  const [there, poor] = await until('It should get there', arrived);
  assert.equal(there.people.length, PEOPLE, 'nobody died on the way');
  await openTransfer(host, ship, 'station:' + station);
  await tap(host, 'manifest:passengers');
  await tap(host, 'selectAboard');
  await tap(host, 'sendTransfer');
  const [paid, still] = await until('Everybody should get off', (a) => !a.people.length);
  assert(paid.cash > there.cash, 'the host is paid');
  assert.equal(still.cash, poor.cash, 'the guest is not');
  const all = await count();
  assert.deepEqual(all.colony!.people.tallies.slice(0, 2).map((t) => [t.rescued, t.delivered, t.dead]), [[PEOPLE, PEOPLE, 0], [0, 0, 0]]);
  await pictures('paid');
  good(`they got off at the colony, and the host got ${((paid.cash - there.cash) / 100).toFixed(0)} cr`);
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
