/** What is drawn along the edges, on a large and a small phone:
 * - the map goes on under the bar with the ship controls, and to the bottom of the screen when that is put away.
 *   A turned ship is not cut off there, and a finger finds the same room as the eye;
 * - angled plating is outlined along its slope, and nothing is drawn across a nozzle;
 * - the stores of a rival look the same, full or empty, and the own ones show what is in them;
 * - the builder shows the cells a thruster needs free, and says what is wrong.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, grid, observe, pieces, tap } from './belt-foundry-input';
import { freeze, launch, mode, site, shot, solo } from './belt-foundry-play';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const settle = (p: Page) => p.waitForTimeout(250);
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
/** Colours of what is drawn for a rival's two stores, whatever is in them. */
async function stores(p: Page, name: string) {
  const ids = await p.evaluate(() => {
    const [id] = Object.entries(window.watchBelt.view.ships).find(([, s]) => !s.own && s.name === 'Warden')!;
    window.watchBelt.lookAt(+id, 58);
    return id;
  });
  await settle(p);
  await shot(p, name);
  return p.evaluate((id) => window.watchBelt.picture(+id, ['storage', 'batteryRoom']), ids);
}
try {
  for (const [width, height] of process.argv.includes('--small') ? [[667, 375]] : process.argv.includes('--large') ? [[956, 440]] : [[956, 440], [667, 375]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const large = width > 700;
    const name = (n: string) => `${width}-${n}-${engine.name()}`;
    let p = await context.newPage();
    await launch(p, url, errors);
    await solo(p, 7, 1);
    await observe(p);
    const pictures: string[][] = [];
    for (const full of [true, false]) {
      if (await action(p, 'close').count()) await tap(p, 'close');
      await tap(p, 'menu');
      await tap(p, 'exit');
      await action(p, 'slots').waitFor();
      await p.evaluate(async ([path, full]) => ((await import(path as string)) as typeof import('../tests/belt-foundry-ui-rooms')).saveEdges(full as boolean), ['/tests/belt-foundry-ui-rooms.ts', full] as const);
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
      pictures.push(await stores(p, name(full ? 'rival-full' : 'rival-empty')));
      if (!full) continue;
      await tap(p, 'center');
      await settle(p);
      await shot(p, name('ship'));
      await bar(p, name, height);
      // The own ship close up: slopes, nozzles, what is in the store.
      const parts = await p.evaluate(() => Object.entries(window.watchBelt.ship!.modules).filter(([, m]) => m.type === 'wedge' || m.type === 'thruster').map(([id]) => +id));
      for (const [i, id] of parts.entries()) {
        await p.evaluate((id) => window.watchBelt.lookAtRoom(id, 90), id);
        await settle(p);
        if (large || i % 3 === 0) await shot(p, name('part-' + i));
      }
      await p.evaluate(() => window.watchBelt.unfocus());
      for (const [n, scale] of [['near', 66], ['far', 13]] as const) {
        await p.evaluate((s) => window.watchBelt.lookAt(undefined, s), scale);
        await settle(p);
        await shot(p, name('own-' + n));
      }
      await tap(p, 'build');
      await settle(p);
      if (!large) await tap(p, 'fold');
      await tap(p, 'fitGrid');
      await settle(p);
      // A thruster in the hand shows what it needs free. One room more in there, and it says so and cannot be applied.
      const list = await pieces(p);
      const back = list.find((m) => m.type === 'thruster' && m.rot === 0)!;
      const press = async (x: number, y: number) => {
        const at = await grid(p, x, y);
        await p.touchscreen.tap(at.x, at.y);
        await settle(p);
      };
      await press(back.x, back.y);
      await shot(p, name('builder-thruster'));
      assert(!(await p.locator('.drawing output.error').count()));
      for (let i = 0; i < 4; i++) {
        await tap(p, 'rotate');
        await settle(p);
        if (i < 3) await shot(p, name('builder-turned-' + i));
      }
      const wedge = list.find((m) => m.type === 'wedge' && m.rot === 2)!;
      await press(wedge.x, wedge.y);
      await shot(p, name('builder-wedge'));
      const store = list.find((m) => m.type === 'plating')!;
      const [a, b] = [await grid(p, store.x, store.y), await grid(p, back.x + 3, back.y)];
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 8 });
      await p.mouse.up();
      await settle(p);
      assert.match(await p.locator('.drawing output').innerText(), /Keep 2 cells behind the thruster free/);
      assert(await action(p, 'apply').isDisabled());
      await shot(p, name('builder-blocked'));
      await tap(p, 'undo');
      await settle(p);
      assert(!/Keep 2 cells/.test(await p.locator('.drawing output').innerText()));
      await tap(p, 'leaveGrid');
    }
    assert.deepEqual(pictures[0], pictures[1], 'a full store of a rival looks like an empty one');
    assert.equal(pictures[0].length, 2);
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
