/** The split Mine control on a small phone, with taps only. A ship at work gets a rock after its route, a depot after that, and
 * another rock ahead of everything. It mines that one first. Its stops stay on the map next to those of a second ship, with
 * either of them selected and after the game was closed and opened again. Mine alone then replaces the route. */
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { CELL, type OwnShipView } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { colonyGame, launch, shot, site, solo } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const colony = process.argv.includes('--colony');
const name = colony ? 'colony' : 'warp';
const errors: string[] = [];
const server = await site('dev', colony ? [colonyGame()] : []);
const browser = await chromium.launch();
const good = (what: string) => console.log('  ✓', what);
/** Both own ships, the one with a drill first. */
const fleet = (p: Page) => p.evaluate(() => {
  const v = window.watchBelt.view;
  return Object.entries(v.ships).filter(([, s]) => s.own).map(([id, own]) => {
    const s = own as OwnShipView;
    return { id: +id, x: s.x, y: s.y, drill: Object.values(s.modules).some((m) => m.type === 'drill'), stock: s.cargo.stock,
      route: s.route.map(({ kind, target, x, y }) => ({ kind, target, x, y })) };
  }).sort((a, b) => Number(b.drill) - Number(a.drill));
});
type Ship = Awaited<ReturnType<typeof fleet>>[number];
const line = (s: Ship) => s.route.map((w) => w.kind + (w.target ?? '')).join(' ');
const until = async (p: Page, what: string, ready: (miner: Ship, other: Ship) => boolean, seconds = 20) => {
  for (let i = 0; i < seconds * 4; i++) {
    const [miner, other] = await fleet(p);
    if (ready(miner, other)) return miner;
    await p.waitForTimeout(250);
  }
  assert.fail(what + ': ' + JSON.stringify(await fleet(p)));
};
/** Every number that the map really paints, with its color and place on the screen. */
const listen = (p: Page) => p.addInitScript(() => {
  const { fillText } = CanvasRenderingContext2D.prototype;
  const seen: { text: string; color: string; x: number; y: number; at: number }[] = [];
  Object.assign(window, { painted: seen });
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...more) {
    if (/^\d$/.test(text) && this.canvas instanceof HTMLCanvasElement && this.canvas.dataset.surface === 'map') {
      const m = this.getTransform(), r = this.canvas.getBoundingClientRect(), k = this.canvas.width / r.width;
      seen.push({ text, color: String(this.fillStyle), x: r.left + (m.a * x + m.c * y + m.e) / k, y: r.top + (m.b * x + m.d * y + m.f) / k, at: performance.now() });
      if (seen.length > 600) seen.splice(0, 300);
    }
    return fillText.call(this, text, x, y, ...more);
  };
});
try {
  const p = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const cdp = await p.context().newCDPSession(p);
  await listen(p);
  await launch(p, server.resolvedUrls!.local[0], errors);
  const size = (w: number, h: number, edge: number) => viewport(p, cdp, w, h, edge);
  let area = await size(568, 320, 0);
  const look = async (stage: string, primary = '') => {
    await p.waitForTimeout(250);
    await shot(p, name + '-' + stage);
    errors.push(...(await flaws(p, area, primary)).map((issue) => name + ' ' + stage + ' ' + issue));
  };
  /** Which stops of a ship are on the map, by their numbers where they belong. The color says whether the ship is selected. */
  const stops = async (which: 0 | 1) => {
    const all = await fleet(p), { route } = all[which];
    const spread = all.flatMap((s) => s.route);
    const [left, right, top, bottom] = [Math.min(...spread.map((w) => w.x)), Math.max(...spread.map((w) => w.x)),
      Math.min(...spread.map((w) => w.y)), Math.max(...spread.map((w) => w.y))];
    const mid = { x: (left + right) / 2, y: (top + bottom) / 2 };
    // All of them have to fit on the free part of the map.
    const px = Math.min(3, (CELL * 330) / (right - left), (CELL * 130) / (bottom - top));
    return p.evaluate(({ route, mid, px }) => {
      const painted = Reflect.get(window, 'painted') as { text: string; color: string; x: number; y: number }[];
      painted.length = 0;
      window.watchBelt.lookAtPlace(mid, px);
      return route.map((w, i) => {
        const at = window.watchBelt.place(w);
        return painted.find((n) => n.text === String(i + 1) && Math.hypot(n.x - at.x, n.y - at.y) < 3)?.color ?? 'missing';
      });
    }, { route, mid, px });
  };
  /** Taps a rock on the map, which opens its panel. */
  const openRock = async (id: number) => {
    if (await action(p, 'close').count()) await tap(p, 'close');
    const at = await p.evaluate((id) => {
      const r = window.watchBelt.view.rocks[id];
      window.watchBelt.lookAtPlace({ x: r.x, y: r.y }, 4);
      return window.watchBelt.place({ x: r.x, y: r.y });
    }, id);
    await p.touchscreen.tap(at.x, at.y);
    await action(p, 'automation:mine:' + id).waitFor();
  };
  await solo(p);
  await observe(p);
  await p.waitForFunction(() => { try { return !!window.watchBelt.ship; } catch { return false; } });
  if (await action(p, 'close').count()) await tap(p, 'close');
  const start = await until(p, 'opening order', (s) => s.route[0]?.kind === 'mine');
  const first = start.route[0].target!;
  const [second, third] = await p.evaluate(({ first, x, y }) => Object.entries(window.watchBelt.view.rocks)
    .filter(([id, r]) => +id !== first && r.kind === 'asteroid').map(([id, r]) => ({ id: +id, far: Math.hypot(r.x - x, r.y - y) }))
    .sort((a, b) => a.far - b.far).map(({ id }) => id), { first, x: start.x, y: start.y });

  // One control: a large button and two icons with a single outline.
  await openRock(second);
  const group = p.locator('.split-action').filter({ has: action(p, 'mine') });
  assert.equal(await group.getAttribute('role'), 'group');
  assert.equal(await group.getAttribute('aria-label'), 'Mine this asteroid');
  assert.deepEqual(await group.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label'))),
    ['Mine now', 'Mine first, then the rest of the route', 'Mine after the rest of the route']);
  assert.equal(await action(p, 'queue').count(), 0);
  for (const [w, h, edge] of [[844, 390, 47], [956, 440, 62], [568, 320, 0]]) {
    area = await size(w, h, edge);
    await look('rock-' + w, 'mine');
    const boxes = await group.locator('button').evaluateAll((all) => all.map((b) => {
      const { left, right, top, height, width } = b.getBoundingClientRect();
      return { left, right, top, height, width };
    }));
    const at = w + ' ' + JSON.stringify(boxes);
    assert.ok(boxes[0].width > boxes[1].width && boxes[0].width > boxes[2].width, at);
    const auto = (await action(p, 'automation:mine:' + second).boundingBox())!;
    assert.equal(auto.y, boxes[0].top, 'Auto mine beside it at ' + at);
    for (const i of [1, 2]) assert.ok(Math.abs(boxes[i].left - boxes[i - 1].right) < 1 && boxes[i].top === boxes[0].top && boxes[i].height === boxes[0].height, at);
  }
  good('one Mine control with two icons, whole on every phone size');

  await tap(p, 'mine:last');
  await until(p, 'a second rock', (s) => line(s) === `mine${first} mine${second}`, 8);
  const town = await p.evaluate(() => {
    const [at] = window.watchBelt.view.map.stations;
    window.watchBelt.lookAtPlace(at, 2);
    return window.watchBelt.place(at);
  });
  await p.touchscreen.tap(town.x, town.y);
  await action(p, 'approach:last').waitFor();
  await look('depot', 'approach');
  await tap(p, 'approach:last');
  const queued = await until(p, 'a depot last', (s) => line(s) === `mine${first} mine${second} depot`, 8);
  good('a rock and a depot join the end of the route: ' + line(queued));

  // The second ship gets a course of its own.
  const [{ id: miner }, { id: other }] = await fleet(p);
  if (await action(p, 'close').count()) await tap(p, 'close');
  await tap(p, 'switchShip:' + other);
  await tap(p, 'move');
  const spot = await p.evaluate(() => {
    const s = window.watchBelt.ship!;
    window.watchBelt.lookAtPlace({ x: s.x, y: s.y }, 2);
    return window.watchBelt.place({ x: s.x, y: s.y });
  });
  await p.touchscreen.tap(spot.x - 130, spot.y + 30);
  await until(p, 'the second ship under way', (_, s) => line(s) === 'move', 8);
  if (await action(p, 'cancel').count()) await tap(p, 'cancel');
  await tap(p, 'switchShip:' + miner);

  // Ahead of everything. That is what it does next, and the rest waits in its order.
  await openRock(third);
  await tap(p, 'mine:first');
  const jumped = await until(p, 'a rock ahead of the route', (s) => line(s) === `mine${third} mine${first} mine${second} depot`, 8);
  const held = jumped.stock;
  await look('route');
  good('another rock goes ahead of all of it: ' + line(jumped));
  const chosen = await stops(0);
  assert.equal(new Set(chosen).size, 1, 'stops of the selected ship: ' + chosen);
  assert.ok(!chosen.includes('missing'), 'stops of the selected ship: ' + chosen);
  await tap(p, 'switchShip:' + other);
  const faint = await stops(0);
  assert.ok(!faint.includes('missing') && new Set(faint).size === 1 && faint[0] !== chosen[0], 'stops of the ship behind: ' + faint);
  await shot(p, name + '-both');
  good('all four stops stay on the map when the other ship is selected');
  await tap(p, 'switchShip:' + miner);

  const ores = await p.evaluate((id) => window.watchBelt.view.rocks[id].ores, third);
  assert.ok(ores.length, 'ores of rock ' + third);
  const mined = await until(p, 'ore of the inserted rock', (s) => ores.some((o) => (s.stock[o] ?? 0) >= (held[o] ?? 0) + 5), 75);
  assert.equal(line(mined), line(jumped));
  good('it mines the inserted rock first: ' + JSON.stringify(mined.stock));

  // Closed and opened again.
  await tap(p, 'menu');
  await tap(p, 'save');
  await p.waitForTimeout(600);
  await p.goto('about:blank');
  await p.goto(server.resolvedUrls!.local[0]);
  await p.locator('[data-testid=open-belt-foundry], .bf .home').first().waitFor({ timeout: 30_000 });
  if (!await p.locator('.bf .home').count()) await p.getByTestId('open-belt-foundry').tap();
  await tap(p, 'slots');
  await p.locator('.save .row').first().tap();
  await p.locator('canvas[data-surface=map]').waitFor();
  await observe(p);
  await tap(p, 'resume');
  await p.waitForFunction(() => { try { return !!window.watchBelt.ship; } catch { return false; } });
  const back = await until(p, 'the same route', (s) => line(s) === line(jumped), 8);
  // Mining has begun, so the first stop is where the ship already is.
  for (const pick of [other, miner]) {
    if (await action(p, 'switchShip:' + pick).count()) await tap(p, 'switchShip:' + pick);
    const again = await stops(0);
    assert.ok(!again.slice(1).includes('missing') && again.length === 4, 'stops after opening again: ' + again);
  }
  good('the route and its stops are there after closing and opening: ' + line(back));

  // Now means now.
  await openRock(second);
  await tap(p, 'mine');
  await until(p, 'only the last rock', (s) => line(s) === `mine${second}`, 8);
  good('Mine alone replaces the route');
  assert.deepEqual(errors, []);
  console.log('PASS mine control ' + name);
} catch (e) {
  for (const [i, page] of browser.contexts().flatMap((c) => c.pages()).entries()) {
    await shot(page, name + '-failed-' + i);
    console.log(page.url(), await page.locator('[data-do]:visible, [data-testid]:visible').evaluateAll((all) =>
      all.map((b) => (b as HTMLElement).dataset.do ?? (b as HTMLElement).dataset.testid).join(' ')));
  }
  throw e;
} finally {
  await browser.close();
  await server.close();
}
