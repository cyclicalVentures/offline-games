/** Opens a ship where almost every room lacks something, on a phone. Each of
 * them has to show what it lacks right there, healthy rooms show nothing, and
 * a tap gives the exact reason. BELT_SHOTS keeps the pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { freeze, launch, mode, shot, site, solo } from './belt-foundry-play';
assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
async function scene(dark: boolean) {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  let p = await context.newPage();
  await launch(p, url, errors);
  await solo(p, 7, 0);
  await tap(p, 'menu');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
  await p.evaluate(
    async ([path, dark]) => ((await import(path as string)) as typeof import('../tests/belt-foundry-ui-shortage')).saveShortages(dark as boolean),
    ['/tests/belt-foundry-ui-shortage.ts', dark] as const,
  );
  await p.close();
  p = await context.newPage();
  await launch(p, url, errors);
  await observe(p);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  return { p, key: (k: string) => tap(p, k), name: (n: string) => `${dark ? 'dark' : 'short'}-${n}-${engine.name()}` };
}
type Rooms = typeof window.watchBelt.rooms;
/** Looks for the ring of a sign in the picture, at every room that lacks something. */
async function visible(p: Page) {
  return await p.evaluate(() => {
    const map = document.querySelector<HTMLCanvasElement>('canvas[data-surface=map]')!;
    const rect = map.getBoundingClientRect();
    const scale = map.width / rect.width;
    const size = Math.max(12, Math.min(25, 5.5 + window.watchBelt.cellSize * 0.62));
    const paint = map.getContext('2d')!;
    const blocked = window.watchBelt.rooms.filter((r) => r.signs.length);
    const near = (r: { x: number; y: number }, color: string) => {
      const want = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
      // Wide enough for three signs side by side and for those above a recipe.
      const wide = Math.round(size * 2 * scale);
      const { data } = paint.getImageData((r.x - rect.left) * scale - wide, (r.y - rect.top) * scale - wide, wide * 2, wide * 2);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (want.every((c, k) => Math.abs(data[i + k] - c) < 8)) n++;
      return n;
    };
    return blocked.map((r) => ({ type: r.type, x: r.x, y: r.y, inside: r.x > 0 && r.y > 45 && r.x < innerWidth && r.y < innerHeight - 60, pixels: near(r, r.signs[0].color) }));
  });
}
/** Taps a room and reads what its panel says. */
async function ask(p: Page, r: Rooms[number]) {
  await p.touchscreen.tap(r.x, r.y);
  const sheet = p.locator('.sheet');
  await sheet
    .locator('.reason')
    .first()
    .waitFor({ timeout: 4000 })
    .catch(async () => {
      throw Error(`${r.type} at ${Math.round(r.x)}, ${Math.round(r.y)} shows no reason: ${await p.locator('.console').innerText()}`);
    });
  const text = (await sheet.innerText()).replace(/\s+/g, ' ');
  await tap(p, 'close');
  return text;
}
try {
  for (const dark of [false, true]) {
    const { p, key, name } = await scene(dark);
    await key('center');
    await p.waitForTimeout(1200);
    // Nothing changes any more, so that pictures, reasons and panels belong together.
    await freeze(p);
    await p.waitForTimeout(250);
    await shot(p, name('home'));
    const rooms = await p.evaluate(() => window.watchBelt.rooms);
    const blocked = rooms.filter((r) => r.signs.length);
    console.log(dark ? 'dark' : 'short', 'cell', await p.evaluate(() => window.watchBelt.cellSize), blocked.map((r) => r.type + ': ' + r.reasons.map((x) => x.label + ('supply' in x ? ' ' + x.supply : '') + ('bot' in x ? ' ' + x.bot : '')).join(', ')));
    assert(blocked.length >= 5);
    // Every one of them shows it at the zoom the game starts with.
    for (const r of await visible(p)) assert(r.pixels > 20, `${dark} ${r.type} shows ${r.pixels}`);
    // Rooms that are fine have no sign.
    for (const r of rooms) if (r.state !== 'blocked') assert.deepEqual(r.signs, [], r.type);

    // A tap on a room gives the exact reasons, each with what is being done about it.
    let asked = 0;
    for (const r of await p.evaluate(() => window.watchBelt.rooms)) {
      if (!r.signs.length || r.x < 70 || r.x > 800 || r.y < 60 || r.y > 320) continue;
      const text = await ask(p, r);
      for (const { label, detail } of r.reasons) if (r.type !== 'drill') assert(text.includes(label) && text.includes(detail), `${r.type} says ${text}, not ${label} ${detail}`);
      asked++;
    }
    assert(asked >= 5, 'asked ' + asked);
    console.log('asked', asked, 'rooms');
    // A gun or shield that is selected shows how far it turns and reaches, seen in the pictures.
    if (!dark)
      for (const t of ['heavyCannon', 'cannon', 'shield'] as const) {
        const r = rooms.find((r) => r.type === t)!;
        await p.touchscreen.tap(r.x, r.y);
        await p.locator('.sheet h2').filter({ hasText: MODULES[t].name }).waitFor();
        await p.waitForTimeout(300);
        await shot(p, name('reach-' + t));
        await key('close');
      }
    await key('out');
    await p.waitForTimeout(400);
    await shot(p, name('far'));
    await key('in');
    await key('in');
    await p.waitForTimeout(400);
    await shot(p, name('near'));
    await key('in');
    await p.waitForTimeout(400);
    await shot(p, name('close'));
    await p.context().close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
