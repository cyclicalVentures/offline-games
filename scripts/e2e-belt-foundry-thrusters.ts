/** The three sizes of thruster in the builder, with touches:
 * - they stand under Propulsion, the smallest first, and tell what they do and need;
 * - each can be put on the ship in every direction, and shows the free space that it needs;
 * - something at the far end of that space is named as the reason, and one cell further it is fine.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit, --small on a small phone. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES, boxOf, cellsOf, frontOf, inspect, type ModuleDef, type Placed, type Rot } from '../src/games/belt-foundry/shared';
import { action, grid, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';

assert.equal(mode, 'dev');
const SIZES = ['thruster', 'mediumThruster', 'largeThruster'] as const;
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = process.argv.includes('--small') ? [667, 375] : [956, 440];
const browser = await engine.launch();
const errors: string[] = [];
const fine = (list: Placed[]) => inspect(list).operational;
/** The free place nearest to the middle of the ship where a room fits, turned like this, not under the messages at the bottom. */
function spot(ship: Placed[], type: Placed['type'], rot: Rot): Placed {
  const all: Placed[] = [];
  for (let x = -16; x < 17; x++) for (let y = -12; y < 2; y++) all.push({ type, x, y, rot });
  const found = all.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).find((m) => fine([...ship, m]));
  assert(found, type + ' turned ' + rot + ' fits nowhere');
  return found;
}
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await context.newPage();
  const settle = () => p.waitForTimeout(250);
  const name = (n: string) => `${width}-${n}-${engine.name()}`;
  await launch(p, server.resolvedUrls!.local[0], errors);
  await solo(p, 7, 0);
  await observe(p);
  await tap(p, 'build');
  await reveal(p, 'category:Command');
  assert.equal(await p.locator('[data-part=reactionWheel]').count(), 0);
  await tap(p, 'category:Command');
  await reveal(p, 'category:Propulsion');
  assert.deepEqual(await p.locator('.tree [data-part]').evaluateAll((all) => all.map((e) => e.getAttribute('data-part'))), ['reactionWheel', ...SIZES]);
  await shot(p, name('list'));
  const original = await pieces(p);
  await tap(p, 'part:reactionWheel');
  await p.locator('[data-part=reactionWheel].active').waitFor();
  await shot(p, name('wheel-selected'));
  await tap(p, 'place');
  assert.equal((await pieces(p)).at(-1)?.type, 'reactionWheel');
  if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
  await tap(p, 'undo');
  assert.deepEqual(await pieces(p), original);
  const text = () => p.locator('.drawing output').innerText();
  const press = async (x: number, y: number) => {
    const at = await grid(p, x, y);
    await p.touchscreen.tap(at.x, at.y);
    await settle();
  };
  // A hall that sticks out at the side, with room for a thruster in every direction.
  await reveal(p, 'category:Structure');
  await tap(p, 'part:corridor');
  const canvas = (await p.locator('.drawing canvas').boundingBox())!;
  for (let i = 0; i < 8 && (await grid(p, -5, -9)).y < canvas.y + 8; i++) {
    await tap(p, 'outGrid');
    await settle();
  }
  assert((await grid(p, -5, -8)).y >= canvas.y, 'the full corridor fits on the canvas');
  for (let y = -3; y > -9; y--) await press(-5, y);
  await tap(p, 'clearTool');
  await tap(p, 'fitGrid');
  await settle();
  const ship = await pieces(p);
  assert(fine(ship));
  for (const type of SIZES) {
    const { w, h, clear, thrust } = MODULES[type] as ModuleDef;
    await tap(p, 'partInfo:' + type);
    await action(p, 'use:' + type).waitFor();
    const about = await p.locator('.sheet').innerText();
    for (const part of [`${w} × ${h} cells`, `${thrust!.main.toLocaleString('en')} push`, `${clear} cells behind its nozzle`]) assert(about.toLowerCase().includes(part), part + ' in ' + about);
    await shot(p, name('about-' + type));
    await tap(p, 'close');
    for (const rot of [0, 1, 2, 3] as const) {
      const want = spot(ship, type, rot);
      await tap(p, 'part:' + type);
      await settle();
      for (let i = 0; i < rot; i++) await tap(p, 'rotate');
      const box = boxOf(want);
      await press(want.x + Math.floor(box.w / 2), want.y + Math.floor(box.h / 2));
      await shot(p, name(`${type}-${rot}`));
      if (await action(p, 'place').count()) await tap(p, 'place');
      await settle();
      const now = await pieces(p);
      assert.equal(now.length, ship.length + 1, type + ' stands');
      const { x, y } = now.at(-1)!;
      assert.equal(now.at(-1)!.rot, rot);
      assert.deepEqual({ x, y }, { x: want.x, y: want.y }, `${type} turned ${rot}`);
      assert(!(await p.locator('.drawing output.error').count()), await text());
      await tap(p, 'undo');
      await settle();
      assert.equal((await pieces(p)).length, ship.length);
    }
  }
  // Armor in the farthest row of the space behind each size, and then one row further.
  for (const type of SIZES) {
    const want = spot(ship, type, 2);
    const list = [...ship, want];
    const { clear } = MODULES[type] as ModuleDef;
    const taken = new Set(list.flatMap((m) => cellsOf(m).map((c) => c.x + ',' + c.y)));
    const far = frontOf(want).slice(-boxOf(want).h);
    const loose = far.find((c) => !taken.has(c.x + ',' + c.y))!;
    await tap(p, 'part:' + type);
    for (let i = 0; i < 2; i++) await tap(p, 'rotate');
    const box = boxOf(want);
    await press(want.x + Math.floor(box.w / 2), want.y + Math.floor(box.h / 2));
    if (await action(p, 'place').count()) await tap(p, 'place');
    await settle();
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
    await reveal(p, 'category:Structure');
    // A row of armor that hangs on the thruster's side and reaches round behind it.
    const side = [want.y - 1, want.y + box.h].find((y) => Array.from({ length: clear! + 1 }, (_, i) => want.x - i).every((x) => !taken.has(x + ',' + y)))!;
    assert(side !== undefined, 'room beside ' + type);
    const edge = side < want.y ? want.y : want.y + box.h - 1;
    await tap(p, 'part:plating');
    for (const x of Array.from({ length: clear! + 1 }, (_, i) => want.x - i)) await press(x, side);
    await settle();
    const before = await pieces(p);
    await press(loose.x, edge);
    const message = new RegExp(`Keep ${clear} cells behind the thruster free`);
    await settle();
    await shot(p, name('blocked-' + type));
    // It is not laid there, and the reason is on the screen.
    assert.match(await text(), message);
    assert.deepEqual(await pieces(p), before);
    // The next row on the same side is free to use.
    await press(want.x - clear! - 1, side);
    await press(want.x - clear! - 1, edge);
    assert.doesNotMatch(await text(), message);
    await shot(p, name('free-' + type));
    while ((await pieces(p)).length > ship.length) await tap(p, 'undo');
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
  }
  await context.close();
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name(), width);
} finally {
  await browser.close();
  await server.close();
}
