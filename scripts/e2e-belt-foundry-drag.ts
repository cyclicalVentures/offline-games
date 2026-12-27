/** Drag and drop in the ship builder with real touch points, in both engines and on two phone sizes.
 * See belt-foundry-touch.ts for what these touches prove and what they do not.
 * BELT_SHOTS keeps pictures. ENGINE=webkit or WIDTH=568 runs a part of it. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES, type Cell } from '../src/games/belt-foundry/shared';
import type { Piece } from '../src/games/belt-foundry/ui/plan';
import { above, action, grid, middle, observe, pieces, reveal, size, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';
import { fingers, wait } from './belt-foundry-touch';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];

async function play(p: Page, name: string) {
  const f = await fingers(p);
  const snap = (what: string) => shot(p, name + '-' + what);
  const list = p.locator('.drydock aside');
  const says = () => p.locator('.drawing output').innerText();
  const hand = p.locator('.in-hand');
  const scroll = () => list.evaluate((e) => e.scrollTop);
  /** Back to the start of the list, once it has stopped rolling. */
  const top = async () => {
    for (let last = -1, now = await scroll(); now !== last; now = await scroll()) {
      last = now;
      await wait(80);
    }
    await list.evaluate((e) => (e.scrollTop = 0));
  };
  const history = () => p.evaluate(() => window.watchBelt.history);
  const part = async (t: string) => middle(action(p, 'part:' + t));
  const slot = (list: Piece[], type: string) => list.findIndex((m) => m.type === type);
  const page = () => p.evaluate(() => [scrollX, scrollY, visualViewport!.scale, String(getSelection())]);

  const base = await pieces(p);
  /** The click of a tap comes a little after it, later still on a busy computer. */
  const settle = async (want: Piece[], why: string) => {
    for (let i = 0; i < 60 && JSON.stringify(await pieces(p)) !== JSON.stringify(want); i++) await wait(50);
    assert.deepEqual(await pieces(p), want, why + ', steps ' + (await history()));
  };
  const same = (why: string) => settle(base, why);
  const added = async () => (await pieces(p)).filter((m) => !base.some((b) => b.id === m.id && m.id !== undefined));
  /** One undo takes exactly this drag back, one redo brings it again. */
  const once = async (why: string) => {
    const now = await pieces(p);
    assert.deepEqual(await history(), [1, 0], why + ' is one step');
    await tap(p, 'undo');
    await same(why + ' undone');
    await tap(p, 'redo');
    await settle(now, why + ' again');
    await tap(p, 'undo');
    await same(why + ' undone again');
  };
  const clean = async () => {
    await tap(p, 'materials');
    await tap(p, 'resetPlan', '.panels');
    await tap(p, 'yes');
    await same('reset');
    await top();
  };

  // A new part from the list. The picture follows the hand over the list, then the part snaps to cells.
  let a = await part('corridor');
  let goal = await above(p, 'corridor', -6, 0);
  await f.down(a);
  await f.slide({ x: a.x + 26, y: a.y });
  assert(await hand.isVisible(), 'the part is in the hand as soon as it leaves its place');
  await snap('in-hand');
  await f.slide(goal);
  assert(await hand.isHidden(), 'on the grid there is only the ghost');
  await snap('ghost');
  await same('nothing is placed before letting go');
  const cell = await grid(p, -6, 0);
  assert(goal.y - cell.y > 40, 'the ghost is above the finger, not below it');
  await f.up();
  assert.deepEqual(await added(), [{ type: 'corridor', rot: 0, x: -6, y: 0 }]);
  assert.equal(await p.evaluate(() => window.watchBelt.bill.steel), MODULES.corridor.bom.steel);
  await snap('placed');
  await once('a new part');

  // Slanted, in a straight line, and up or down first: the part comes along in all of them.
  const larger = 'fab1';
  for (const [way, middleOf] of [
    ['in a straight line', undefined],
    ['up in the list first', { x: 4, y: -70 }],
    ['down in the list first', { x: -4, y: 50 }],
  ] as [string, Cell | undefined][]) {
    a = await part(larger);
    goal = await above(p, larger, -7, -3);
    await f.drag(a, ...(middleOf ? [{ x: a.x + middleOf.x, y: a.y + middleOf.y }] : []), goal);
    assert.deepEqual((await added()).map((m) => [m.type, m.x, m.y]), [[larger, -7, -3]], way);
    await once(way);
  }
  await top();

  // Up and down in the list only scrolls it. It rolls on after a quick swipe and stops at a touch.
  const row = await part('plating');
  await f.drag(row, { x: row.x + 12, y: row.y - 60 });
  const moved = await scroll();
  assert(moved > 40, 'the list follows the finger, ' + moved);
  await same('scrolling adds nothing');
  assert.equal(await p.locator('.partrow .active').count(), 0, 'scrolling chooses nothing');
  await top();
  // It rolls on if the finger lifts within 70 ms of its last movement. On a busy computer the finger of this check
  // may be slower than that. Then it swipes again, and only a quick one counts.
  for (let turn = 1; ; turn++) {
    const gap = p.evaluate(
      () =>
        new Promise<number>((done) => {
          let moved = 0;
          const life = new AbortController();
          const options = { capture: true, signal: life.signal };
          addEventListener('pointermove', (e) => (moved = e.timeStamp), options);
          addEventListener('pointerup', (e) => (life.abort(), done(e.timeStamp - moved)), options);
        }),
    );
    await p.evaluate(() => 0);
    await f.down(row);
    await f.slide({ x: row.x, y: row.y - 90 }, 4);
    await f.up();
    const late = await gap;
    const far = await scroll();
    if (late < 70) {
      assert(far > 95, `the list rolls on, ${far} after a lift within ${late} ms`);
      break;
    }
    assert(turn < 12, 'this computer is too busy for a quick swipe: ' + late + ' ms');
    console.log('The finger lifted', Math.round(late), 'ms after its last movement. Again.');
    await top();
  }
  await top();
  // A swipe that begins on a folder scrolls and does not open or close it.
  const branch = await middle(action(p, 'category:Structure'));
  await f.drag(branch, { x: branch.x, y: branch.y - 40 });
  assert.equal(await action(p, 'category:Structure').getAttribute('aria-expanded'), 'true');
  await top();

  // Where it does not fit it is red, says why, stays there in red, and the design cannot be applied.
  a = await part(larger);
  goal = await above(p, larger, -2, -1);
  await f.down(a);
  await f.slide({ x: a.x + 30, y: a.y });
  await f.slide(goal);
  assert.match(await says(), /overlap/);
  await snap('red');
  await f.up();
  assert.deepEqual((await added()).map((m) => [m.type, m.x, m.y]), [[larger, -2, -1]]);
  assert(await action(p, 'apply').isDisabled());
  assert.match(await says(), /overlap/);
  await snap('red-dropped');
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  assert.deepEqual((await added()).map((m) => [m.type, m.x, m.y]), [[larger, -2, -1]], 'the draft is kept');
  assert(await action(p, 'apply').isDisabled());
  await clean();
  // The part on top can be picked up again, although another room is below it.
  a = await part('plating');
  await f.drag(a, { x: a.x + 40, y: a.y }, await above(p, 'plating', -3, -2));
  await f.drag(await grid(p, -3, -2), await grid(p, -3, -3));
  assert.deepEqual((await added()).map((m) => [m.type, m.x, m.y]), [['plating', -3, -3]]);
  await clean();

  // Letting go over the list, the bars or beside the grid changes nothing.
  for (const [where, end] of [
    ['on the list', await part('plating')],
    ['on the bar at the top', { x: 300, y: 12 }],
  ] as [string, Cell][]) {
    a = await part('corridor');
    await f.drag(a, { x: a.x + 40, y: a.y }, await above(p, 'corridor', -6, 0), end);
    await same('let go ' + where);
    assert.deepEqual(await history(), [0, 0]);
    assert(await hand.isHidden());
  }
  a = await grid(p, -2, 1);
  await f.down(a);
  await f.slide(await grid(p, -6, 1));
  await f.lose();
  await same('the phone took the touch away');

  // A room that is already there: same id, no second bill, one step.
  const at = slot(base, 'smallStorage');
  a = await grid(p, -2, 1);
  await f.down(a);
  await f.slide(await grid(p, -2, 3));
  await snap('moving');
  await f.up();
  assert.deepEqual((await pieces(p))[at], { ...base[at], y: base[at].y + 2 }, 'the room keeps its id');
  assert.deepEqual(await p.evaluate(() => window.watchBelt.bill), {}, 'moving costs no parts');
  await once('a move');
  // Waiting at the edge moves the view, so that a part also gets to where nothing was visible.
  a = await part(larger);
  const before = await grid(p, 0, 0);
  goal = await above(p, larger, -7, -3);
  const box = await p.locator('canvas[data-surface=builder]').boundingBox();
  assert(box);
  await f.down(a);
  await f.slide({ x: goal.x + 40, y: goal.y });
  await f.slide({ x: box.x + 6, y: goal.y });
  await p.waitForFunction((x) => window.watchBelt.grid(0, 0).x > x + 30, before.x);
  await f.up();
  assert((await added())[0].x < -8, 'far left of the ship');
  await clean();
  await tap(p, 'fitGrid');
  // Out and back again is no change.
  a = await grid(p, -2, 1);
  await f.drag(a, await grid(p, -6, 1), a);
  await same('back where it was');
  assert.deepEqual(await history(), [0, 0]);
  await tap(p, 'rotate');
  assert.equal((await pieces(p))[at].rot, 1);
  await once('a turn');

  // A small room moves exactly with the finger and shows above it.
  const small = slot(base, 'airlock');
  a = await grid(p, base[small].x, base[small].y);
  await f.down(a);
  await f.slide({ x: a.x, y: a.y + 2.1 * (await size(p)) });
  if (Math.min(MODULES.airlock.w, MODULES.airlock.h) * (await cells(p)) < 56) assert(await hand.isVisible());
  await snap('small');
  await f.lose();
  await same('small room back');

  // Painting: one stroke, one undo. Off the grid and back in goes on.
  await tap(p, 'part:corridor');
  await f.paint(await grid(p, -6, -3), await grid(p, -3, -3));
  assert.equal((await pieces(p)).length, base.length + 4);
  await snap('painted');
  await once('a stroke');
  await tap(p, 'part:corridor');
  await f.rest(await grid(p, -6, -3));
  await f.slide(await grid(p, -4, -3), 2);
  await f.up();
  assert.equal((await pieces(p)).length, base.length + 3, 'a quick stroke has no holes');
  await tap(p, 'clearTool');
  await once('a quick stroke');

  // Two fingers zoom and pan and never move a part, also when the first one already held one.
  const scale = await size(p);
  const c = await grid(p, -2, 1);
  await f.down(c, { x: c.x + 60, y: c.y });
  await f.slide([{ x: c.x - 20, y: c.y }, { x: c.x + 90, y: c.y }]);
  await f.up();
  assert((await cells(p)) > 1);
  await same('pinching over a room');
  await tap(p, 'fitGrid');
  assert.equal(await size(p), scale);
  assert.deepEqual(await page(), [0, 0, 1, ''], 'the page neither scrolled nor zoomed nor selected text');
  await p.evaluate(() => document.querySelector('.drydock aside')!.scrollTo(0, 0));
}
/** Size of a cell in the builder. */
const cells = async (p: Page) => (await grid(p, 1, 0)).x - (await grid(p, 0, 0)).x;

