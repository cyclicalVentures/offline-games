/** Run with tsx, optionally --webkit, and BELT_SHOTS pointing to a screenshot directory. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { CELL } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';
import { fingers, wait } from './belt-foundry-touch';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site('dev');
const browser = await engine.launch();
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];

async function run(pirate: boolean, width: number, height: number) {
  const mode = pirate ? 'colony' : 'warp';
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const create = await context.newPage();
  await launch(create, origin, errors);
  await tap(create, 'solo');
  await tap(create, 'mode:' + mode);
  await tap(create, 'rivals:1');
  await create.locator('[name=seed]').fill('7');
  await tap(create, 'start');
  await create.locator('canvas[data-surface=map]').waitFor();
  if (await action(create, 'close').count()) await tap(create, 'close');
  await tap(create, 'menu');
  await tap(create, 'exit');
  await action(create, 'slots').waitFor();
  const { pilot, courier, target } = await create.evaluate(async ([path, fleeing]) =>
    (await import(path) as typeof import('../tests/belt-foundry-ui-battle')).saveOutbound(fleeing),
    ['/tests/belt-foundry-ui-battle.ts', pirate] as const);
  await create.close();
  const p = await context.newPage();
  await launch(p, origin, errors);
  await observe(p);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
  await p.waitForFunction(id => !!window.watchBelt.view?.ships[id], target);
  const cdp = engine === chromium ? await context.newCDPSession(p) : undefined;
  const edge = width > 800 ? 54 : 0;
  await viewport(p, cdp, width, height, edge);
  const picture = (id: number) => p.evaluate(id => window.watchBelt.picturedShip(id), id);
  const snap = (name: string) => shot(p, engine.name() + '-' + mode + '-' + name);
  const hand = await fingers(p);
  const buttons = await action(p, 'in').count();
  async function zoom(up: boolean, id: number) {
    if (buttons) return tap(p, up ? 'in' : 'out');
    const { x, y } = (await picture(id))!;
    const pair = (r: number) => [{ x: x - r, y }, { x: x + r, y }];
    await hand.down(...pair(up ? 28 : 52));
    await hand.slide(pair(up ? 52 : 28), 5);
    await hand.up();
  }
  async function lock(id: number) {
    const before = await picture(id);
    assert(before, 'ship in view');
    await p.touchscreen.tap(before.x, before.y);
    await wait(180);
    assert.equal(await p.evaluate(() => window.watchBelt.focus?.id), id);
    await snap(id === target ? 'selected' : 'friendly');
    for (let i = 0; i < 5 && !(await picture(id))?.follow; i++) await zoom(true, id);
    await wait(650);
    const first = await picture(id);
    if (!first || !first.follow || first.off >= 1) await snap('miss');
    assert(first && first.follow && first.off < 1, 'camera on the selected ship ' + JSON.stringify(first && [first.off, first.px, first.follow]));
    return first;
  }

  if (process.argv.includes('--auto')) {
    // Center the live rival at map scale without selecting it. The player
    // has issued no attack and the pilot's ship is still the active one.
    const focus = () => p.evaluate(() => window.watchBelt.focus?.id);
    const aim = async () => {
      await p.evaluate(id => window.watchBelt.lookAt(id, 10), target);
      assert(!(await picture(target))?.follow);
      assert.notEqual(await focus(), target);
      for (let i = 0; i < 4 && !(await picture(target))?.follow; i++) await zoom(true, target);
      await wait(550);
      const start = (await picture(target))!;
      await wait(550);
      const next = (await picture(target))!;
      const travel = Math.hypot(next.pose.x - start.pose.x, next.pose.y - start.pose.y) / CELL;
      console.log(engine.name(), mode, 'no tap', { travel, off: next.off, following: next.follow });
      await snap('automatic');
      assert(travel > 0.05 && next.follow && next.off < 40 && Math.abs(next.off - start.off) < 3);
      assert.equal(next.pilot, pilot);
      assert.notEqual(await focus(), target);
      assert.equal(await p.locator('.sheet:visible').count(), 0);
      return next;
    };
    const ship = await aim();
    if (pirate) {
      await p.waitForFunction(id => !window.watchBelt.view.ships[id] && !!window.watchBelt.view.contacts[id], target, { timeout: 42000 });
      assert(!await p.evaluate(() => window.watchBelt.following.on));
      const here = await p.evaluate(() => window.watchBelt.camera);
      await wait(450);
      assert.deepEqual(await p.evaluate(() => window.watchBelt.camera), here);
      await snap('fog');
    } else {
      await hand.drag(ship, { x: ship.x + 47, y: ship.y + 8 });
      assert(!(await picture(target))?.follow);
      const here = await p.evaluate(() => window.watchBelt.camera);
      await wait(350);
      assert.deepEqual(await p.evaluate(() => window.watchBelt.camera), here);
      await aim();
      for (let i = 0; i < 4 && (await picture(target))?.follow; i++) await zoom(false, target);
      assert(!(await picture(target))?.follow);
      await tap(p, 'takeAim');
      await wait(500);
      assert((await picture(target))?.follow);
      assert.equal((await picture(target))?.pilot, pilot);
      await snap('attack');
      await tap(p, 'cancel');
    }
    assert.deepEqual(await p.evaluate(() => window.watchBelt.ship!.route), []);
    assert.deepEqual(errors, []);
    await context.close();
    return;
  }
  await tap(p, 'center');
  for (let i = 0; i < 3; i++) await zoom(false, pilot);
  await snap('wide');
  const first = await lock(target);
  assert.equal(first.pilot, pilot);
  const designation = await p.locator('.sheet').innerText();
  if (pirate) assert.match(designation, /Pirates/);
  await snap('locked');
  await wait(850);
  const moving = (await picture(target))!;
  const travel = Math.hypot(moving.pose.x - first.pose.x, moving.pose.y - first.pose.y) / CELL;
  assert(travel > 0.1 && moving.follow && moving.off < 1, 'moving ship stays centered');
  const room = moving.rooms.find(r => r.type === 'command')!;
  await hand.down(room);
  await wait(190);
  await hand.up();
  await wait(200);
  const focus = () => p.evaluate(() => window.watchBelt.focus);
  assert.equal((await focus())?.module, room.id);
  assert.equal((await picture(target))?.pilot, pilot);
  assert.equal(await p.locator('.sheet button.active').getAttribute('data-do'), 'aim:' + room.id);
  await snap('module');
  await viewport(p, cdp, height, width, edge);
  await p.locator('.bf .turn:visible').waitFor();
  await snap('portrait');
  await viewport(p, cdp, width, height, edge);
  await wait(600);
  assert.equal((await focus())?.module, room.id);
  assert((await picture(target))?.follow);
  await snap('rotated-back');
  console.log(mode, engine.name(), 'held moving ship', target, 'distance', travel.toFixed(2), 'cells, error', moving.off.toFixed(3), 'px, command room', room.id);
  if (pirate) {
    await p.waitForFunction(id => !window.watchBelt.view.ships[id] && !!window.watchBelt.view.contacts[id], target, { timeout: 42000 });
    await p.locator('.sheet').waitFor({ state: 'hidden' });
    assert.equal(await focus(), undefined);
    const center = () => p.evaluate(() => window.watchBelt.camera);
    const here = await center();
    await snap('fog');
    await wait(650);
    assert.deepEqual(await center(), here);
    assert(!await p.evaluate(() => window.watchBelt.following.on));
    console.log('PASS contact lost, remembered only, camera stopped');
  } else {
    const now = (await picture(target))!;
    await hand.drag(now, { x: now.x + 42, y: now.y + 5 });
    assert(!await p.evaluate(() => window.watchBelt.following.on));
    const here = await p.evaluate(() => window.watchBelt.camera);
    await wait(380);
    assert.deepEqual(await p.evaluate(() => window.watchBelt.camera), here);
    await snap('panned');
    await tap(p, 'center');
    for (let i = 0; i < 3; i++) await zoom(false, pilot);
    assert.equal((await lock(courier)).pilot, courier);
    await snap('courier');
    await zoom(false, courier);
    if ((await picture(courier))?.follow) await zoom(false, courier);
    assert(!(await picture(courier))?.follow);
    await tap(p, 'center');
    assert((await picture(courier))?.follow);
    console.log('PASS manual pan, Center, friendly switch, zoom out and Center');
  }
  assert.deepEqual(await p.evaluate(() => window.watchBelt.ship!.route), []);
  assert.deepEqual(errors, []);
  await context.close();
}
try {
  if (!process.argv.includes('--quick')) await run(true, 874, 402);
  await run(false, 568, 320);
} finally {
  await browser.close();
  await server.close();
}
