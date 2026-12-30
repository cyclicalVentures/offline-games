/** Use the flight controls for both ships. Only the observation camera is
 * placed directly, to reproduce the same crossing after a fresh page load. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site, solo } from './belt-foundry-play';

const errors: string[] = [];
const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const center = { x: -426000, y: 80000 };
const frame = (p: Page) => p.evaluate(at => window.watchBelt.lookAtPlace(at, 1.65), center);

async function queue(p: Page, ship: number, stops: number[][]) {
  await tap(p, 'switchShip:' + ship);
  await frame(p);
  await tap(p, 'move');
  await tap(p, 'queue');
  for (const [i, [x, y]] of stops.entries()) {
    await p.touchscreen.tap(x, y);
    await p.waitForFunction(n => window.watchBelt.ship!.route.length === n, i + 1);
  }
  await tap(p, 'cancel');
}

// Inspect the actual map paint at each projected stop, including its number,
// contrast and the width of that route. Keep the canvas drawing normally.
async function check(p: Page, selected: number, stage: string) {
  const drawn = await p.evaluate(at => {
    const w = window.watchBelt;
    const el = document.querySelector<HTMLCanvasElement>('[data-surface=map]')!;
    const rect = el.getBoundingClientRect();
    const c = el.getContext('2d')!;
    const text = c.fillText, stroke = c.stroke;
    const labels: { x: number; y: number; n: string; color: string }[] = [];
    const lines: Record<string, number> = {};
    c.fillText = function (n, x, y, ...rest) {
      if (/^\d+$/.test(n)) labels.push({ x: x + rect.left, y: y + rect.top, n, color: String(c.fillStyle) });
      text.call(c, n, x, y, ...rest);
    };
    c.stroke = new Proxy(stroke, { apply(target, context, args) {
      if (c.getLineDash().length) lines[String(c.strokeStyle)] = c.lineWidth;
      return Reflect.apply(target, context, args);
    } });
    try {
      w.lookAtPlace(at, 1.65);
      const orders = Object.entries(w.view.ships).flatMap(([id, s]) => !s.own ? [] : s.route.map((t, i) => {
        const { x, y } = w.place(t);
        const match = labels.find(l => l.n === String(i + 1) && Math.hypot(l.x - x, l.y - y) < 1);
        return { ship: +id, kind: t.kind, x: t.x, y: t.y, color: match?.color };
      }));
      return { orders, widths: Object.values(lines) };
    } finally {
      c.fillText = text;
      c.stroke = stroke;
    }
  }, center);
  await shot(p, stage);
  console.log(stage, drawn.orders);
  assert.equal(drawn.orders.length, 6);
  for (const order of drawn.orders) assert.equal(order.color, order.ship === selected ? '#8feaff' : '#9ac6e4');
  assert(drawn.widths.includes(1.5) && drawn.widths.includes(2.5));
  return drawn.orders.map(({ ship, x, y, kind }) => ({ ship, x, y, kind }));
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    const context = await browser.newContext({ isMobile: true, hasTouch: true, serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
    let p = await context.newPage();
    try {
      await launch(p, url, errors);
      await observe(p);
      await solo(p);
      const [a, b] = await p.evaluate(() => Object.entries(window.watchBelt.view.ships).filter(([, s]) => s.own).map(([id]) => +id));
      await queue(p, b, [[545, 260], [650, 125], [409, 128]]);
      await queue(p, a, [[510, 103], [640, 235]]);
      await frame(p);
      const rock = await p.evaluate(() => window.watchBelt.place(window.watchBelt.view.rocks[3]));
      await p.touchscreen.tap(rock.x, rock.y);
      await tap(p, 'queue', '.sheet');
      await tap(p, 'mine');
      await p.waitForFunction(() => window.watchBelt.ship!.route[2]?.kind === 'mine');
      if (await action(p, 'close').count()) await tap(p, 'close');
      const expected = await check(p, a, engine.name() + '-crossing');
      await tap(p, 'switchShip:' + b);
      assert.deepEqual(await check(p, b, engine.name() + '-switched'), expected);
      await tap(p, 'menu');
      await tap(p, 'exit');
      await action(p, 'slots').waitFor();
      await p.close();
      p = await context.newPage();
      await launch(p, url, errors);
      await observe(p);
      for (const key of ['slots', 'slot:0', 'resume', 'switchShip:' + a]) await tap(p, key);
      assert.deepEqual(await check(p, a, engine.name() + '-resumed'), expected);
    } catch (error) {
      await shot(p, engine.name() + '-failed');
      throw error;
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
