/** The map goes on under the bar with the ship controls, and to the bottom of the screen when that is put away.
 * A turned ship is not cut off there, and a finger finds the same room as the eye.
 * Every button of the bar shows its icon and its words on phones of all widths, also in the fullest bar.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit, --small or --large on one phone, --icons only
 * looks at the buttons. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, observe, tap } from './belt-foundry-input';
import { freeze, launch, mode, site, shot, solo } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
/** Until the panels are open and the map has glided to where it belongs. How long that takes depends on the computer. */
async function settle(p: Page) {
  let last = '';
  for (let i = 0; i < 30; i++) {
    await p.waitForTimeout(250);
    const now = await p.evaluate(() => (window.watchBelt ? JSON.stringify(window.watchBelt.camera) : ''));
    if (now === last || !now) return;
    last = now;
  }
}
/** The map, the part of it that is framed, the bar, and every room of the ship on the screen. */
const look = (p: Page) =>
  p.evaluate(() => {
    const box = (q: string) => {
      const { left, top, right, bottom } = document.querySelector('.bf ' + q)!.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const { rooms, ship, camera } = window.watchBelt;
    return { map: box('canvas[data-surface=map]'), free: box('.view-field'), bar: box('.orders'), rooms, middle: window.watchBelt.world(ship!), centre: window.watchBelt.world(camera) };
  });
/** Whether something is painted there. The sky is behind the canvas and leaves it clear. */
const painted = (p: Page, at: { x: number; y: number }) =>
  p.evaluate(({ x, y }) => {
    const map = document.querySelector<HTMLCanvasElement>('canvas[data-surface=map]')!;
    const r = map.getBoundingClientRect(),
      k = map.width / r.width;
    const [, , , a] = map.getContext('2d')!.getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data;
    return a;
  }, at);
const near = (a: { x: number; y: number }, b: { x: number; y: number }, by: number, what: string) =>
  assert(Math.hypot(a.x - b.x, a.y - b.y) <= by, `${what}: ${JSON.stringify(a)} and ${JSON.stringify(b)}`);

/** What is wrong with the buttons: an icon or words that are missing, small, cut off or on top of each other. */
const faults = (p: Page) =>
  p.evaluate(() => {
    const bad: string[] = [];
    const bar = document.querySelector<HTMLElement>('.bf .orders')!;
    const pads = getComputedStyle(document.querySelector('.bf .hud')!);
    const [left, right] = [parseFloat(pads.paddingLeft) - 1, innerWidth - parseFloat(pads.paddingRight) + 1];
    const slides = innerWidth <= 620;
    if (!slides && bar.scrollWidth > bar.clientWidth + 1) bad.push(`the bar is ${bar.scrollWidth - bar.clientWidth} too wide`);
    if (bar.offsetHeight > 57) bad.push('the bar is ' + bar.offsetHeight + ' high');
    for (const b of bar.querySelectorAll<HTMLElement>('button')) {
      if (slides) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const name = b.dataset.do!;
      const r = b.getBoundingClientRect();
      const about = bar.getBoundingClientRect();
      if (r.width < 43.9 || r.height < 43.9) bad.push(name + ' is small');
      if (r.left < Math.max(left, about.left - 1) || r.right > Math.min(right, about.right + 1) || r.bottom > innerHeight) bad.push(name + ' is off the screen');
      const icon = b.querySelector('svg');
      const words = b.querySelector('span, b');
      // Systems, Auto collect and the ways to fight are words alone, the ends of the bar are icons alone.
      const both = !b.title && !b.matches('.systems, .tabs *, [data-do=collect]');
      if (both && b.getAttribute('aria-label') !== words?.textContent) bad.push(name + ' is called something else');
      if (!b.title && !words) bad.push(name + ' has no words');
      const parts = both ? [icon, words] : [b.title ? icon : words];
      for (const e of parts) {
        const q = e?.getBoundingClientRect();
        const at = q && document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
        if (!q || q.width < 16 || q.height < 13) bad.push(name + ' shows no ' + (e === icon ? 'icon' : 'words'));
        else if (q.left < r.left + 1 || q.right > r.right - 1 || q.top < r.top + 1 || q.bottom > r.bottom - 1) {
          // Below 620 the bar slides, and Systems is a little shorter there.
          if (!(slides && b.matches('.systems'))) bad.push(name + ' is cut off');
        } else if (!at || !b.contains(at)) bad.push(name + ' is covered');
      }
      if (both && icon && words) {
        const [i, w] = [icon, words].map((e) => e.getBoundingClientRect());
        if (i.bottom > w.top + 1 && i.right > w.left + 1) bad.push(name + ' has its icon on the words');
      }
    }
    return bad;
  });
/** Width, height and what a notch takes on the left and on the right. */
const screens = [
  [932, 430, 0, 0],
  [932, 430, 59, 59],
  [915, 412, 0, 0],
  [915, 412, 40, 0],
  [873, 393, 0, 0],
  [852, 393, 59, 59],
  [851, 393, 0, 0],
  [844, 390, 0, 0],
  [800, 360, 0, 0],
  [780, 360, 40, 0],
  [740, 360, 0, 0],
  [720, 360, 0, 0],
  [667, 375, 0, 0],
  [640, 360, 0, 0],
  [568, 320, 0, 0],
];
async function icons() {
  const table = await site('contract');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    const p = await context.newPage();
    const cdp = engine === chromium ? await context.newCDPSession(p) : undefined;
    await launch(p, table.resolvedUrls!.local[0], errors);
    await observe(p);
    await tap(p, 'solo');
    await tap(p, 'start');
    await p.locator('canvas[data-surface=map]').waitFor();
    const wrong: string[] = [];
    const everywhere = async (scene: string) => {
      for (const [w, h, left, right] of screens) {
        await viewport(p, cdp, w, h, left, right);
        await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const name = [w, left ? 'notch-' : '', scene, engine.name()].join('-').replace(/--+/g, '-');
        for (const fault of await faults(p)) wrong.push(name + ': ' + fault);
        await shot(p, name);
      }
      await viewport(p, cdp, 844, 390, 0);
    };
    await everywhere('calm');
    // Armed, on the way, with a dozen rooms to build.
    await p.evaluate(async (path) => {
      const { furnish } = await import(path);
      const { view } = window.watchBelt;
      furnish(view);
      const s = view.ships[1];
      if (!s.own) return;
      s.still = false;
      s.activity = 'moving';
      for (let i = 0; i < 10; i++) s.ghosts[100 + i] = { ...s.ghosts[91], x: 6 + i };
    }, '/tests/belt-foundry-ui-panels.ts');
    await tap(p, 'center');
    for (const key of ['move', 'takeAim', 'stop', 'construction', 'cargo', 'transfer', 'route']) await action(p, key).waitFor();
    await everywhere('fight');
    await tap(p, 'move');
    await everywhere('move');
    await tap(p, 'queue');
    await action(p, 'pop').waitFor();
    await everywhere('queue');
    await tap(p, 'cancel');
    await tap(p, 'takeAim');
    await everywhere('aim');
    await tap(p, 'cancel');
    await p.evaluate(() => {
      const { view } = window.watchBelt;
      view.me.relief = view.tick + 30 * 754;
    });
    await tap(p, 'center');
    await action(p, 'relief').waitFor();
    await everywhere('rescue');
    assert.deepEqual(wrong, []);
  } finally {
    await context.close();
    await table.close();
  }
}

