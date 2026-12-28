/** Two phones in one colony match, from the lobby to the end of the clock and past it: the host picks Colony and 30 minutes, the
 * guest sees that, both play, both read the same result, only the host can add 20 minutes, and both go on in the same match,
 * also after the guest's page was opened again. A minute of the clock takes four seconds here until the match is over, so that
 * nobody waits for half an hour. The 20 minutes that are added have their full length.
 *   --webkit   both phones with Safari's engine, or --engines=webkit,chromium for the host and the guest. BELT_SHOTS keeps the pictures. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Plugin } from 'vite';
import { EXTRA_MINUTES, GOODS, VOLUME_TICKS } from '../src/games/belt-foundry/shared';
import { problems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { NAMES, comeBack, home, joinLobby, key, openBelt, phones, tap, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { engines } from './belt-foundry-trip';

const pair = engines();
const engine = pair.join('-');
const began = Date.now();
const good = (what: string) => console.log(`  ✓ ${((Date.now() - began) / 1000).toFixed(0)}s ${what}`);
const quick: Plugin = {
  name: 'belt-quick-clock',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/belt-foundry/core/colony/clock.ts')) return;
    assert(code.includes('ticks(minutes * 60)'));
    return code.replace('ticks(minutes * 60)', 'ticks(minutes * 4)');
  },
};
const errors: string[] = [];
const server = await site('dev', [quick]);
const origin = server.resolvedUrls!.local[0];
const table = await phones(2, errors, pair);
const [host, guest] = table.map((s) => s.page);
const both = <T>(work: (p: Page) => Promise<T>) => Promise.all([host, guest].map(work));
const see = (p: Page) =>
  p.evaluate(() => {
    const v = window.beltTable.view;
    const { pause, match } = window.beltTable.state!;
    return { match, pause: !!pause, mode: v.mode, tick: v.tick, clock: v.colony!.clock, result: v.result, cash: v.me.cash, seat: v.seat, ship: window.beltTable.ship };
  });
async function until(what: string, done: (a: Awaited<ReturnType<typeof see>>[]) => boolean, limit = 60_000) {
  let last = await both(see);
  for (const end = Date.now() + limit; !done(last); last = await both(see)) {
    if (Date.now() > end) throw Error(`${what}, but: ${JSON.stringify(last)}`);
    await host.waitForTimeout(200);
  }
  return last;
}
const pictures = (n: string) => both((p) => shot(p, `extend-${engine}-${n}-${p === host ? 'host' : 'guest'}`));
const count = async () => {
  const all = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual(problems(all), []);
  return all;
};

try {
  await Promise.all([host, guest].map((p, i) => home(p, origin, NAMES[i])));
  await joinLobby(host, [guest]);
  await openBelt(host, 'host');
  await openBelt(guest, 'guest');
  await both(watch);
  // Wait for the guest to join before tapping a mode in the host's redrawn lobby.
  await host.locator('.bf', { hasText: 'Waiting for ' + NAMES[1] + '.' }).waitFor();
  await tap(host, 'mode:colony');
  await tap(host, 'minutes:30');
  await tap(host, 'rivals:0');
  await host.locator('input[name=seed]').fill('7');
  await guest.locator('.bf', { hasText: 'Colony Expedition · 30 min · 0 rivals' }).waitFor();
  await pictures('lobby');
  await both((p) => tap(p, 'ready'));
  await host.locator('[data-do=start]:enabled').waitFor();
  await tap(host, 'start');
  await both((p) => p.locator('canvas[data-surface=map]').waitFor());
  const first = await until('Both should play', (a) => a.every((s) => s && !s.pause && s.tick > 10));
  assert.deepEqual(first.map((s) => s.mode), ['colony', 'colony']);
  assert.deepEqual(first[0].clock, first[1].clock);
  assert.notEqual(first[0].ship, first[1].ship);
  good('the host picked Colony and 30 minutes, the guest saw it, and both play');

  // Both fly. One of them has more cash in the end.
  const go = (p: Page, station: number) => p.evaluate(([station]) => window.beltTable.order({ type: 'visitDepot', ship: window.beltTable.ship, station, queue: false }), [station]);
  assert((await go(host, 0)).ok && (await go(guest, 1)).ok);
  const bid = await guest.evaluate(() => window.beltTable.order({ type: 'placeOrder', kind: 'market', side: 'buy', good: 'iron', station: 0, qty: 5, limit: null, stop: null, maxSpend: null }));
  assert(bid.ok, JSON.stringify(bid));
  await until('Iron should cost the guest something', (a) => a[1].cash < a[0].cash);

  await host.evaluate(() => window.beltTable.skip(700));
  const over = await until('Both should see the end', (a) => a.every((s) => s.result));
  assert.deepEqual(over[0].result, over[1].result);
  assert.equal(over[0].result!.reason, 'cash');
  assert.deepEqual(over[0].result!.winners, [0]);
  assert.equal(over[0].result!.tick, over[0].clock.ends);
  await both((p) => p.locator('.outcome').waitFor());
  const [won, lost] = await both((p) => p.locator('.outcome').innerText());
  assert.match(won, /You won/);
  assert.doesNotMatch(lost, /You won/);
  assert.equal(await key(guest, 'extend').count(), 0, 'only the host can add time');
  const asked = await guest.evaluate(() => window.beltTable.order({ type: 'extend' }));
  assert.equal(asked.ok, false, 'the host does not take that order from a guest either');
  await pictures('over');
  const final = await count();
  // This accelerated match ends before the first rolling cutoff. The
  // independent all-time book totals must match for every good and seat.
  assert(final.tick < VOLUME_TICKS);
  for (const volumes of await both(p => p.evaluate(() => window.beltTable.view.volumes))) {
    assert.deepEqual(volumes, final.volumes!.totals);
    assert((volumes!.market.iron ?? 0) >= 5);
    GOODS.forEach((g, i) => assert.equal(volumes!.market[g] ?? 0, final.books[i].volume));
  }
  good('both phones counted each exchange fill once, including the guest purchase');
  await both(p => tap(p, 'startingMap'));
  for (const opening of await both(p => p.evaluate(() => window.beltTable.view.report?.startingMap)))
    assert.deepEqual(opening, final.startingMap);
  await pictures('starting-map');
  await both(p => tap(p, 'showColony'));
  await pictures('starting-colony');
  await tap(host, 'startMapBack');
  // Leave the guest inspecting the start while the host extends the match.
  good('the clock ran out, and both read the same result');

  await tap(host, 'extend');
  const more = await until('Both should go on', (a) => a.every((s) => !s.result && s.tick > over[0].tick + 20));
  for (const s of more) {
    assert.equal(s.match, first[0].match);
    assert.equal(s.clock.ends, over[0].result!.tick + EXTRA_MINUTES * 600);
  }
  await both((p) => p.locator('.outcome').waitFor({ state: 'hidden' }));
  await guest.locator('dialog.starting-map').waitFor({ state: 'detached' });
  for (const report of await both(p => p.evaluate(() => window.beltTable.view.report))) assert.equal(report, undefined);
  await pictures('extended');
  assert((await go(host, 1)).ok && (await go(guest, 0)).ok, 'both can give orders again');
  good('the host added 20 minutes, and both go on in the same match');

  // The guest opens the page again, and finds the same match with the longer clock.
  await comeBack(host, guest, origin);
  const back = await until('Both should play again', (a) => a.every((s) => !s.pause && s.tick > more[0].tick + 20));
  assert.deepEqual(back[0].clock, back[1].clock);
  assert.equal(back[1].match, first[0].match);
  const after = await guest.evaluate(() => window.beltTable.view.volumes);
  assert((after?.market.iron ?? 0) >= final.volumes!.totals.market.iron!);
  await count();
  good('the guest came back to the same match with the same clock');
  assert.deepEqual(errors, []);
  console.log('PASS', engine, 'two phones');
} catch (e) {
  await pictures('failed').catch(() => undefined);
  console.log('page errors:', errors);
  throw e;
} finally {
  await Promise.all(table.map((s) => s.browser.close()));
  await server.close();
}
process.exit(0);
