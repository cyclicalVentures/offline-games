/** Painting rooms and moving several together in the ship builder, with real touch points in both engines.
 * See belt-foundry-touch.ts for what these touches prove and what they do not: no real phone was used.
 * BELT_SHOTS keeps pictures. ENGINE=webkit, WIDTH=568 or PART=hold,paint,select,damaged,kept,big runs a part of it,
 * HAND=corridor or quarters one half of `hold`. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { boxOf, choked, type Cell, type ModuleType } from '../src/games/belt-foundry/shared';
import { HOLD } from '../src/games/belt-foundry/ui/manipulate';
import { intersects, type Piece } from '../src/games/belt-foundry/ui/plan';
import { action, grid, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';
import { fingers, wait } from './belt-foundry-touch';
import { background } from './wifi-pair';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const says = (p: Page) => p.locator('.drawing output').innerText();
const history = (p: Page) => p.evaluate(() => window.watchBelt.history);
const chosen = (p: Page) => p.locator('.drydock footer .grow').innerText();
const cell = async (p: Page) => (await grid(p, 1, 0)).x - (await grid(p, 0, 0)).x;
const apart = (list: Piece[]) => list.every((a, i) => list.every((b, j) => j <= i || !intersects(a, b)));
const spots = (list: Piece[]) => list.map((m) => m.x + ',' + m.y);

async function setUp(p: Page) {
  const f = await fingers(p);
  const base = await pieces(p);
  const settle = async (want: Piece[], why: string) => {
    for (let i = 0; i < 60 && JSON.stringify(await pieces(p)) !== JSON.stringify(want); i++) await wait(50);
    assert.deepEqual(await pieces(p), want, why + ', steps ' + (await history(p)));
  };
  const added = async () => (await pieces(p)).slice(base.length);
  return { f, base, settle, added };
}

/** With a part in the hand a drag moves the view. Only a finger that rests first paints, and only until it is lifted. */
async function hold(p: Page, name: string) {
  const { f, base, settle, added } = await setUp(p);
  await tap(p, 'outGrid');
  await tap(p, 'outGrid');
  const ring = p.locator('.brush-ring');
  const armed = () => ring.isVisible();
  const at = (x: number, y: number) => grid(p, x, y);
  const size = await cell(p);
  /** The view moved by this much, nothing was laid, and nothing comes a moment later either. */
  const only = async (what: string, from: Cell, by: Cell) => {
    await wait(HOLD + 200);
    const now = await at(-8, -4);
    assert(Math.abs(now.x - from.x - by.x) < 2 && Math.abs(now.y - from.y - by.y) < 2, `${what}: moved ${now.x - from.x},${now.y - from.y} instead of ${by.x},${by.y}`);
    await settle(base, what);
    assert.deepEqual((await history(p))[0], 0, what);
    assert(!(await armed()), what + ': no ring');
  };
  for (const type of ['corridor', 'quarters'] as const) {
    if (process.env.HAND && process.env.HAND !== type) continue;
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
    await tap(p, 'part:' + type);
    const stays = type === 'corridor';
    const where = type + ' ' + name;

    // Drags of every speed move the view. The second one is quicker than the first can be told from a hold.
    for (const [steps, by] of [
      [4, { x: 44, y: 30 }],
      [2, { x: -44, y: -30 }],
      [3, { x: 0, y: 40 }],
      [1, { x: 0, y: -40 }],
    ] as const) {
      const from = await at(-8, -4);
      await f.down(from);
      await f.slide({ x: from.x + by.x, y: from.y + by.y }, steps);
      assert(!(await armed()), where + ': a drag does not paint');
      await f.up();
      await only(`${where}: a drag in ${steps} steps`, from, by);
    }
    // Moved, then rested on the way: it stays a drag.
    let from = await at(-8, -4);
    await f.down(from);
    await f.slide({ x: from.x + 30, y: from.y }, 4);
    await wait(HOLD * 2);
    assert(!(await armed()), where + ': resting later does not count');
    await f.slide({ x: from.x, y: from.y }, 4);
    await f.up();
    await only(where + ': a drag that rests on the way', from, { x: 0, y: 0 });

    // Rest, with a finger that trembles a little. The ring says that it paints now.
    const a = await at(-8, -4);
    await f.down(a);
    await wait(120);
    assert(!(await armed()), where + ': not yet');
    await f.slide({ x: a.x + 4, y: a.y - 3 }, 3);
    await wait(HOLD + 60);
    assert(await armed(), where + ': now it paints');
    await shot(p, name + '-hold-armed-' + type);
    const b = await at(-3, -4);
    const box = (await ring.boundingBox())!;
    assert(Math.abs(box.x + box.width / 2 - a.x - 4) < 2 && box.width >= 80, 'around the finger, wider than it: ' + JSON.stringify([box, a]));
    await settle(base, 'nothing is laid before letting go');
    await f.slide(b, 3);
    await shot(p, name + '-hold-painting-' + type);
    await f.up();
    assert(!(await armed()), where + ': over when the finger is lifted');
    const laid = await added();
    assert(laid.length >= (stays ? 6 : 2), where + ': painted ' + laid.length);
    assert.deepEqual(await at(-3, -4), b, 'painting does not move the view');
    // The very next drag moves the view again, and lays nothing.
    const now = await pieces(p);
    const c = await at(-6, -6);
    await f.down(c);
    await f.slide({ x: c.x + 40, y: c.y }, 8);
    await f.slide(c, 8);
    await f.up();
    await wait(HOLD + 200);
    await settle(now, where + ': a drag after painting');
    assert.deepEqual(await history(p), [1, 0]);
    await tap(p, 'undo');
    await settle(base, where + ': one step');

    // A tap lays one, also a slow one.
    for (const ms of [0, 200]) {
      if (!(await action(p, 'clearTool').count())) await tap(p, 'part:' + type);
      await f.down(await at(-8, -4));
      await wait(ms);
      await f.up();
      assert.equal((await added()).length, 1, `${where}: a tap of ${ms} ms lays one`);
      assert.equal(await action(p, 'clearTool').count(), stays ? 1 : 0, 'corridors stay in the hand');
      await wait(HOLD + 100);
      assert.equal((await added()).length, 1, 'and no other one follows');
      await tap(p, 'undo');
      await settle(base, 'one step');
    }
    if (!(await action(p, 'clearTool').count())) await tap(p, 'part:' + type);

    // A second finger, before and after the ring, zooms. Neither lays anything, also not when one of them stays longer.
    for (const [when, ms] of [
      ['before', 100],
      ['after', HOLD + 150],
    ] as const) {
      const scale = await cell(p);
      const [one, two] = [await at(-7, -4), await at(-3, -4)];
      await f.down(one);
      await wait(ms);
      assert.equal(await armed(), when === 'after');
      await f.join(two);
      await wait(HOLD + 100);
      assert(!(await armed()), where + ': no ring with two fingers');
      await f.slide([{ x: one.x - 24, y: one.y }, { x: two.x + 24, y: two.y }], 6);
      await f.lift(1);
      await wait(HOLD + 100);
      await f.slide({ x: one.x - 60, y: one.y }, 4);
      await f.up();
      await wait(HOLD + 100);
      assert((await cell(p)) > scale, `${where}: zooms, second finger ${when} the ring`);
      await settle(base, `${where}: second finger ${when} the ring`);
      assert(!(await armed()));
      await tap(p, 'fitGrid');
      await tap(p, 'outGrid');
      await tap(p, 'outGrid');
    }

    // A busy phone hears of the touch late. The hold still counts from when the finger came down, and a swipe is none.
    for (const [rest, busy] of [
      [HOLD + 150, 300],
      [60, 180],
    ]) {
      const [one, two] = [await at(-8, -4), await at(-4, -4)];
      const over = p.evaluate((ms) => {
        const start = performance.now();
        while (performance.now() - start < ms);
      }, busy);
      await wait(15);
      const down = f.down(one);
      await wait(rest);
      await f.slide(two, 5);
      await Promise.all([over, down]);
      await f.up();
      const held = rest > HOLD;
      await wait(HOLD + 100);
      assert.equal((await pieces(p)).length > base.length, held, `${where}: the page was busy, the finger rested ${rest} ms`);
      if (held) await tap(p, 'undo');
      await settle(base, `${where}: the page was busy, as before`);
      await tap(p, 'fitGrid');
      await tap(p, 'outGrid');
      await tap(p, 'outGrid');
      if (!(await action(p, 'clearTool').count())) await tap(p, 'part:' + type);
    }

    // The phone takes the touch away, the app goes to the back, loses the focus or turns, or a wheel scrolls.
    const ends: [string, () => Promise<unknown>][] = [
      ['taken away', () => f.lose()],
      ['another app', async () => (await background(p, true), await wait(HOLD + 100), await background(p, false))],
      ['focus lost', () => p.evaluate(() => dispatchEvent(new Event('blur')))],
      ['turned', () => p.evaluate(() => dispatchEvent(new Event('resize')))],
      ['a wheel', () => p.evaluate(() => document.querySelector('.drydock canvas')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, cancelable: true, clientX: 400, clientY: 200 })))],
    ];
    for (const [what, end] of ends)
      for (const ms of [100, HOLD + 150]) {
        const one = await at(-7, -4);
        await f.down(one);
        await wait(ms);
        await end();
        assert(!(await armed()), `${where}: ${what} takes the ring away`);
        await wait(HOLD + 100);
        assert(!(await armed()), `${where}: ${what}, and it does not come back`);
        if (what !== 'taken away') {
          await f.slide({ x: one.x + 40, y: one.y }, 4);
          await f.up();
        }
        await settle(base, `${where}: ${what} after ${ms} ms`);
        assert.equal(await action(p, 'clearTool').count(), 1, 'the part is still in the hand');
      }
  }
  if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
  await tap(p, 'fitGrid');
  // Nothing in the hand: a room moves at once, without a rest, as before.
  const room = base.find((m) => m.type === 'smallStorage')!;
  const from = await at(room.x, room.y);
  await f.drag(from, { x: from.x, y: from.y + 3 * (await cell(p)) });
  await settle(base.map((m) => (m === room ? { ...m, y: m.y + 3 } : m)), 'a room is dragged at once');
  await tap(p, 'undo');
  await settle(base, 'and back');
  assert(size > 0);
}

