/** Resources is one page: what you own, what it is and where it is, and the market. Real touch in one engine.
 * The list in the corner of the map gives way to the panel of a room, and is there again afterwards as it was. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { flaws, viewport } from './belt-foundry-viewport';
import { launch, shot, site, solo } from './belt-foundry-play';
import { enterAmount, choose, action, observe, tap } from './belt-foundry-input';
import { CELL, GOOD_INFO, goodsIn, type Good } from '../src/games/belt-foundry/shared';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];
const p = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
  viewport: { width: 956, height: 440 },
});
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
const key = (k: string) => tap(p, k);
const gone = async (k: string) => assert.equal(await action(p, k).count(), 0, k + ' should not be there');
const text = (q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));
const title = () => text('.exchange .trade-head h3');
const rocks = () =>
  p.evaluate(() => {
    const { view, ship } = window.watchBelt;
    return Object.entries(view.rocks)
      .map(([id, r]) => ({ id, ores: r.ores, stock: r.live ? r.stock : null, far: Math.hypot(r.x - ship!.x, r.y - ship!.y) }))
      .sort((a, b) => a.far - b.far);
  });
let step = 0;
let area = { left: 62, right: 0, top: 0, bottom: 21 };
async function look(name: string, primary = '') {
  const tag = `resources-${engine.name()}-${p.viewportSize()!.width}-${String(++step).padStart(2, '0')}-${name}`;
  await shot(p, tag);
  assert.deepEqual(await flaws(p, area, primary), [], tag);
}
try {
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  area = await viewport(p, cdp, 956, 440, 62, 0);
  await observe(p);
  await tap(p, 'practice');
  await action(p, 'resources').waitFor();
  await key('resources');
  await key('resource:iron');
  await gone('floor:market');
  await gone('exchange:iron');
  await look('lesson', 'leaveMarket');
  await key('leaveMarket');
  await key('skip');
  await action(p, 'solo').waitFor();
  await solo(p);
  await p.waitForFunction(() => !!window.watchBelt.ship);

  // A few more kinds, so that the corner list is longer than its place.
  await key('resources');
  await key('floor:market');
  for (const g of ['copper', 'silica', 'ice', 'carbon'] as const) {
    await key('good:' + g);
    await key('side:buy');
    await enterAmount(p, 'qty', '2');
    await key('fetch:0');
    await choose(p, 'buyTo', 'depot');
    await key('submit');
    await p.waitForFunction((g) => window.watchBelt.view.me.depot.stations[0].stock[g] === 2, g, { timeout: 90000 });
    await key('market:book');
  }
  await key('leaveMarket');

  for (const [w, h, left, right] of [
    [956, 440, 62, 0],
    [844, 390, 47, 47],
    [568, 320, 0, 0],
  ]) {
    area = await viewport(p, cdp, w, h, left, right);
    const narrow = w <= 765;
    // One way in. The old buttons are gone.
    await gone('find');
    await gone('exchange');
    await look('map', 'resources');
    // What the numbers count stays readable while the list scrolls by itself.
    const corner = await p.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.stores')!;
      const scope = panel.querySelector<HTMLElement>('[data-do=stores] small')!;
      const list = panel.querySelector<HTMLElement>('.stock')!;
      const whole = () => {
        const [a, b] = [scope.getBoundingClientRect(), panel.getBoundingClientRect()];
        const at = document.elementFromPoint(a.left + 5, a.top + a.height / 2);
        return a.top >= b.top && a.bottom <= b.bottom && a.right <= b.right && scope.scrollWidth <= scope.clientWidth && scope === at;
      };
      const top = whole();
      list.scrollTop = 9999;
      const bottom = whole();
      const { width, height } = panel.getBoundingClientRect();
      const cut = [...list.querySelectorAll<HTMLElement>('span > span')].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth);
      const names = [...list.querySelectorAll<HTMLElement>('[data-key]')].map((e) => e.innerText.replace(/\s+/g, ' '));
      const result = { scope: scope.innerText, top, bottom, width, height, scrolled: list.scrollTop, cut: cut.map((e) => e.innerText), names };
      list.scrollTop = 0;
      return result;
    });
    assert.equal(corner.scope, 'Ships + depot');
    assert(corner.top && corner.bottom, 'the scope line is whole and stays');
    assert(corner.width <= Math.max(w * 0.2, 128) && corner.height <= h * 0.5, JSON.stringify(corner));
    assert.deepEqual(corner.cut, [], 'every name fits');
    if (narrow) assert(corner.scrolled > 0, 'the list is longer than its place here');
    console.log(w, Math.round(corner.width), Math.round(corner.height), corner.names.join(', '));
    // A room that was tapped is in sight beside its panel, whether the list was open or folded.
    const list = p.locator('.stores');
    const state = () =>
      list.evaluate((e) => [getComputedStyle(e).visibility, e.querySelector('[data-do=stores]')!.getAttribute('aria-expanded'), e.querySelector('.stock')?.scrollTop, e.getBoundingClientRect().right]);
    for (const [folded, cross] of [[false, true], [true, false], [false, false]]) {
      if (folded) await key('stores');
      await list.evaluate((e) => e.querySelector('.stock')?.scrollTo(0, 20));
      const before = await state();
      assert.deepEqual(before.slice(0, 2), ['visible', String(!folded)]);
      await p.evaluate(() => window.watchBelt.lookAt(undefined, 30));
      // The one nearest to where the panel will be, see `--side` in ui/bridge.css. The list used to stand there.
      const edge = w - area.right - (w > 740 ? Math.min(345, w * 0.41) : Math.min(315, w * 0.51)) - 12;
      const rooms = await p.evaluate(() => window.watchBelt.rooms);
      const [room] = rooms
        .filter((r) => !['corridor', 'wedge', 'plating'].includes(r.type) && r.x < edge && r.x > area.left + 70 && r.y > 60 && r.y < h - 85)
        .sort((a, b) => b.x - a.x);
      assert(room, 'a room beside the panel');
      await p.touchscreen.tap(room.x, room.y);
      await p.locator('.sheet').waitFor();
      const seen = await p.evaluate((id) => {
        const { x, y } = window.watchBelt.rooms.find((r) => r.id === id)!;
        // Its middle and what is around it, a little less than a cell away.
        return [[0, 0], [-20, 0], [20, 0], [0, -20], [0, 20]].map(([dx, dy]) => (document.elementFromPoint(x + dx, y + dy) as HTMLElement).dataset.surface);
      }, room.id);
      assert.deepEqual(seen, Array(5).fill('map'), `${room.type} at ${Math.round(room.x)},${Math.round(room.y)} is covered`);
      if (cross) await look('room', 'close');
      if (cross) await key('close');
      // Or a tap on the sky beside it. A rock there opens its own panel, so the next place is tried.
      else
        for (const [x, y] of [[0.3, 0.2], [0.2, 0.8], [0.4, 0.75], [0.35, 0.25], [0.15, 0.6]]) {
          await p.evaluate(() => window.watchBelt.lookAt(undefined, 9));
          await p.touchscreen.tap(area.left + 55 + x * (edge - area.left), y * h);
          await p.waitForTimeout(300);
          if (!(await p.locator('.sheet').count())) break;
        }
      await p.locator('.sheet').waitFor({ state: 'hidden' });
      await shot(p, `resources-${engine.name()}-${w}-after-${folded ? 'folded' : cross ? 'cross' : 'sky'}`);
      assert.deepEqual(await state(), before, 'the list is as it was');
      if (folded) await key('stores');
    }
    assert.deepEqual((await state()).slice(0, 2), ['visible', 'true']);
    await key('center');
    await key('resources');
    await look('inventory', 'leaveMarket');
    const owned = await p.evaluate(() => window.watchBelt.view.me.owned);
    for (const g of goodsIn('warp')) {
      const b = action(p, 'resource:' + g);
      assert((await b.getAttribute('aria-label'))?.startsWith(`${GOOD_INFO[g].name}, ${owned[g] ? owned[g] + ' owned' : 'none'}`));
      assert.equal(await b.evaluate((e) => e.classList.contains('none')), !owned[g], g);
    }
    // Grey ones open too.
    const none = goodsIn('warp').find((g) => !owned[g] && g === 'stellium')!;
    await key('resource:' + none);
    assert.equal(await title(), GOOD_INFO[none].name);
    assert.match(await text('.inventory .trade-head'), /You have none/);
    if (narrow) await gone('resource:iron');

    // From a recipe to an ingredient, then to the market of the same thing and back.
    if (narrow) await key('list');
    await key('resource:control');
    assert.match(await text('.detail'), /Recipe.*Fabricator II or higher · 10 seconds for one batch.*Used to make.*Fabricator III.*Ore it takes/);
    await look('control', 'exchange:control');
    await key('exchange:control');
    assert.equal(await title(), GOOD_INFO.control.name);
    const book = await p.evaluate(() => window.watchBelt.view.market.control);
    // Shared depth at all depots.
    const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
    assert.match(await text('.book-title + .depth'), new RegExp(`Bids ${total(book.depth.bids)} units.*Asks ${total(book.depth.asks)} units`));
    await look('book', 'side:buy');
    await key('floor:inventory');
    assert.equal(await title(), GOOD_INFO.control.name);
    await key('floor:market');
    assert.equal(await title(), GOOD_INFO.control.name);
    await key('resource:control');
    assert.match(await text('.detail'), /Ore it takes/);

    // An order that was begun waits while the player looks something up.
    await key('exchange:control');
    await key('side:buy');
    await enterAmount(p, 'qty', '3');
    for (const [kind, fields] of [
      ['limit', ['price']],
      ['stop', ['budget', 'trigger']],
      ['stopLimit', ['price', 'trigger']],
      ['market', ['budget']],
    ] as const) {
      await choose(p, 'kind', kind);
      for (const name of ['price', 'budget', 'trigger'] as const)
        assert.equal(await p.locator(`[name=${name}]`).count(), (fields as readonly string[]).includes(name) ? 1 : 0, kind + ' ' + name);
    }
    await look('ticket', 'submit');
    await key('floor:inventory');
    await key('floor:market');
    assert.equal(await p.locator('[name=qty]').inputValue(), '3');
    await key('leaveMarket');

    // Buying shows up in the inventory, with the place.
    const before = await p.evaluate(() => window.watchBelt.view.me);
    await key('resources');
    await key('resource:iron');
    await key('exchange:iron');
    await key('side:buy');
    await enterAmount(p, 'qty', '2');
    await key('fetch:0');
    await choose(p, 'buyTo', 'depot');
    await key('submit');
    await p.waitForFunction((n) => (window.watchBelt.view.me.depot.stations[0].stock.iron ?? 0) === n, (before.depot.stations[0].stock.iron ?? 0) + 2, { timeout: 90000 });
    await key('floor:inventory');
    const now = await p.evaluate(() => window.watchBelt.view.me);
    assert.match(await text('.inventory .trade-head'), new RegExp('You have ' + now.owned.iron + '$'));
    assert.match(await text('.where'), new RegExp('Depot 1\\s+' + now.depot.stations[0].stock.iron));
    assert(now.cash < before.cash);

    // Where the ore is: nearest first, exact in sight, only the kind out of sight.
    const listed = async (g: Good) => {
      const known = (await rocks()).filter((r) => r.ores.includes(g)).slice(0, 5);
      const rows = p.locator('.inventory [data-do^="site:"]');
      const labels = await rows.evaluateAll((all) => all.map((e) => [(e as HTMLElement).dataset.do, e.getAttribute('aria-label')]));
      assert.deepEqual(
        labels.map(([to]) => to),
        known.map((r) => 'site:' + r.id),
      );
      known.forEach((r, i) => assert.match(labels[i][1]!, r.stock ? new RegExp(`, ${r.stock[g]} units, `) : /amount unknown/));
      return known;
    };
    const [near] = await listed('iron');
    assert(near.stock, 'the first rock is in sight');
    await action(p, 'site:' + near.id).scrollIntoViewIfNeeded();
    await look('iron', 'exchange:iron');
    await key('site:' + near.id);
    await action(p, 'mine').waitFor();
    await gone('leaveMarket');
    assert.equal(await action(p, 'resource:iron').getAttribute('aria-label'), `Iron ore, ${near.stock.iron} units`);
    await look('rock', 'mine');
    // From the rock to the ore and back to the rock.
    await key('resource:iron');
    await key('leaveMarket');
    await action(p, 'mine').waitFor();
    await key('close');

    const far = (await rocks()).find((r) => !r.stock && r.ores.length);
    if (far) {
      const [g] = far.ores;
      await key('resources');
      await key('resource:' + g);
      const known = await listed(g);
      const hidden = known.find((r) => !r.stock);
      if (hidden) {
        await key('site:' + hidden.id);
        await action(p, 'resource:' + g).waitFor();
        assert.equal(await action(p, 'resource:' + g).getAttribute('aria-label'), GOOD_INFO[g].name + ', amount unknown');
        await look('rock-out-of-sight');
        await key('close');
      } else await key('leaveMarket');
    }
    // The depot, wherever it is.
    await key('resources');
    await key('depot');
    await action(p, 'approach').waitFor();
    await look('depot', 'close');
    await key('exchange');
    await look('market', 'floor:inventory');
    await key('leaveMarket');
    await key('close');
    await key('center');
  }
  assert.deepEqual(errors, []);
  console.log('PASS Resources with inventory and market,', engine.name(), step, 'screens checked, cell', CELL);
} catch (e) {
  console.error(e, errors);
  await shot(p, 'resources-failed-' + engine.name());
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
