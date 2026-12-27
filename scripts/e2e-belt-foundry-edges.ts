/** What is drawn along the edges, on a large and a small phone:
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
/** Colours of what is drawn for a rival's two stores, whatever is in them. */
async function stores(p: Page, name: string) {
  const ids = await p.evaluate(() => {
    const [id] = Object.entries(window.watchBelt.view.ships).find(([, s]) => !s.own && s.name === 'Warden')!;
    window.watchBelt.lookAt(+id, 58);
    return id;
  });
  await settle(p);
  await shot(p, name);
  return p.evaluate((id) => window.watchBelt.picture(+id, ['smallStorage', 'batteryRoom']), ids);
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
      // The visitor was put into the save. It is on the map as soon as somebody has looked.
      await p.waitForFunction(() => Object.values(window.watchBelt.view.ships).some((s) => !s.own && s.name === 'Warden'));
      await freeze(p);
      pictures.push(await stores(p, name(full ? 'rival-full' : 'rival-empty')));
      if (!full) continue;
      await tap(p, 'center');
      await settle(p);
      await shot(p, name('ship'));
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
      const plate = list.find((m) => m.type === 'plating')!;
      const [a, b] = [await grid(p, plate.x, plate.y), await grid(p, back.x + 2, back.y)];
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