async function paint(p: Page, name: string) {
  const { f, base, settle, added } = await setUp(p);
  const at = (x: number, y: number) => grid(p, x, y);
  const pick = async (t: ModuleType) => {
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
    await tap(p, 'part:' + t);
  };
  const back = async (why: string) => {
    const now = await pieces(p);
    assert.deepEqual(await history(p), [1, 0], why + ' is one step');
    await tap(p, 'undo');
    await settle(base, why + ' undone');
    await tap(p, 'redo');
    await settle(now, why + ' again');
    await tap(p, 'undo');
    await settle(base, why + ' undone again');
  };
  await tap(p, 'outGrid');
  await tap(p, 'outGrid');

  // Straight, slanted and quick, there and back in a zigzag. No hole and nothing twice.
  for (const [what, steps, way] of [
    ['straight', 10, [[-8, -4], [-3, -4]]],
    ['slanted and quick', 2, [[-8, -5], [-4, -3]]],
    ['a quick zigzag', 2, [[-8, -5], [-5, -5], [-8, -3], [-4, -3], [-8, -5]]],
  ] as [string, number, [number, number][]][]) {
    await pick('corridor');
    const points = await Promise.all(way.map(([x, y]) => at(x, y)));
    await f.rest(points[0]);
    for (const next of points.slice(1)) await f.slide(next, steps);
    assert.match(await says(p), /^\d+ × Corridor · \d+ steel/, 'counts while the finger goes');
    await shot(p, name + '-paint-' + what.replaceAll(' ', '-'));
    await settle(base, 'nothing is laid before letting go');
    await f.up();
    const now = await added();
    const seen = new Set(spots(now));
    assert.equal(seen.size, now.length, what + ': nothing twice');
    for (const [x, y] of way) assert(seen.has(x + ',' + y), `${what}: misses ${x},${y}`);
    for (const m of now) {
      const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(m.x + dx + ',' + (m.y + dy)));
      assert(next, `${what}: a hole at ${m.x},${m.y}`);
    }
    assert(await action(p, 'clearTool').count(), 'the corridor stays in the hand');
    await back(what);
  }

  // A larger room, turned: whole rooms edge to edge.
  await pick('quarters');
  await tap(p, 'rotate');
  const { w } = boxOf({ type: 'quarters', x: 0, y: 0, rot: 1 });
  await f.rest(await at(-9, -4));
  await f.slide(await at(-9 + 2 * w, -4), 4);
  await shot(p, name + '-paint-rooms');
  await f.up();
  let now = await added();
  assert.equal(now.length, 3, 'three quarters in a row, got ' + spots(now));
  assert(now.every((m, i) => m.type === 'quarters' && m.rot === now[0].rot && m.y === now[0].y && m.x === now[0].x + i * w));
  assert(apart(await pieces(p)));
  await back('a row of rooms');
  // Still in the hand after a stroke. A tap lays one more and empties the hand.
  if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
  await pick('quarters');
  const spot = await at(-7, -4);
  await f.drag(spot);
  assert.equal((await added()).length, 1, 'a tap lays one');
  assert.equal(await action(p, 'clearTool').count(), 0);
  await back('a tap');

  // Across the ship: what stands there stays, and the rest is laid.
  await pick('corridor');
  await f.rest(await at(-5, 0));
  await f.slide(await at(5, 0), 6);
  assert.match(await says(p), /left out/);
  await shot(p, name + '-paint-across');
  await f.up();
  now = await pieces(p);
  assert.deepEqual(now.slice(0, base.length), base, 'the ship is as it was');
  assert(now.length > base.length && apart(now), 'nothing on top of something else');
  assert.equal(choked(now).size, choked(base).size, 'nothing in front of a nozzle');
  await back('a stroke across the ship');

  // The phone takes the touch away, a second finger comes down, or another app opens: nothing is laid.
  await pick('corridor');
  const [a, b] = [await at(-8, -4), await at(-4, -4)];
  await f.rest(a);
  await f.slide(b);
  await f.lose();
  await settle(base, 'the phone took the touch away');
  await f.rest(a);
  await f.slide(b);
  await background(p, true);
  await wait(50);
  await background(p, false);
  await f.up();
  await settle(base, 'another app opened in the middle');
  const size = await cell(p);
  await f.down(a, b);
  await f.slide([{ x: a.x - 20, y: a.y }, { x: b.x + 20, y: b.y }]);
  await f.up();
  assert((await cell(p)) > size, 'two fingers still zoom');
  await settle(base, 'two fingers lay nothing');
  assert.deepEqual(await history(p), [0, 1], 'no steps from any of it');
  assert(await action(p, 'clearTool').count(), 'the corridor is still in the hand');
  await tap(p, 'clearTool');
  await tap(p, 'fitGrid');
}

