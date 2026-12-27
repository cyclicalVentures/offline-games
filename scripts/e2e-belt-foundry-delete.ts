/** Deleting rooms in the ship builder, by touch, for one room and for several.
 *
 * On phones of all widths and heights, with a notch, after typing a name and after turning the phone: Delete is on the
 * screen, whole, with its icon, and nothing lies on it. One tap is one step of Undo and sends nothing to the match.
 * A quick second tap on Place, Done or Delete never deletes anything.
 * The name beside the buttons is whole for every room there is, on two lines at most and with no word broken.
 * BELT_SHOTS keeps pictures. --webkit runs it in WebKit. --colony tries the names of the rooms of a colony match as well. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES, MODULE_TYPES, PAINTED, isBuildableIn, type ModuleType } from '../src/games/belt-foundry/shared';
import { action, grid, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { wait } from './belt-foundry-touch';
import { viewport } from './belt-foundry-viewport';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
/** Width, height and what a notch takes on the left and on the right. */
const screens = [
  [873, 393, 0, 0],
  [873, 412, 59, 59],
  [851, 393, 0, 0],
  [844, 390, 47, 47],
  [844, 440, 0, 0],
  [800, 360, 0, 0],
  [780, 360, 40, 0],
  [780, 360, 47, 47],
  [740, 360, 0, 0],
  [720, 360, 47, 47],
  [667, 375, 0, 0],
  [640, 360, 0, 0],
  [640, 320, 47, 47],
  [568, 320, 0, 0],
  [568, 320, 47, 47],
];
/** Every room whose name can stand in the row. */
const ROOMS = process.argv.includes('--colony') ? MODULE_TYPES : MODULE_TYPES.filter((t) => isBuildableIn('warp', t) || !isBuildableIn('colony', t));
const server = await site('contract');
const browser = await engine.launch();
const errors: string[] = [];
const wrong: string[] = [];
const [W, H] = [844, 390];
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await context.newPage();
const cdp = engine === chromium ? await context.newCDPSession(p) : undefined;
const drawn = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** What is wrong with the row under the drawing. `want` are the buttons that have to be there, `names` what else could
 * stand beside them. */
const faults = (want: string[], names: string[] = []) =>
  p.evaluate(([want, names]) => {
    const bad: string[] = [];
    const pads = getComputedStyle(document.querySelector('.workshop')!);
    const [left, right, bottom] = [pads.paddingLeft, pads.paddingRight, pads.paddingBottom].map(parseFloat);
    const buttons = [...document.querySelectorAll<HTMLElement>('.drydock footer button')].filter((b) => b.getClientRects().length);
    for (const key of want) if (!buttons.some((b) => b.dataset.do === key)) bad.push('no ' + key);
    for (const b of buttons) {
      const key = b.dataset.do!;
      const r = b.getBoundingClientRect();
      if (r.width < 43.9 || r.height < 43.9) bad.push(key + ' is small');
      if (r.left < left - 1 || r.right > innerWidth - right + 1 || r.bottom > innerHeight - bottom + 1) bad.push(key + ' is off the screen');
      for (const x of [r.left + 5, (r.left + r.right) / 2, r.right - 5])
        if (!b.contains(document.elementFromPoint(x, (r.top + r.bottom) / 2))) bad.push(key + ' is covered');
      const icon = b.querySelector('svg')?.getBoundingClientRect();
      const words = b.querySelector('span')?.getBoundingClientRect();
      if (!icon || icon.width < 16 || icon.height < 16) bad.push(key + ' has no icon');
      if (!b.title && !words?.width) bad.push(key + ' has no words');
      for (const q of [icon, words])
        if (q && (q.left < r.left + 1 || q.right > r.right - 1 || q.top < r.top + 1 || q.bottom > r.bottom - 1)) bad.push(key + ' is cut off');
      if (icon && words && icon.bottom > words.top + 1 && icon.right > words.left + 1) bad.push(key + ' has its icon on the words');
    }
    const label = document.querySelector<HTMLElement>('.drydock footer .grow')!;
    const own = label.textContent!;
    const place = label.parentElement!.getBoundingClientRect();
    const range = document.createRange();
    for (const name of [own, ...names]) {
      label.textContent = name;
      const box = label.getBoundingClientRect();
      const lines = new Set<number>();
      for (const { index, 0: word } of name.matchAll(/\S+/g)) {
        range.setStart(label.firstChild!, index);
        range.setEnd(label.firstChild!, index + word.length);
        const parts = [...range.getClientRects()];
        for (const r of parts) lines.add(Math.round(r.top));
        const cut = parts.some((r) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < place.top || r.bottom > place.bottom);
        if (parts.length !== 1 || cut) bad.push(`“${word}” of ${name} is ${cut ? 'cut off' : 'broken'}, ${Math.round(box.width)} wide`);
      }
      if (lines.size > 2) bad.push(name + ' takes ' + lines.size + ' lines');
    }
    label.textContent = own;
    return bad;
  }, [want, names] as const);