async function damaged(p: Page, name: string) {
  const f = await fingers(p);
  const base = await pieces(p);
  await f.down(await grid(p, -2, 1));
  await f.slide(await grid(p, -2, 3));
  assert.match(await p.locator('.drawing output').innerText(), /Repair to 100%/);
  await f.up();
  assert.match(await p.locator('.drawing output').innerText(), /Repair to 100%/);
  await shot(p, name + '-damaged');
  assert.deepEqual(await pieces(p), base, 'a damaged room stays');
  await tap(p, 'rotate');
  assert.match(await p.locator('.drawing output').innerText(), /Repair to 100%/);
  assert.deepEqual(await pieces(p), base, 'and does not turn');
}

/** The builder outside of a match works the same way. A name is all it needs to be kept. */
async function blueprint(p: Page, name: string) {
  const f = await fingers(p);
  await tap(p, 'workshop');
  await tap(p, 'newDesign');
  await reveal(p, 'category:Structure', 'category:Industry');
  const base = await pieces(p);
  const history = () => p.evaluate(() => window.watchBelt.history);
  const goal = await above(p, 'fab1', -7, -3);
  await f.down(await middle(action(p, 'part:fab1')));
  await f.slide(goal);
  await shot(p, name + '-blueprint-ghost');
  assert.deepEqual(await pieces(p), base);
  await f.up();
  const added = (await pieces(p)).slice(base.length).map((m) => [m.type, m.x, m.y]);
  assert.deepEqual(added, [['fab1', -7, -3]]);
  assert.deepEqual(await history(), [1, 0]);
  // On to another place, over a room and back, and out of the grid.
  await f.drag(await grid(p, -7, -3), await grid(p, -7, 1));
  assert.deepEqual(await history(), [2, 0]);
  const now = await pieces(p);
  assert.equal(now.at(-1)!.y, 1);
  await f.down(await grid(p, -7, 1));
  await f.slide(await grid(p, base[0].x, base[0].y));
  assert.match(await p.locator('.drawing output').innerText(), /overlap/);
  await f.slide({ x: 300, y: 12 });
  await f.up();
  assert.deepEqual(await pieces(p), now, 'let go on the bar at the top');
  const list = p.locator('.drydock aside');
  await list.evaluate((e) => (e.scrollTop = 0));
  const row = await middle(action(p, 'part:plating'));
  await f.drag(row, { x: row.x + 12, y: row.y - 60 });
  assert((await list.evaluate((e) => e.scrollTop)) > 40, 'the list scrolls');
  assert.deepEqual(await pieces(p), now);
  await tap(p, 'undo');
  await tap(p, 'undo');
  assert.deepEqual(await pieces(p), base);
  await tap(p, 'redo');
  await tap(p, 'apply');
  await p.locator('[name=designName]').fill('Dragged');
  await tap(p, 'saveDesign');
  await tap(p, 'leaveGrid');
  await p.locator('.designs').getByText('Dragged').tap();
  assert.deepEqual((await pieces(p)).slice(base.length).map((m) => [m.type, m.x, m.y]), added, 'kept as it was dragged');
  await tap(p, 'leaveGrid');
  await tap(p, 'home');
}

const errors: string[] = [];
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
        const name = 'drag-' + engine.name() + '-' + width;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        let p = await context.newPage();
        try {
          await launch(p, url, errors);
          await observe(p);
          await solo(p, 7, 0);
          await tap(p, 'build');
          await reveal(p, 'category:Structure', 'category:Industry');
          await play(p, name);
          await tap(p, 'leaveGrid');
          await tap(p, 'menu');
          await tap(p, 'exit');
          await action(p, 'slots').waitFor();
          await blueprint(p, name);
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
        } catch (e) {
          await shot(p, name + '-failure');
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
  await wait(1);
  console.log('PASS drag and drop in the builder');
} finally {
  await server.close();
}
