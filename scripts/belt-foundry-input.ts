import assert from 'node:assert/strict';
import type { CDPSession, Page, Locator } from 'playwright-core';
import type { Cell } from '../src/games/belt-foundry/shared';

export async function observe(p: Page) {
  await p.evaluate((path) => import(path), '/tests/belt-foundry-ui-observer.ts');
}
export const action = (p: Page, key: string) =>
  p.locator('[data-do="' + key + '"]:not([inert] *):visible').first();
export const tap = (p: Page, key: string) => action(p, key).tap();
/** Opens folders of the parts list, outermost first. Those that are open already stay open. */
export async function reveal(p: Page, ...folders: string[]) {
  for (const folder of folders) {
    const el = action(p, folder);
    if ((await el.getAttribute('aria-expanded')) === 'false') await el.tap();
  }
}
export const grid = (p: Page, x: number, y: number) =>
  p.evaluate(([x, y]) => window.watchBelt.grid(x, y), [x, y]);
export const pieces = (p: Page) => p.evaluate(() => window.watchBelt.pieces);
export const size = (p: Page) => p.evaluate(() => window.watchBelt.cellSize);
export async function middle(el: Locator) {
  await el.scrollIntoViewIfNeeded();
  const r = await el.boundingBox();
  assert(r);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
async function touch(session: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: Cell[]) {
  await session.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
  });
}
export async function drag(session: CDPSession, start: Cell, end: Cell) {
  await touch(session, 'touchStart', [start]);
  for (let i = 1; i <= 12; i++)
    await touch(session, 'touchMove', [
      { x: start.x + ((end.x - start.x) * i) / 12, y: start.y + ((end.y - start.y) * i) / 12 },
    ]);
  await touch(session, 'touchEnd', []);
  // Give Chromium time to end the touch scroll session before the next tap.
  await new Promise((resolve) => setTimeout(resolve, 350));
}
export async function pinch(session: CDPSession, mid: Cell) {
  const pair = (r: number) => [-1, 1].map((d) => ({ x: mid.x + r * d, y: mid.y }));
  await touch(session, 'touchStart', pair(32));
  for (let i = 1; i <= 6; i++) await touch(session, 'touchMove', pair(32 + i * 5));
  await touch(session, 'touchEnd', []);
  // Give Chromium time to end the touch scroll session before the next tap.
  await new Promise((resolve) => setTimeout(resolve, 350));
}

export async function exerciseEditor(p: Page, session: CDPSession) {
  const key = (k: string) => tap(p, k);
  const baseline = await pieces(p);
  await reveal(p, 'category:Structure');
  const row = action(p, 'part:corridor');
  const from = await middle(row);
  await drag(session, from, await grid(p, -6, 0));
  const after = await pieces(p);
  assert.deepEqual(
    after.slice(baseline.length),
    [{ type: 'corridor', rot: 0, x: -6, y: 0 }],
    'a drag from catalog places exactly one part',
  );
  await key('undo');
  assert.deepEqual(await pieces(p), baseline);
  await key('redo');
  assert.deepEqual(await pieces(p), after);
  await key('undo');
  await row.tap();
  await key('outGrid');
  await drag(session, await grid(p, -4, -3), await grid(p, 0, -3));
  assert.equal((await pieces(p)).length, baseline.length + 5, 'paint interpolates all five cells');
  await key('clearTool');
  await key('undo');
  assert.deepEqual(await pieces(p), baseline, 'one undo removes the stroke');
  await drag(session, await grid(p, -2, 1), await grid(p, -2, 2));
  const index = baseline.findIndex((m) => m.type === 'storage');
  assert.deepEqual((await pieces(p))[index], { ...baseline[index], y: 2 }, 'moving keeps the same room id');
  await key('rotate');
  assert.equal((await pieces(p))[index].rot, 1);
  await key('undo');
  await key('undo');
  assert.deepEqual(await pieces(p), baseline);
  await pinch(session, await grid(p, -1, 0));
  assert.deepEqual(await pieces(p), baseline, 'pinching over rooms never moves them');
  await key('fitGrid');
  const start = await middle(action(p, 'part:plating'));
  const tree = p.locator('.drydock aside');
  const before = await tree.evaluate((e) => e.scrollTop);
  await drag(session, start, { x: start.x, y: start.y - 90 });
  await p.waitForFunction((n) => document.querySelector('.drydock aside')!.scrollTop > n, before);
  assert.deepEqual(await pieces(p), baseline, 'scrolling the parts tree adds nothing');
}
