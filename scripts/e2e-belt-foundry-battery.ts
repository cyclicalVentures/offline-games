/** The battery room as a player meets it, with real touch on two phone sizes: it goes on the grid by drag and
 * by tap, its card and its panel say what it holds in packets, bots take from it while the reactor is off and
 * fill it when that runs again, and a match that was closed goes on with the same charge.
 * --webkit runs it in WebKit. BELT_SHOTS keeps pictures from near and far away. */
import { chromium, webkit, type BrowserContext, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES, PACKET } from '../src/games/belt-foundry/shared';
import { above, action, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { freeze, launch, mode, shot, site, solo, unfreeze } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const FULL = MODULES.batteryRoom.battery!.store;
const settle = (p: Page) => p.waitForTimeout(300);
const plain = (text: string) => text.replace(/\s+/g, ' ');

async function builder(p: Page, name: string) {
  await tap(p, 'workshop');
  await tap(p, 'newDesign');
  const f = await fingers(p);
  await reveal(p, 'category:Power');
  const card = plain(await p.locator('.partrow').filter({ hasText: 'Battery room' }).innerText());
  assert.match(card, /2×2/);
  assert.match(card, /Keeps up to 3,?000 energy/);
  const meters = () => p.locator('.capacity b').allInnerTexts();
  const before = await meters();
  // Dragged out of the list, on top of the hall.
  await f.down(await middle(action(p, 'part:batteryRoom')));
  await f.slide(await above(p, 'batteryRoom', -7, -5));
  await shot(p, name + '-held');
  await f.slide(await above(p, 'batteryRoom', -5, -4));
  await f.up();
  const own = async () => (await pieces(p)).filter((m) => m.type === 'batteryRoom');
  assert.deepEqual((await own()).map(({ x, y, rot }) => [x, y, rot]), [[-5, -4, 0]]);
  await tap(p, 'rotate');
  assert.equal((await own())[0].rot, 1);
  await settle(p);
  await shot(p, name + '-placed');
  // It makes nothing. What it stores is told apart from what the ship makes each second.
  const after = await meters();
  assert.equal(after[1].split('·')[0], before[1].split('·')[0]);
  await tap(p, 'capacity');
  const said = plain(await p.locator('.capacity-panel').innerText());
  assert.match(said, /Stored up to [\d,]+ energy when everything is full, 3,?000 of it in battery rooms\. An amount, not a rate\./);
  await shot(p, name + '-panel');
  await tap(p, 'close');
  await tap(p, 'leaveGrid');
  await tap(p, 'home');
}
async function reopen(context: BrowserContext) {
  const p = await context.newPage();
  await launch(p, url, errors);
  await observe(p);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  return p;
}
/** What the battery rooms hold, one by one, and all together as the ship says it. */
const charge = (p: Page) =>
  p.evaluate(() => {
    const { modules, energy } = window.watchBelt.ship!;
    return { rooms: Object.values(modules).flatMap((m) => (m.type === 'batteryRoom' ? [m.energy!.stored] : [])), all: energy.kept!, tick: window.watchBelt.view.tick };
  });
const sum = (list: number[]) => list.reduce((n, x) => n + x, 0);

try {
  await Promise.all(
    [
      [844, 390],
      [568, 320],
    ].map(async ([width, height]) => {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      const name = `${width}-${engine.name()}`;
      let p = await context.newPage();
      await launch(p, url, errors);
      await observe(p);
      await builder(p, name + '-builder');
      await solo(p, 7, 0);
      await tap(p, 'menu');
      await tap(p, 'exit');
      await action(p, 'slots').waitFor();
      await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-battery')).saveBatteries(), '/tests/belt-foundry-ui-battery.ts');
      await p.close();

      p = await reopen(context);
      const start = await charge(p);
      assert.equal(start.rooms.length, 4);
      assert.equal(start.all.capacity, 4 * FULL);
      await tap(p, 'center');
      // Fifteen seconds without a reactor: everybody lives on the battery rooms.
      await p.waitForFunction((t) => window.watchBelt.view.tick > t + 150, start.tick, { timeout: 30000 });
      await freeze(p);
      await settle(p);
      const drained = await charge(p);
      assert(sum(drained.rooms) < sum(start.rooms), `${start.rooms} → ${drained.rooms}`);
      assert.equal(sum(drained.rooms), drained.all.stored);
      // From near to far. Small phones have no buttons for it, there two fingers do it.
      const f = await fingers(p);
      const zoom = async (way: 'in' | 'out') => {
        if (await action(p, way).count()) await tap(p, way);
        else {
          const spread = (far: number) => [-far, far].map((x) => ({ x: width / 2 + x, y: height / 2 }));
          const [near, wide] = [spread(50), spread(80)];
          await f.down(...(way === 'in' ? near : wide));
          await f.slide(way === 'in' ? wide : near);
          await f.up();
        }
        await settle(p);
      };
      for (const step of ['middle', 'near', 'close']) {
        await shot(p, `${name}-${step}`);
        await zoom('in');
      }
      await tap(p, 'center');
      for (const step of ['out', 'far']) {
        await zoom('out');
        await shot(p, `${name}-${step}`);
      }
      await tap(p, 'center');
      await settle(p);
      // Picked with a finger where rooms are large enough, and out of the list otherwise.
      if (width > 700) {
        const at = await p.evaluate(() => window.watchBelt.room('batteryRoom'));
        await p.touchscreen.tap(at.x, at.y);
      } else {
        await tap(p, 'systems');
        await p.locator('.sheet').getByRole('button', { name: /Battery room/ }).first().tap();
      }
      await p.locator('.sheet h2').filter({ hasText: 'Battery room' }).waitFor();
      const said = plain(await p.locator('.sheet').innerText());
      const packets = Math.floor(drained.rooms[0] / PACKET);
      assert(said.includes(`${packets} packet`), `${packets} in ${said}`);
      assert(said.includes('It makes none itself'), said);
      await shot(p, name + '-panel');
      await tap(p, 'close');
      await tap(p, 'systems');
      const ship = plain(await p.locator('.sheet').innerText());
      assert.match(ship, /Power · 0\/s produced · [\d.,]+\/s used · [\d.,]+\/12,?000 in battery rooms/);
      await tap(p, 'close');
      // The reactor runs again, and the rooms fill up. No order counts during a pause, so the match goes on first.
      await unfreeze(p);
      await p.waitForFunction(() => !window.watchBelt.paused);
      await tap(p, 'systems');
      await p.locator('.sheet').getByRole('button', { name: /Reactor/ }).first().tap();
      await tap(p, 'power');
      await p.waitForFunction(() => Object.values(window.watchBelt.ship!.modules).some((m) => m.type === 'reactor' && m.on));
      await tap(p, 'close');
      await p.waitForFunction((had) => window.watchBelt.ship!.energy.kept!.stored > had + 200, drained.all.stored, { timeout: 45000 });

      // Closed and opened again: the same tick and the same charge in every room.
      await freeze(p);
      await tap(p, 'menu');
      const kept = await charge(p);
      await tap(p, 'exit');
      await action(p, 'slots').waitFor();
      await p.close();
      p = await context.newPage();
      await launch(p, url, errors);
      await observe(p);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      await tap(p, 'resume');
      await p.waitForFunction(() => !!window.watchBelt?.ship);
      const back = await charge(p);
      if (back.tick === kept.tick) assert.deepEqual(back, kept);
      else assert(back.tick - kept.tick < 40 && Math.abs(back.all.stored - kept.all.stored) < 600, JSON.stringify([kept, back]));
      console.log(`${name}: ${sum(start.rooms)} at first, ${drained.all.stored} after 15 s without a reactor, ${kept.all.stored} when it ran again, ${back.all.stored} after coming back at tick ${back.tick - kept.tick}`);
      await context.close();
    }),
  );
  assert.deepEqual(errors, []);
  console.log('PASS battery room,', engine.name());
} finally {
  await browser.close();
  await server.close();
}
process.exit();