/** `rooms` are all that the row could name in this scene. */
const everywhere = async (scene: string, want: string[], rooms: readonly ModuleType[] = []) => {
  for (const [w, h, left, right] of screens) {
    await viewport(p, cdp, w, h, left, right);
    await drawn(p);
    const name = [w, h, left ? 'notch' + left + (right ? '' : 'left') : '', scene, engine.name()].filter(Boolean).join('-');
    for (const fault of await faults(want, rooms.map((t) => MODULES[t].name))) wrong.push(name + ': ' + fault);
    await shot(p, name);
  }
  await viewport(p, cdp, W, H, 0);
  await drawn(p);
};
const history = () => p.evaluate(() => window.watchBelt.history);
const sent = () => p.evaluate(() => (window as unknown as { intentLog: { type: string }[] }).intentLog);
const room = async (type: ModuleType) => {
  const m = (await pieces(p)).find((m) => m.type === type)!;
  const at = await grid(p, m.x, m.y);
  await p.touchscreen.tap(at.x, at.y);
};
/** Two taps on the very same place, as fast as a finger can. */
const twice = async (key: string) => {
  const at = await middle(action(p, key));
  await p.touchscreen.tap(at.x, at.y);
  await p.touchscreen.tap(at.x, at.y);
  await wait(60);
};
const called = async (name: string) => assert.equal(await action(p, 'erase').getAttribute('aria-label'), name);
/** Undo brings everything back in one step, Redo takes it away again. */
const back = async (before: unknown, after: unknown, steps: number) => {
  assert.deepEqual(await pieces(p), after);
  assert.deepEqual(await history(), [steps, 0], 'one step');
  await tap(p, 'undo');
  assert.deepEqual(await pieces(p), before, 'Undo brings all of it back');
  await tap(p, 'redo');
  assert.deepEqual(await pieces(p), after, 'Redo takes it away again');
  await tap(p, 'undo');
  assert.deepEqual(await pieces(p), before);
};

