/** A colony match with the real host and no made-up state: the map with the colony on it, the goods, the rooms in the builder,
 * a first ship, closing and resuming, and the end of the clock. The launcher has no choice of mode yet, so the page
 * starts with colony as the default, see `colonyGame`. BELT_SHOTS keeps the pictures. --webkit runs it in WebKit.
 * `844`, `568`, `956` or `end` runs only that part, so that several can run side by side. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { GOOD_INFO, MODULES, buildableIn, goodsIn } from '../src/games/belt-foundry/shared';
import { foldersIn, pathTo } from '../src/games/belt-foundry/ui/tree';
import { action, observe, reveal, tap } from './belt-foundry-input';
import { colonyGame, launch, mode, shot, site, solo } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

assert.equal(mode, 'dev');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const problems: string[] = [];
const folders = foldersIn('colony');
const parts = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const wants = (part: string) => !parts.length || parts.includes(part);
const good = (what: string) => console.log('  ✓ ' + what);

async function phone(width: number, height: number) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await context.newPage();
  const cdp = engine === chromium ? await context.newCDPSession(p) : undefined;
  return { context, p, cdp };
}
const view = <T>(p: Page, read: (v: typeof window.watchBelt.view) => T) => p.evaluate(`(${read})(window.watchBelt.view)`) as Promise<T>;

async function screens() {
  const server = await site('dev', [colonyGame()]);
  const url = server.resolvedUrls!.local[0];
  for (const [width, height, edge] of [
    [844, 390, 47],
    [568, 320, 0],
    [956, 440, 62],
  ]) {
    if (!wants(String(width))) continue;
    const { context, p, cdp } = await phone(width, height);
    const name = (n: string) => `colony-${width}-${n}-${engine.name()}`;
    await launch(p, url, errors, true);
    await observe(p);
    await solo(p, 7, 1);
    const area = await viewport(p, cdp, width, height, edge);
    const look = async (n: string) => {
      await shot(p, name(n));
      problems.push(...(await flaws(p, area)).map((f) => name(n) + ': ' + f));
    };
    await p.waitForFunction(() => !!window.watchBelt.ship);
    const narrow = width <= 765;
    const start = await view(p, (v) => ({ mode: v.mode, tick: v.tick, clock: v.colony?.clock, stations: v.map.stations.map((s) => !!s.colony), people: Object.keys(v.colony?.people ?? {}).length }));
    assert.equal(start.mode, 'colony');
    assert.deepEqual(start.stations, [false, false, false, true], 'three exchanges, and the colony last');
    assert(start.clock!.ends > start.tick, 'a clock that runs');
    await look('map');

    // The colony from far, and from close by. Then a tap on it.
    for (const px of [2, 9]) {
      await p.evaluate((px) => window.watchBelt.lookAtPlace(window.watchBelt.view.map.stations.at(-1)!, px), px);
      await shot(p, name('town-' + px));
    }
    const at = await p.evaluate(() => window.watchBelt.place(window.watchBelt.view.map.stations.at(-1)!));
    await p.touchscreen.tap(at.x, at.y);
    await p.waitForTimeout(400);
    assert.match(await p.locator('.sheet').innerText(), /1 person lives there/);
    assert.equal(await action(p, 'transfer:depot').count(), 0, 'nobody has a depot at the colony');
    await look('town-tapped');
    await tap(p, 'close');

    // Every good of a colony match is in the order book, and has a page with what it is.
    await tap(p, 'resources');
    await tap(p, 'floor:market');
    for (const g of goodsIn('colony')) {
      await tap(p, 'good:' + g);
      const page = await p.locator('.exchange').innerText();
      assert(page.includes(GOOD_INFO[g].name), g);
      if (['water', 'food', 'cultures', 'lattice'].includes(g)) await look('market-' + g);
      // Here the list and the good take turns.
      if (narrow) await tap(p, 'list');
    }
    assert.equal(await action(p, 'good:' + 'warpCoil').count(), 0);
    await tap(p, 'floor:inventory').catch(() => undefined);
    await look('inventory');
    await tap(p, 'leaveMarket');

    // Every room of a colony match can be found through its folders, and none of the warp drive.
    await tap(p, 'build');
    for (const f of folders) await reveal(p, f.key);
    const rooms = buildableIn('colony');
    for (const t of rooms) {
      for (const key of pathTo(t, folders)) await reveal(p, key);
      assert(await action(p, 'part:' + t).isVisible(), MODULES[t].name);
    }
    const shown = await p.locator('.tree [data-part]').evaluateAll((all) => all.map((e) => e.getAttribute('data-part')));
    assert.deepEqual([...shown].sort(), [...rooms].sort());
    for (const t of ['cabin', 'cafeteria', 'recHall', 'greenhouse', 'denseStorage'] as const) {
      await tap(p, 'partInfo:' + t);
      await action(p, 'use:' + t).waitFor();
      await look('about-' + t);
      await tap(p, 'close');
    }
    await tap(p, 'leaveGrid');
    assert((await view(p, (v) => v.tick)) > start.tick, 'the match goes on');
    good(`${width}×${height}: map, colony, ${goodsIn('colony').length} goods, ${rooms.length} rooms`);
    await context.close();
  }
  await server.close();
}
/** Forty minutes in forty seconds. The host ends the match, the most cash wins, and the results can be read. */
async function end() {
  const quick = await site('dev', [colonyGame(1)]);
  const { context, p } = await phone(844, 390);
  await launch(p, quick.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await solo(p, 7, 1);
  await p.waitForFunction(() => window.watchBelt.view.result, undefined, { timeout: 90000 });
  const result = await view(p, (v) => ({ ...v.result!, ends: v.colony!.clock.ends }));
  assert.equal(result.reason, 'cash');
  assert.equal(result.tick, result.ends);
  await p.locator('.outcome').waitFor();
  const page = await p.locator('.outcome').innerText();
  assert.match(page, /Most cash when the time was up/);
  assert.doesNotMatch(page, /warp/i);
  await shot(p, 'colony-results-' + engine.name());
  good('the clock ends the match on cash, at its own tick');
  await context.close();
  await quick.close();
}
try {
  if (['844', '568', '956'].some(wants)) await screens();
  if (wants('end')) await end();
  assert.deepEqual(errors, []);
  assert.deepEqual(problems, []);
  console.log('PASS', engine.name());
} catch (e) {
  console.log('page errors:', errors, 'layout:', problems);
  throw e;
} finally {
  await browser.close();
}
process.exit(0);