/** The largest design there can be, and a slow phone as far as Chromium can play one. A touch that ends badly while the
 * picture is still being worked out must leave nothing behind, not even a moment later. */
async function big(p: Page, name: string) {
  // Smaller, so that the spot is not under the meters.
  await tap(p, 'outGrid');
  await tap(p, 'outGrid');
  await tap(p, 'part:corridor');
  await fingers(p).then(async (f) => f.drag(await grid(p, -5, -4)));
  await tap(p, 'leaveGrid');
  await p.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('belt-foundry.plan.2.'))!;
    const draft = JSON.parse(localStorage.getItem(key)!);
    // Rows of plating below the ship.
    for (let i = 0; draft.pieces.length < 380; i++) draft.pieces.push({ type: 'plating', x: (i % 40) - 20, y: 6 + Math.floor(i / 40), rot: 0 });
    localStorage.setItem(key, JSON.stringify(draft));
  });
  await tap(p, 'build');
  const base = await pieces(p);
  assert.equal(base.length, 380);
  const session = p.context().browser()!.browserType().name() === 'chromium' ? await p.context().newCDPSession(p) : undefined;
  await session?.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await tap(p, 'fitGrid');
  const f = await fingers(p);
  const same = async (why: string) => {
    for (const ms of [50, 900]) {
      await wait(ms);
      assert.equal(JSON.stringify(await pieces(p)), JSON.stringify(base), why);
      assert.deepEqual(await history(p), [0, 0], why);
    }
  };
  /** Every way in which a touch ends badly, while `go` is under way. */
  const spoil = async (go: () => Promise<void>, what: string) => {
    await go();
    await f.lose();
    await same(what + ', the phone took the touch away');
    await go();
    await background(p, true);
    await background(p, false);
    await f.up();
    await same(what + ', another app opened');
    await go();
    await f.up();
  };
  const [a, b] = [await grid(p, -19, 2), await grid(p, 19, 4)];
  await tap(p, 'part:corridor');
  const began = Date.now();
  await spoil(async () => {
    await f.rest(a);
    await f.slide(b, 6);
  }, 'painting');
  await wait(300);
  const { length } = await pieces(p);
  assert(length > base.length && length <= 400, 'and a stroke that ends well is laid: ' + length);
  await tap(p, 'clearTool');
  await tap(p, 'undo');
  await tap(p, 'select');
  const corners = [await grid(p, -21, 5), await grid(p, 20, 15)];
  await f.down(corners[0]);
  await f.slide(corners[1], 4);
  await f.up();
  await wait(300);
  const some = await chosen(p);
  assert.match(some, /^3\d\d selected$/);
  const from = await grid(p, 0, 8);
  const go = async () => {
    await f.down(from);
    await f.slide({ x: from.x, y: from.y + 2 * (await cell(p)) }, 6);
  };
  const plain = JSON.stringify(await pieces(p));
  for (const how of ['lost', 'away'] as const) {
    await go();
    if (how === 'lost') await f.lose();
    else {
      await background(p, true);
      await background(p, false);
      await f.up();
    }
    for (const ms of [50, 900]) {
      await wait(ms);
      assert.equal(JSON.stringify(await pieces(p)), plain, 'moving 300 rooms, ' + how);
      assert.equal(await chosen(p), some, 'they stay selected');
    }
  }
  await go();
  await f.up();
  await wait(300);
  assert.notEqual(JSON.stringify(await pieces(p)), plain, 'and a move that ends well is done');
  assert.equal(await chosen(p), some);
  await shot(p, name + '-paint-big');
  console.log('380 rooms, all of it in', ((Date.now() - began) / 1000).toFixed(1), 's');
  await session?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
}

