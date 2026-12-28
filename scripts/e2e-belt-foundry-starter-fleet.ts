/** Real touch input and the ordinary launcher, one phone-sized browser at a time. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { COURIER, PROSPECTOR, inspect, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';
import { action, above, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];
const plain = (list: readonly Placed[]) => list.map(({ type, x, y, rot }) => ({ type, x, y, rot }));
const p = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const label = engine.name() + '-fleet-';
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await tap(p, 'solo');
  await tap(p, 'mode:colony');
  await tap(p, 'rivals:0');
  await p.locator('[name=seed]').fill('11');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => window.watchBelt.ship?.name === 'Prospector');
  const courier = await p.evaluate(() => Object.entries(window.watchBelt.view.ships).find(([, s]) => s.own && s.courier)?.[0]);
  assert(courier);
  const f = await fingers(p);
  const put = async (folder: string, type: ModuleType, x: number, y: number) => {
    await reveal(p, 'category:' + folder);
    if (type === 'oxygen') await reveal(p, 'family:Oxygen');
    const from = await middle(action(p, 'part:' + type));
    const goal = await above(p, type, x, y);
    await f.down(from);
    await f.slide(goal);
    await p.waitForTimeout(150);
    await f.up();
    const draft = await pieces(p);
    assert(draft.some(m => m.type === type && m.x === x && m.y === y), JSON.stringify({ type, x, y, goal, last: draft.at(-1) }));
    assert.deepEqual(inspect(draft).issues, []);
    assert(await action(p, 'apply').isEnabled());
  };
  for (const ship of [PROSPECTOR, COURIER]) {
    if (ship === COURIER) {
      await tap(p, 'ships');
      await tap(p, 'choose:' + courier);
    }
    await tap(p, 'build');
    await p.locator('.drawing canvas').waitFor();
    await p.waitForFunction(() => /^\d+:\d\d\.\d$/.test(document.querySelector('.trip-time b')?.textContent ?? ''));
    assert.deepEqual(plain(await pieces(p)), plain(ship.modules));
    await shot(p, label + ship.name);
    if (ship === PROSPECTOR) {
      await put('Industry', 'fab1', -2, 1);
      await put('Storage', 'largeStorage', -4, -4);
    } else {
      await reveal(p, 'category:Bots');
      await action(p, 'part:smallBotBay').scrollIntoViewIfNeeded();
      assert.match(await action(p, 'part:smallBotBay').innerText(), /4 bots/);
      await shot(p, label + 'bay');
      await put('Passengers', 'cabin', -2, -4);
      await put('Passengers', 'oxygen', -5, 1);
      await put('Storage', 'largeStorage', -2, 3);
    }
    const rooms = await pieces(p);
    assert.deepEqual(plain(rooms.slice(0, ship.modules.length)), plain(ship.modules));
    await p.waitForTimeout(450);
    await shot(p, label + ship.name + '-expanded');
    await tap(p, 'apply');
    await p.locator('.workshop').waitFor({ state: 'hidden' });
    await p.waitForFunction(n => Object.keys(window.watchBelt.ship!.modules).length === n, rooms.length, { timeout: 150000 });
    const { storage, bots } = inspect(rooms);
    console.log(engine.name(), ship.name, rooms.length, 'completed modules,', storage, 'capacity,', bots, 'bots');
  }
  assert.equal(await p.evaluate(() => window.watchBelt.view.me.cash), 100000);
  assert.deepEqual(errors, []);
} catch (e) {
  console.log(errors);
  await shot(p, label + 'failure');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