try {
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await tap(p, 'solo');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await tap(p, 'build');
  await tap(p, 'fold');
  await tap(p, 'fitGrid');
  const base = await pieces(p);
  /** There are two of these, and `room` taps the first one. */
  const bin = base.find((m) => m.type === 'smallStorage')!;
  const orders = (await sent()).length;

  // Nothing is chosen, so there is nothing to delete.
  assert(await action(p, 'erase').isDisabled());
  await everywhere('nothing', ['undo', 'redo', 'erase']);

  // One room.
  await room('smallStorage');
  await called('Delete');
  assert.match(await p.locator('.drydock footer .grow').innerText(), new RegExp(MODULES.smallStorage.short ?? MODULES.smallStorage.name));
  await everywhere('one', ['erase', 'undo', 'redo', 'rotate'], ROOMS);
  await twice('erase');
  await back(base, base.filter((m) => m !== bin), 1);

  // Several rooms, with the corridors that the others need.
  await tap(p, 'select');
  assert(await action(p, 'erase').isDisabled());
  for (const type of ['smallStorage', 'reactor'] as const) await room(type);
  await called('Delete 2 rooms');
  const halls = base.filter((m) => m.type === 'corridor');
  for (const m of halls) {
    const at = await grid(p, m.x, m.y);
    await p.touchscreen.tap(at.x, at.y);
  }
  await called(`Delete ${halls.length + 2} rooms`);
  await everywhere('group', ['erase', 'undo', 'redo', 'clearGroup', 'select']);

  // The phone upright and back. They are still chosen.
  await p.setViewportSize({ width: H, height: W });
  await p.locator('.bf .turn').waitFor();
  await p.setViewportSize({ width: W, height: H });
  await p.locator('.bf .turn').waitFor({ state: 'hidden' });
  await called(`Delete ${halls.length + 2} rooms`);
  assert.deepEqual(await faults(['erase', 'undo']), []);

  // The keyboard for the name of a blueprint. That panel darkens the builder, and nothing behind it can be tapped.
  // The way out is above the keyboard, and then Delete is there at once.
  for (const [w, h, left, right] of [[844, 390, 47, 47], [800, 360, 0, 0], [568, 320, 0, 0]]) {
    await viewport(p, cdp, w, h, left, right);
    await tap(p, 'designs');
    await p.locator('[name=designName]').focus();
    await p.evaluate((height) => {
      Object.defineProperty(visualViewport!, 'height', { value: height, configurable: true });
      visualViewport!.dispatchEvent(new Event('resize'));
    }, Math.round(h * 0.52));
    await p.locator('.bf.keyboard').waitFor();
    await drawn(p);
    const name = [w, h, 'keyboard', engine.name()].join('-');
    await shot(p, name);
    const at = await middle(action(p, 'erase'));
    // On the smallest phone the panel itself lies there.
    if (at.x < (await p.locator('.sheet').boundingBox())!.x) await p.touchscreen.tap(at.x, at.y);
    assert.deepEqual(await pieces(p), base, 'behind the panel nothing is deleted');
    const cross = await action(p, 'close').evaluate((e) => e.getBoundingClientRect().bottom - visualViewport!.height);
    if (cross > 0) wrong.push(name + ': the way out is under the keyboard');
    await tap(p, 'close');
    await p.locator('.sheet').waitFor({ state: 'hidden' });
    await p.evaluate(() => {
      delete (visualViewport as unknown as { height?: number }).height;
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    await p.locator('.bf.keyboard').waitFor({ state: 'hidden' });
    await drawn(p);
    await called(`Delete ${halls.length + 2} rooms`);
    for (const fault of await faults(['erase', 'undo'])) wrong.push(name + ' closed: ' + fault);
  }
  await viewport(p, cdp, W, H, 0);
  await drawn(p);

  await twice('erase');
  const rest = base.filter((m) => m !== bin && !['reactor', 'corridor'].includes(m.type));
  assert(await action(p, 'apply').isDisabled(), 'the rooms that are left do not hold together');
  assert(await action(p, 'erase').isDisabled(), 'nothing is chosen any more');
  await back(base, rest, 1);
  await tap(p, 'select');

  // A second tap on Place or Done deletes nothing, and turns nothing.
  await tap(p, 'fold');
  await reveal(p, 'category:Industry');
  await tap(p, 'part:fab1');
  assert.equal(await action(p, 'erase').count(), 0, 'a new part is not there to delete yet');
  await action(p, 'clearTool').waitFor();
  await tap(p, 'fold');
  await everywhere('new', ['undo', 'redo', 'rotate', 'clearTool', 'place'], ROOMS);
  await twice('place');
  const more = await pieces(p);
  assert.equal(more.length, base.length + 1, 'it is there once');
  assert.deepEqual(await history(), [1, 0]);
  await called('Delete');
  await tap(p, 'erase');
  await back(more, base, 2);
  await tap(p, 'undo');
  await tap(p, 'fold');
  await reveal(p, 'category:Structure');
  await tap(p, 'part:corridor');
  await tap(p, 'fold');
  await everywhere('corridor', ['undo', 'redo', 'rotate', 'clearTool', 'place'], PAINTED);
  await twice('clearTool');
  await room('smallStorage');
  await tap(p, 'select');
  await room('reactor');
  await twice('select');
  assert.deepEqual(await pieces(p), base, 'Done never deletes');
  assert.equal((await sent()).length, orders, 'nothing is ordered before Apply');

  // Only Apply sends it, and it asks first.
  await room('smallStorage');
  await tap(p, 'erase');
  await tap(p, 'apply');
  await action(p, 'yes').waitFor();
  assert.equal((await sent()).length, orders);
  await tap(p, 'yes');
  await p.waitForFunction((n) => (window as unknown as { intentLog: unknown[] }).intentLog.length > n, orders);
  const order = (await sent())[orders] as unknown as { type: string; modules: { type: string }[] };
  assert.equal(order.type, 'refit');
  assert.deepEqual(order.modules.map((m) => m.type), base.filter((m) => m !== bin).map((m) => m.type));
  assert.deepEqual(wrong, []);
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