async function select(p: Page, name: string) {
  const { f, base, settle } = await setUp(p);
  const at = async (x: number, y: number) => {
    const [c, half] = [await grid(p, x, y), 0];
    return { x: c.x + half, y: c.y };
  };
  const mid = (m: Piece) => {
    const { x, y, w, h } = boxOf(m);
    return at(x + Math.floor((w - 1) / 2), y + Math.floor((h - 1) / 2));
  };
  const room = (t: ModuleType) => base.findIndex((m) => m.type === t);
  await tap(p, 'outGrid');
  await tap(p, 'select');
  assert.equal(await chosen(p), '0 selected');
  const some = [room('smallStorage'), room('reactor')];
  for (const i of some) await f.drag(await mid(base[i]));
  assert.equal(await chosen(p), '2 selected');
  await f.drag(await mid(base[some[0]]));
  assert.equal(await chosen(p), '1 selected', 'a second tap takes it out');
  await f.drag(await mid(base[some[0]]));
  await shot(p, name + '-select-two');
  await settle(base, 'choosing changes nothing');

  // All of them move by the same cells, keep who they are, and cost nothing.
  const from = await mid(base[some[0]]);
  const down = 3 * (await cell(p));
  await f.down(from);
  await f.slide({ x: from.x, y: from.y + down });
  await shot(p, name + '-select-moving');
  await settle(base, 'nothing moves before letting go');
  await f.up();
  const moved = base.map((m, i) => (some.includes(i) ? { ...m, y: m.y + 3 } : m));
  await settle(moved, 'both moved together');
  assert.deepEqual(await p.evaluate(() => window.watchBelt.bill), {}, 'moving costs no parts');
  assert.deepEqual(await history(p), [1, 0]);
  await tap(p, 'undo');
  await settle(base, 'one step back');
  assert.equal(await chosen(p), '2 selected', 'still selected after undo');
  await tap(p, 'redo');
  await settle(moved, 'and again');
  assert.equal(await chosen(p), '2 selected');
  await tap(p, 'undo');

  // Onto something else: it says what is in the way, and none of them moves.
  await f.down(from);
  await f.slide({ x: from.x, y: from.y - 2 * (await cell(p)) });
  assert.match(await says(p), /In the way: /);
  await shot(p, name + '-select-blocked');
  await f.up();
  assert.match(await says(p), /Nothing was moved/);
  await settle(base, 'none of them moved');

  // Interrupted: nothing moves, and they are still selected.
  await f.down(from);
  await f.slide({ x: from.x, y: from.y + down });
  await f.lose();
  await settle(base, 'the phone took the touch away');
  await f.down(from);
  await f.slide({ x: from.x, y: from.y + down });
  await background(p, true);
  await wait(50);
  await background(p, false);
  await f.up();
  await settle(base, 'another app opened in the middle');
  const size = await cell(p);
  await f.down(from, { x: from.x + 70, y: from.y });
  await f.slide([{ x: from.x - 20, y: from.y }, { x: from.x + 95, y: from.y }]);
  await f.up();
  assert((await cell(p)) > size, 'two fingers zoom');
  await settle(base, 'and move nothing');
  assert.equal(await chosen(p), '2 selected');
  await tap(p, 'fitGrid');
  await tap(p, 'outGrid');

  // A box from an empty corner over the whole ship takes everything. Then the whole ship moves.
  await tap(p, 'clearGroup');
  assert.equal(await chosen(p), '0 selected');
  const all = base.map(boxOf);
  const [left, top] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))];
  const [right, bottom] = [Math.max(...all.map((b) => b.x + b.w)), Math.max(...all.map((b) => b.y + b.h))];
  const [c1, c2] = [await at(left - 1, top - 1), await at(right, bottom)];
  await f.down(c2);
  await f.slide(c1);
  await shot(p, name + '-select-box');
  await f.up();
  assert.equal(await chosen(p), base.length + ' selected');
  await settle(base, 'a box moves nothing');
  const whole = await mid(base[some[0]]);
  await f.drag(whole, { x: whole.x + 2 * (await cell(p)), y: whole.y });
  const shifted = base.map((m) => ({ ...m, x: m.x + 2 }));
  await settle(shifted, 'the whole ship moved');
  await tap(p, 'undo');
  await settle(base, 'back');
  await tap(p, 'select');
  assert.equal(await action(p, 'clearGroup').count(), 0, 'Select is over');
  // One room alone moves as before.
  await f.drag(from, { x: from.x, y: from.y + down });
  await settle(base.map((m, i) => (i === some[0] ? { ...m, y: m.y + 3 } : m)), 'a single room still moves by itself');
  await tap(p, 'undo');
  await tap(p, 'fitGrid');
}

