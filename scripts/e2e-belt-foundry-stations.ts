/**
 * One market for three depots, by real touch: choosing where to fetch the goods, buying them, and finding that depot on the
 * map. The Colony is a separate destination.
 *   npx tsx scripts/e2e-belt-foundry-stations.ts [--webkit] [--colony] [--rivals=1]
 */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { flaws, viewport } from './belt-foundry-viewport';
import { launch, shot, site } from './belt-foundry-play';
import { enterAmount, action, choose, observe, tap } from './belt-foundry-input';
import { CREDIT } from '../src/games/belt-foundry/shared';
import { fmt } from '../src/games/belt-foundry/ui/icons';

const colony = process.argv.includes('--colony');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const rivals = Number(process.argv.find((a) => a.startsWith('--rivals='))?.slice(9) ?? 3);
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];
const p = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: 'block', viewport: { width: 956, height: 440 } });
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
const key = (k: string) => tap(p, k);
const text = (q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));
const me = () => p.evaluate(() => window.watchBelt.view.me);
let area = { left: 62, right: 0, top: 0, bottom: 21 };
let looked = 0;
async function look(name: string, primary = '') {
  const tag = `stations-${engine.name()}-${rivals}-${p.viewportSize()!.width}-${String(++looked).padStart(2, '0')}-${name}`;
  await shot(p, tag);
  assert.deepEqual(await flaws(p, area, primary), [], tag);
  // No words that run out of their button or into two lines.
  const wide = await p.locator('.places button:visible').evaluateAll((all) =>
    all.flatMap((e) =>
      [...e.querySelectorAll('b, small')]
        .filter((t) => {
          const range = document.createRange();
          range.selectNodeContents(t);
          const [box, own] = [range.getBoundingClientRect(), e.getBoundingClientRect()];
          return box.left < own.left - 0.5 || box.right > own.right + 0.5 || box.height > 1.9 * parseFloat(getComputedStyle(t).fontSize);
        })
        .map((t) => t.textContent),
    ),
  );
  assert.deepEqual(wide, [], tag);
}
/** The best price of a good, wherever it is, as the page writes it. */
const best = async (good: 'iron' | 'steel', side: 'bids' | 'asks') => {
  const prices = await p.evaluate(([good, side]) => window.watchBelt.view.market[good][side].map(([price]) => price), [good, side] as const);
  return prices.length ? fmt(Math[side === 'asks' ? 'min' : 'max'](...prices) / CREDIT) : '—';
};
try {
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  for (const k of ['solo', 'mode:' + (colony ? 'colony' : 'warp'), 'rivals:' + rivals]) await key(k);
  await p.locator('[name=seed]').fill('7');
  await key('start');
  await p.locator('canvas[data-surface=map]').waitFor();
  if (colony && await action(p, 'close').isVisible()) await key('close');
  await p.waitForFunction(() => !!window.watchBelt.ship);
  assert.deepEqual(await p.evaluate(() => window.watchBelt.view.map.stations.map(s => !!s.colony)),
    colony ? [false, false, false, true] : [false, false, false]);
  // The station's traders go through their goods one by one in the first seconds.
  await p.waitForFunction(() => new Set(window.watchBelt.view.market.iron.asks.map(([, , at]) => at)).size === 3);
  const near = await p.evaluate(() => {
    const { view, ship } = window.watchBelt;
    const far = view.map.stations.slice(0, 3).map((s) => Math.hypot(s.x - ship!.x, s.y - ship!.y));
    return far.indexOf(Math.min(...far));
  });
  let cursor = 0;
  for (const [w, h, left, right] of [[956, 440, 62, 0], [844, 390, 47, 47], [568, 320, 0, 0]]) {
    const other = (near + ++cursor) % 3;
    console.log('checking', w, 'near', near + 1, 'buy at', other + 1);
    area = await viewport(p, cdp, w, h, left, right);
    const narrow = w <= 765;
    await key('resources');
    await key('floor:market');
    if (narrow && (await action(p, 'list').count())) await key('list');
    assert.equal(await p.locator('.listing [aria-pressed]').count(), 0, 'one market, nothing to choose a depot by');
    await look('list', 'portfolio');
    await key('good:iron');
    const offer = async () => assert.match(await text('.detail > .actions'), new RegExp(`Buy · ${await best('iron', 'asks')}`.replace('.', '\\.')));
    await offer();
    await look('depth', 'side:buy');
    await key('side:buy');
    // The nearest depot is chosen already, and each says how far it is.
    const chosen = (at: number) => action(p, 'fetch:' + at).getAttribute('aria-pressed');
    for (const at of [0, 1, 2]) assert.equal(await chosen(at), String(at === near));
    assert.match(await text('.places'), /^Fetch at Depot 1 [\d,.]+ cells Depot 2 [\d,.]+ cells Depot 3 [\d,.]+ cells$/);
    await enterAmount(p, 'qty', '2');
    await action(p, 'fetch:' + other).scrollIntoViewIfNeeded();
    await key('fetch:' + other);
    await p.waitForFunction((at) => document.querySelector(`[data-do="fetch:${at}"]`)?.getAttribute('aria-pressed') === 'true', other);
    assert.match(await text('.estimate'), new RegExp(`(Your bots fetch them at|A freighter brings .* to) Depot ${other + 1}`));
    await choose(p, 'buyTo', 'depot');
    await look('ticket', 'submit');
    const before = await me();
    assert.match(await text('[data-do="fetch:' + other + '"]'), new RegExp(`Depot ${other + 1}\\s+[\\d,.]+ cells`));
    await key('submit');
    await p.waitForFunction(([at, n]) => (window.watchBelt.view.me.depot.stations[at].stock.iron ?? 0) === n, [other, (before.depot.stations[other].stock.iron ?? 0) + 2] as const, { timeout: 90000 });
    for (const i of [0, 1, 2].filter(i => i !== other))
      assert.deepEqual((await me()).depot.stations[i], before.depot.stations[i], 'nothing arrives anywhere else');
    await key('showOrders');
    assert.match(await text('.detail'), new RegExp(`Market · Depot ${other + 1}`), 'the order says where');
    if (narrow) await key('list');
    await key('portfolio');
    assert.match(await text('.sheet'), /across all depots.*Depot 1.*Depot 2.*Depot 3/);
    await look('account', 'close');
    await key('depot:' + other);
    assert.match(await text('.sheet h2'), new RegExp('Depot ' + (other + 1)));
    await look('selected', 'approach');
    await key('transfer:depot');
    const selector = colony ? 'transferWith' : 'peer';
    const destination = (i: number) => (colony ? 'station:' : 'depot:') + i;
    assert.match(await action(p, 'pick:' + selector).innerText(), new RegExp('Depot ' + (other + 1)));
    await choose(p, selector, destination((other + 1) % 3));
    assert.match(await action(p, 'pick:' + selector).innerText(), new RegExp('Depot ' + ((other + 1) % 3 + 1)));
    await look('transfer');
    await key(colony ? 'leaveMarket' : 'close');
    await key('center');
    await key('resources');
    // The same resource in the inventory: what is dearer, making or buying.
    await key('floor:inventory');
    if (narrow && (await action(p, 'list').count())) await key('list');
    await key('resource:steel');
    assert.match(await text('.deal'), /Buy 6 steel .*Buy the ingredients for 6 .*Sell 6 steel/);
    await p.locator('.deal').scrollIntoViewIfNeeded();
    await look('make-or-buy', 'exchange:steel');
    if (narrow) await key('list');
    // And on the map: the ship and the nearest depot, both in the window.
    await key('depot');
    assert.match(await text('.sheet h2'), new RegExp(`Depot ${near + 1}`));
    const [ship, depot] = await p.evaluate((at) => {
      const { ship, view } = window.watchBelt;
      return [window.watchBelt.world(ship!), window.watchBelt.world(view.map.stations[at])];
    }, near);
    const free = await p.evaluate(() => document.querySelector('.view-field')!.getBoundingClientRect().toJSON() as DOMRect);
    for (const at of [ship, depot]) assert(at.x > free.left && at.x < free.right && at.y > free.top && at.y < free.bottom, `in the window: ${JSON.stringify([at, free])}`);
    await look('map', 'approach');
    await key('close');
    await key('center');
  }
  await key('resources');
  await key('depot');
  await key('approach');
  await p.waitForFunction((at) => {
    const { ship, view } = window.watchBelt;
    const [stop] = ship!.route;
    const s = view.map.stations[at];
    return stop?.kind === 'depot' && Math.hypot(stop.x - s.x, stop.y - s.y) < 2 * s.radius + 60000;
  }, near);
  assert.deepEqual(errors, []);
  console.log(`PASS stations ${colony ? 'colony' : 'warp'} ${engine.name()} with ${rivals} rivals, ${looked} screens`);
} catch (e) {
  await shot(p, 'stations-failed');
  console.log('controls', await p.locator('[data-do]:visible').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-do')).slice(0, 50)));
  console.log(await text('.sheet').catch(() => ''), JSON.stringify((await me().catch(() => undefined))?.depot));
  throw e;
} finally {
  await browser.close();
  await server.close();
}
