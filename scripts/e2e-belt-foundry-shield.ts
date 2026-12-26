/** A shield is shown as the front edge where it stops shots, without walls at its sides: in flight, with a room chosen
 * and without, and in the ship builder for both sizes. Counts the pixels of its colour where a side line would be.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit, WIDTH=568, 844 or 956 on one phone. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, grid, observe, pieces, reveal, tap } from './belt-foundry-input';
import { freeze, launch, site, shot, solo } from './belt-foundry-play';
import { MODULES, TURN, inspect, reachOf, type Placed } from '../src/games/belt-foundry/shared';

const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const width = Number(process.env.WIDTH ?? 844);
const height = { 568: 320, 844: 390, 956: 440 }[width] ?? 390;
const browser = await engine.launch();
const errors: string[] = [];
/** How much of the shield's light blue there is around these points of the builder, from 0 to 1. */
const blue = (p: Page, points: { x: number; y: number }[]) =>
  p.evaluate((points) => {
    const el = document.querySelector<HTMLCanvasElement>('.bf canvas[data-surface=builder]')!;
    const c = document.createElement('canvas');
    [c.width, c.height] = [el.width, el.height];
    const pen = c.getContext('2d')!;
    pen.drawImage(el, 0, 0);
    const box = el.getBoundingClientRect(),
      k = el.width / box.width;
    const hit = points.map(({ x, y }) => {
      const size = Math.round(9 * k);
      const { data } = pen.getImageData(Math.round((x - box.left) * k - size / 2), Math.round((y - box.top) * k - size / 2), size, size);
      for (let i = 0; i < data.length; i += 4) if (data[i + 2] > 190 && data[i + 1] > 170 && data[i + 2] - data[i] > 40) return 1;
      return 0;
    });
    return hit.reduce((a: number, b) => a + b, 0) / hit.length;
  }, points);
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  let p = await context.newPage();
  const settle = () => p.waitForTimeout(300);
  const name = (n: string) => `shield-${width}-${engine.name()}-${n}`;
  await launch(p, server.resolvedUrls!.local[0], errors);
  await solo(p, 7, 1);
  await tap(p, 'menu');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
  await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-battle')).saveBattle({ shielded: true }), '/tests/belt-foundry-ui-battle.ts');
  await p.close();
  p = await context.newPage();
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
  await tap(p, 'center');
  await freeze(p);
  await settle();
  await shot(p, name('flying'));
  const at = await p.evaluate(() => window.watchBelt.room('shield'));
  await p.touchscreen.tap(at.x, at.y);
  await settle();
  await shot(p, name('chosen'));
  assert.match(await p.locator('.bf').innerText(), /Light shield/i);
  if (await action(p, 'close').count()) await tap(p, 'close');

  await tap(p, 'build');
  await reveal(p, 'category:Combat', 'family:Shields');
  await settle();
  await shot(p, name('list'));
  const words = await p.locator('.tree [data-part=shield], .tree [data-part=heavyShield]').allInnerTexts();
  assert.deepEqual(words.map((w) => /front \d+° · \d+ cells/.exec(w)?.[0]), ['front 180° · 6 cells', 'front 120° · 12 cells']);
  const text = await p.locator('.drawing output').innerText().catch(() => '');
  assert(!/cannot|broken/i.test(text), text);
  for (const type of ['shield', 'heavyShield'] as const) {
    await tap(p, 'part:' + type);
    await settle();
    const before = await pieces(p);
    const all: Placed[] = [];
    const { w } = MODULES[type];
    for (let x = -12; x < 6; x++) for (let y = -6; y < 0; y++) all.push({ type, x, y, rot: 0 });
    // Not below the ship, where the hint lies over the grid.
    const m = all.sort((a, b) => Math.hypot(a.x + 4, a.y) - Math.hypot(b.x + 4, b.y)).find((m) => !inspect([...before, m]).issues.length);
    assert(m, type + ' fits nowhere');
    // A little off the middle, which for a room of two cells lies right between them.
    const spot = await grid(p, m.x + (w - 1) / 2 + 0.2, m.y + (w - 1) / 2 + 0.2);
    await p.touchscreen.tap(spot.x, spot.y);
    await settle();
    const placed = (await pieces(p)).find((n) => !before.some((b) => b.type === n.type && b.x === n.x && b.y === n.y));
    assert.deepEqual([placed?.type, placed?.x, placed?.y], [type, m.x, m.y]);
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
    await settle();
    await p.touchscreen.tap(spot.x, spot.y);
    await settle();
    if (type === 'heavyShield') for (let i = 0; i < 2; i++) await tap(p, 'outGrid');
    await settle();
    await shot(p, name('builder-' + type));
    // The edge in front against the two lines from the module to its ends, which are gone.
    const { from, radius, heading, arc } = reachOf(placed!)!;
    const canvas = (await p.locator('canvas[data-surface=builder]').boundingBox())!;
    const cover = await p.locator('.drawing .capacity').boundingBox();
    const seen = async (list: [number, number][]) =>
      (await Promise.all(list.map(([x, y]) => grid(p, x - 0.5, y - 0.5)))).filter(
        ({ x, y }) => x > canvas.x + 8 && y > canvas.y + (cover ? cover.height + 14 : 8) && x < canvas.x + canvas.width - 8 && y < canvas.y + canvas.height - 40,
      );
    const point = (turn: number, r: number): [number, number] => {
      const a = ((heading + turn) / TURN) * 2 * Math.PI;
      return [from.x + Math.cos(a) * r, from.y + Math.sin(a) * r];
    };
    const steps = Array.from({ length: 21 }, (_, i) => i / 20);
    const front = await seen(steps.map((t) => point(-arc * 0.98 + 1.96 * arc * t, radius)));
    const sides = await seen(steps.flatMap((t) => [point(-arc, radius * (0.45 + 0.4 * t)), point(arc, radius * (0.45 + 0.4 * t))]));
    const [there, gone] = [await blue(p, front), await blue(p, sides)];
    console.log(name(type), 'front', front.length, there.toFixed(2), 'sides', sides.length, gone.toFixed(2));
    assert(front.length > 5 && sides.length > 5, 'enough of it is on the screen');
    assert(there > 0.85, 'its front edge is drawn: ' + there);
    assert(gone < 0.35, 'no lines at its sides: ' + gone);
    // Nothing chosen: the edges of all shields of the ship.
    await p.touchscreen.tap(canvas.x + canvas.width * 0.12, canvas.y + (cover?.height ?? 0) + 24);
    await settle();
    await shot(p, name('builder-all-' + type));
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name(), width);
} finally {
  await browser.close();
  await server.close();
}