/** A half finished design is there again as it was left, also when it cannot be built like that. */
async function kept(p: Page) {
  const { f, base } = await setUp(p);
  await tap(p, 'outGrid');
  await tap(p, 'outGrid');
  await tap(p, 'part:corridor');
  await f.paint(await grid(p, -8, -5), await grid(p, -5, -4));
  await tap(p, 'clearTool');
  assert.equal((await pieces(p)).length, base.length + 5);
  await tap(p, 'select');
  const i = base.findIndex((m) => m.type === 'smallStorage');
  const from = await grid(p, base[i].x, base[i].y);
  await f.drag(from);
  await f.drag(from, { x: from.x, y: from.y + 4 * (await cell(p)) });
  const now = await pieces(p);
  assert.notDeepEqual(now, base);
  assert(await action(p, 'apply').isDisabled(), 'loose rooms cannot be built');
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  // New rooms have no number yet, before and after.
  const plain = (list: Piece[]) => JSON.parse(JSON.stringify(list));
  assert.deepEqual(plain(await pieces(p)), plain(now), 'the same after closing the builder');
  await tap(p, 'materials');
  await tap(p, 'resetPlan', '.panels');
  await tap(p, 'yes');
}

async function damaged(p: Page, name: string) {
  const { f, base, settle } = await setUp(p);
  await tap(p, 'select');
  for (const type of ['smallStorage', 'reactor'] as const) {
    const m = base.find((m) => m.type === type)!;
    await f.drag(await grid(p, m.x, m.y));
  }
  assert.equal(await chosen(p), '2 selected');
  const m = base.find((m) => m.type === 'reactor')!;
  const from = await grid(p, m.x, m.y);
  await f.down(from);
  await f.slide({ x: from.x, y: from.y + 3 * (await cell(p)) });
  assert.match(await says(p), /Damaged: .*Repair to 100% first/);
  await shot(p, name + '-select-damaged');
  await f.up();
  await settle(base, 'none of them moved');
  assert.equal(await chosen(p), '2 selected');
}