async function bar(p: Page, name: (n: string) => string, height: number) {
  await tap(p, 'center');
  for (let i = 0; i < 2; i++) await tap(p, 'in');
  await settle(p);
  const open = await look(p);
  assert.equal(Math.round(open.map.bottom), height, 'the map reaches the bottom edge');
  assert(open.free.bottom <= open.bar.top + 6, 'the ship is framed above the bar');
  near(open.middle, { x: (open.free.left + open.free.right) / 2, y: (open.free.top + open.free.bottom) / 2 }, 2, 'in the middle of what is free');
  await shot(p, name('bar-open'));
  await tap(p, 'collapse');
  await settle(p);
  const shut = await look(p);
  assert.equal(Math.round(shut.free.bottom), height, 'nothing is kept free for a bar that is not there');
  near(shut.middle, { x: (shut.free.left + shut.free.right) / 2, y: (shut.free.top + shut.free.bottom) / 2 }, 2, 'in the middle of the whole');
  // Moves the ship down by hand, so that it lies across where the bar used to end.
  const from = { x: (shut.map.left + shut.map.right) / 2 + 70, y: shut.map.top + 90 };
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(from.x, from.y + Math.max(40, height - 30 - shut.middle.y), { steps: 8 });
  await p.mouse.up();
  await settle(p);
  const low = await look(p);
  near(low.middle, { x: shut.middle.x, y: shut.middle.y + Math.max(40, height - 30 - shut.middle.y) }, 3, 'the ship stays under the finger');
  const edge = open.free.bottom;
  const under = low.rooms.filter((r) => r.y > edge + 8 && r.y < height - 6 && r.x > 70 && r.x < low.map.right - 20);
  assert(under.length >= 2, 'rooms where the bar used to be');
  for (const r of under) assert.equal(await painted(p, r), 255, `${r.type} is drawn at ${Math.round(r.y)} of ${height}`);
  await shot(p, name('bar-shut'));
  // Fingers find the room that is drawn there.
  const room = under.find((r) => !['corridor', 'plating', 'wedge'].includes(r.type)) ?? under[0];
  await p.touchscreen.tap(room.x, room.y);
  await p.locator('.sheet h2').waitFor();
  assert.equal(await p.evaluate(() => window.watchBelt.focus?.module), room.id);
  await settle(p);
  await shot(p, name('bar-tapped'));
  // The panel covers a part of the map and moves nothing, and closing it does not either.
  const side = await look(p);
  assert.equal(Math.round(side.map.bottom), height);
  near(side.middle, low.middle, 2, 'the map stands still when a panel opens');
  await tap(p, 'close');
  await settle(p);
  near((await look(p)).middle, low.middle, 2, 'and when it closes');
  // Choosing a ship brings the bar back. Put away and shown again, the map still stands still.
  assert(await p.locator('.orders:not(.collapsed)').count(), 'the bar is back');
  await tap(p, 'collapse');
  await settle(p);
  near((await look(p)).middle, low.middle, 2, 'the map stands still without the bar');
  await tap(p, 'collapse');
  await settle(p);
  near((await look(p)).middle, low.middle, 2, 'and with it');
}
try {
  const some = ['--small', '--large'].some((flag) => process.argv.includes(flag));
  if (!some) await icons();
  const phones = process.argv.includes('--icons') ? [] : process.argv.includes('--small') ? [[667, 375]] : process.argv.includes('--large') ? [[956, 440]] : [[956, 440], [667, 375]];
  for (const [width, height] of phones) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    let p = await context.newPage();
    await launch(p, url, errors);
    await solo(p, 7, 1);
    await observe(p);
    if (await action(p, 'close').count()) await tap(p, 'close');
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    // A ship at an odd angle.
    await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-rooms')).saveEdges(true), '/tests/belt-foundry-ui-rooms.ts');
    await p.close();
    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await tap(p, 'resume');
    await p.locator('canvas[data-surface=map]').waitFor();
    await p.waitForFunction(() => !!window.watchBelt?.ship);
    if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
    await freeze(p);
    await bar(p, (n) => `${width}-${n}-${engine.name()}`, height);
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
