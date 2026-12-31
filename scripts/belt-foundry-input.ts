import assert from 'node:assert/strict';
import type { CDPSession, Page, Locator } from 'playwright-core';
import type { Cell, ModuleType } from '../src/games/belt-foundry/shared';

export async function observe(p: Page) {
  await p.evaluate((path) => import(path), '/tests/belt-foundry-ui-observer.ts');
}
/** `inside` tells two buttons for the same thing apart, one in an open panel and one behind it. */
export const action = (p: Page, key: string, inside = '') =>
  p.locator(inside + ' [data-do="' + key + '"]:not([inert] *):visible').first();
/** What came of a tap: the click it is for, or a long press if this computer was too busy to lift the
 * finger in time. */
const outcome = (p: Page) =>
  p
    .evaluate(
      () =>
        new Promise<string>((done) => {
          const life = new AbortController();
          const end = (what: string) => (life.abort(), requestAnimationFrame(() => done(what)));
          for (const type of ['click', 'contextmenu'])
            window.addEventListener(type, () => end(type), { capture: true, signal: life.signal });
          setTimeout(end, 700, 'nothing');
        }),
    )
    .catch(() => 'click');
export async function tap(p: Page, key: string, inside = '') {
  for (;;) {
    const el = action(p, key, inside);
    await el.waitFor();
    const result = outcome(p);
    await el.tap();
    if ((await result) !== 'contextmenu') return;
    console.log('The computer was slow, so that a tap on', key, 'became a long press. Again.');
  }
}
export async function enterAmount(p: Page, name: string, value: string) {
  await tap(p, 'digits:' + name);
  for (const digit of value) await tap(p, 'digit:' + digit, '.number-pad');
  await tap(p, 'acceptDigits');
  assert.equal(await p.locator(`[name="${name}"]:visible`).first().inputValue(), String(Number(value)));
}
export const choices = (p: Page, name: string, inside = '') =>
  p.locator(inside + ' [data-options="' + name + '"]:not([inert] *):visible').first();
export const selection = (p: Page, name: string, inside = '') =>
  choices(p, name, inside).locator('[aria-pressed=true],.only-choice').first();
/** One tap on a visible choice. Archived comparison builds still use a list. */
export async function choose(p: Page, name: string, value: string | number) {
  const group = choices(p, name);
  if (await action(p, 'pick:' + name).count()) {
    await tap(p, 'pick:' + name);
    const list = p.locator('.picker [role=option]');
    await (typeof value === 'number' ? list.nth(value) : p.locator('.picker [data-value="' + value + '"]')).tap();
    return;
  }
  await group.waitFor();
  if (await group.locator('.only-choice').count()) {
    assert.equal(typeof value === 'number' ? 0 : await group.getAttribute('data-value'), value);
    return;
  }
  await (typeof value === 'number' ? group.locator('button').nth(value) : group.locator('button[data-value="' + value + '"]')).tap();
}
/** Opens folders of the parts list, outermost first. Those that are open already stay open. */
export async function reveal(p: Page, ...folders: string[]) {
  for (const folder of folders) {
    const el = action(p, folder);
    if ((await el.getAttribute('aria-expanded')) === 'false') await el.tap();
  }
}
export const grid = (p: Page, x: number, y: number) =>
  p.evaluate(([x, y]) => window.watchBelt.grid(x, y), [x, y]);
/** Where a finger has to be so that the new part above it covers the cell (x, y) and those after it. */
export const above = (p: Page, type: ModuleType, x: number, y: number) =>
  p.evaluate(([type, x, y]) => window.watchBelt.above(type, x, y), [type, x, y] as const);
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
/**
 * `rest` is how long the finger lies still first, in milliseconds. It moves as fast as a hand does, a third of a second
 * for the whole way: after a flick Chromium takes the next tap for the end of that flick and sends no click.
 */
export async function drag(session: CDPSession, start: Cell, end: Cell, rest = 0) {
  await touch(session, 'touchStart', [start]);
  if (rest) await new Promise((resolve) => setTimeout(resolve, rest));
  for (let i = 1; i <= 12; i++) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    await touch(session, 'touchMove', [
      { x: start.x + ((end.x - start.x) * i) / 12, y: start.y + ((end.y - start.y) * i) / 12 },
    ]);
  }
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
  await drag(session, from, await above(p, 'corridor', -6, 0));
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
  if (await action(p, 'outGrid').isVisible()) await key('outGrid');
  else await p.keyboard.press('-'); // Zoom buttons collapse on the smallest landscape displays.
  await drag(session, await grid(p, -4, -3), await grid(p, 0, -3));
  assert.deepEqual(await pieces(p), baseline, 'a drag without a rest only moves the view');
  await drag(session, await grid(p, -4, -3), await grid(p, 0, -3), 500);
  assert.equal((await pieces(p)).length, baseline.length + 5, 'after a rest it paints all five cells');
  await key('clearTool');
  await key('undo');
  assert.deepEqual(await pieces(p), baseline, 'one undo removes the stroke');
  await drag(session, await grid(p, -2, 1), await grid(p, -2, 2));
  const index = baseline.findIndex((m) => m.type === 'smallStorage');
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