const errors: string[] = [];
const parts = process.env.PART?.split(',');
const wants = (part: string) => !parts || parts.includes(part);
try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      for (const [width, height] of [
        [844, 390],
        [568, 320],
      ]) {
        if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
        const name = engine.name() + '-' + width;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        let p = await context.newPage();
        try {
          await launch(p, url, errors);
          await observe(p);
          await solo(p, 7, 0);
          await tap(p, 'build');
          await reveal(p, 'category:Structure', 'category:Bots');
          if (wants('hold')) await hold(p, name);
          if (wants('paint')) await paint(p, name);
          if (wants('select')) await select(p, name);
          if (wants('kept')) await kept(p);
          if (wants('big')) await big(p, name);
          if (wants('damaged')) {
            await tap(p, 'leaveGrid');
            await tap(p, 'menu');
            await tap(p, 'exit');
            await action(p, 'slots').waitFor();
            await p.evaluate(
              async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-damage')).saveDamage('smallStorage', 40),
              '/tests/belt-foundry-ui-damage.ts',
            );
            await p.close();
            p = await context.newPage();
            await launch(p, url, errors);
            await observe(p);
            await tap(p, 'slots');
            await tap(p, 'slot:0');
            await tap(p, 'hide');
            await tap(p, 'build');
            await damaged(p, name);
          }
        } catch (e) {
          await shot(p, name + '-paint-failure');
          throw Error(name + ': ' + (e as Error).message, { cause: e });
        }
        console.log('Checked', name);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS painting and moving several rooms');
} finally {
  await server.close();
}
