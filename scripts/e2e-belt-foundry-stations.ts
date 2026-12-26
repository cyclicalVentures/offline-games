/**
 * The market with several depots, by real touch: choosing one, comparing prices, buying where the goods will lie, and
 * finding that depot on the map. Two companies have four depots, four companies have two.
 *   npx tsx scripts/e2e-belt-foundry-stations.ts [--webkit] [--rivals=1]
 */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { flaws, viewport } from './belt-foundry-viewport';
import { launch, shot, site, solo } from './belt-foundry-play';
import { action, observe, tap } from './belt-foundry-input';
import { CREDIT } from '../src/games/belt-foundry/shared';
import { fmt } from '../src/games/belt-foundry/ui/icons';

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
  const wide = await p.locator('.stations button:visible, .elsewhere:visible').evaluateAll((all) =>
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
/** The best price of a good at a depot, as the page writes it. */
const best = async (good: 'iron' | 'steel', side: 'bids' | 'asks', at: number) => {
  const cents = await p.evaluate(([good, side, at]) => window.watchBelt.view.market[good][side].find(([, , where]) => where === at)?.[0], [good, side, at] as const);
  return cents === undefined ? '—' : fmt(cents / CREDIT);
};
try {
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await solo(p, 7, rivals);
  await p.waitForFunction(() => !!window.watchBelt.ship);
  const many = await p.evaluate(() => window.watchBelt.view.map.stations.length);
  assert.equal(many, rivals === 3 ? 2 : 4);
  // The station's traders go through their goods one by one in the first seconds.
  await p.waitForFunction((n) => new Set(window.watchBelt.view.market.iron.asks.map(([, , at]) => at)).size === n, many);
  const near = await p.evaluate(() => {
    const { view, ship } = window.watchBelt;
    const far = view.map.stations.map((s) => Math.hypot(s.x - ship!.x, s.y - ship!.y));
    return far.indexOf(Math.min(...far));
  });
  const other = near ? 0 : 1;
  for (const [w, h, left, right] of [[956, 440, 62, 0], [844, 390, 47, 47], [568, 320, 0, 0]]) {
    area = await viewport(p, cdp, w, h, left, right);
    const narrow = w <= 765;
    await key('resources');
    await key('floor:market');
    if (narrow && (await action(p, 'list').count())) await key('list');
    // The nearest depot is in front, and each says how far it is.
    assert.equal(await action(p, 'station:' + near).getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('.stations button').count(), many);
    assert.match(await text('.stations'), /Depot 1 [\d,.]+ cells Depot 2 [\d,.]+ cells/);
    await look('list', 'portfolio');
    await key('good:iron');
    assert.match(await text('.detail > .actions'), new RegExp(`Buy · ${await best('iron', 'asks', near)}`.replace('.', '\\.')));
    await p.locator('.elsewhere').first().scrollIntoViewIfNeeded();
    assert.equal(await p.locator('.elsewhere').count(), many - 1);
    await look('depth', 'side:buy');
    // From there to the other depot.
    await key('station:' + other);
    await p.waitForFunction((n) => document.querySelector(`[data-do="station:${n}"].elsewhere`), near);
    assert.match(await text('.detail > .actions'), new RegExp(`Buy · ${await best('iron', 'asks', other)}`.replace('.', '\\.')));
    await key('side:buy');
    await p.locator('[name=qty]').fill('2');
    assert.match(await text('.estimate'), new RegExp(`Arrives at Depot ${other + 1} \\([\\d,.]+ cells\\)\\. Transfer by bot\\.`));
    await look('ticket', 'review');
    const before = await me();
    await key('review');
    await key('submit');
    await p.waitForFunction(([at, n]) => (window.watchBelt.view.me.depot.stations[at].stock.iron ?? 0) === n, [other, (before.depot.stations[other].stock.iron ?? 0) + 2] as const);
    assert.deepEqual((await me()).depot.stations[near], before.depot.stations[near], 'nothing arrives anywhere else');
    assert.match(await text('.detail'), new RegExp(`Market · Depot ${other + 1}`), 'the order says where');
    if (narrow) await key('list');
    await key('portfolio');
    assert.match(await text('.sheet'), /at all depots together.*Depot 1.*Depot 2/);
    await look('account', 'close');
    await key('close');
    // The same resource in the inventory: what is dearer, making or buying, at this depot.
    await key('floor:inventory');
    if (narrow) await key('list');
    await key('resource:steel');
    assert.match(await text('.deal'), /Buy 6 steel .*Buy the ingredients for 6 .*Sell 6 steel/);
    assert.match(await text('.detail'), new RegExp(`At Depot ${other + 1} now`));
    await p.locator('.deal').scrollIntoViewIfNeeded();
    await look('make-or-buy', 'exchange:steel');
    if (narrow) await key('list');
    // And on the map: the ship and that depot, both in the window, and Approach goes there.
    await key('depot');
    assert.match(await text('.sheet h2'), new RegExp(`Depot ${other + 1}`));
    const [ship, depot] = await p.evaluate((at) => {
      const { ship, view } = window.watchBelt;
      return [window.watchBelt.world(ship!), window.watchBelt.world(view.map.stations[at])];
    }, other);
    const free = await p.evaluate(() => document.querySelector('.view-field')!.getBoundingClientRect().toJSON() as DOMRect);
    for (const at of [ship, depot]) assert(at.x > free.left && at.x < free.right && at.y > free.top && at.y < free.bottom, `in the window: ${JSON.stringify([at, free])}`);
    await look('map', 'approach');
    // A tap on the other one on the map opens that.
    await key('close');
    await key('center');
  }
  await key('resources');
  await key('depot');
  assert.match(await text('.sheet h2'), new RegExp(`Depot ${near + 1}`), 'the nearest one again');
  await key('approach');
  await p.waitForFunction((at) => {
    const { ship, view } = window.watchBelt;
    const [stop] = ship!.route;
    const s = view.map.stations[at];
    return stop?.kind === 'depot' && Math.hypot(stop.x - s.x, stop.y - s.y) < 2 * s.radius + 60000;
  }, near);
  assert.deepEqual(errors, []);
  console.log(`PASS stations ${engine.name()} with ${many} depots, ${looked} screens`);
} catch (e) {
  await shot(p, 'stations-failed');
  console.log(await text('.sheet').catch(() => ''), JSON.stringify((await me().catch(() => undefined))?.depot));
  throw e;
} finally {
  await browser.close();
  await server.close();
}
