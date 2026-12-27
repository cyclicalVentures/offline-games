/** Attack stands beside Move in the ship controls: tap it, then tap a room of a rival ship. That is the order, without
 * asking again. Moving the map, tapping beside a ship and Cancel order nothing, and it says why when there is no target.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit, --small, --large or --narrow on one phone. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, observe, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const settle = (p: Page) => p.waitForTimeout(300);
const aiming = (p: Page) => action(p, 'takeAim').count().then((n) => !n);
const orders = (p: Page) => p.evaluate(() => window.watchBelt.ship!.route.filter((w) => w.kind === 'attack').map((w) => ({ ship: w.target, module: w.module })));
const rival = (p: Page) => p.evaluate(() => window.watchBelt.rival);
const words = (p: Page) => p.locator('.orders .instruction').innerText();
/** Every control of the bar is on the screen and large enough for a finger. */
async function fits(p: Page, width: number, height: number, what: string) {
  const boxes = await p.locator('.orders button').evaluateAll((all) => all.map((b) => ({ text: b.getAttribute('aria-label'), ...b.getBoundingClientRect().toJSON() })));
  // On the narrowest phones the bar can be moved sideways. Move and Attack are in its first part.
  const shown = width < 620 && boxes.length > 5 ? boxes.filter((b) => ['Move', 'Attack'].includes(b.text!)) : boxes;
  for (const b of shown) assert(b.left >= 0 && b.right <= width && b.bottom <= height && b.height >= 40 && b.width >= 34, `${what}: ${JSON.stringify(b)}`);
  boxes.forEach((b, i) => i && assert(b.left >= boxes[i - 1].right - 1, `${what}: ${boxes[i - 1].text} and ${b.text} overlap`));
  return boxes.map((b) => b.text);
}
async function drag(p: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await p.mouse.up();
}

async function attack(p: Page, name: (n: string) => string, width: number, height: number) {
  await tap(p, 'center');
  await settle(p);
  const bar = await fits(p, width, height, 'the bar');
  assert.equal(bar.indexOf('Attack'), bar.indexOf('Move') + 1, 'Attack stands right beside Move: ' + bar);
  assert.deepEqual(await orders(p), []);
  await shot(p, name('attack-bar'));

  // One tap brings a rival ship so close that its rooms can be told apart.
  await tap(p, 'takeAim');
  await settle(p);
  const inMode = await fits(p, width, height, 'the bar while choosing');
  assert.deepEqual(inMode, ['Cancel', 'Auto', 'Defend', 'Hold']);
  assert.equal(await words(p), 'Tap a room to attack');
  const foe = (await rival(p))!;
  assert(foe.px > 13, 'its rooms are large enough: ' + foe.px);
  await shot(p, name('attack-choose'));

  // Moving the map from the middle of a room orders nothing, and goes on choosing.
  const room = foe.rooms.find((r) => r.type === 'reactor' && r.x > 80 && r.x < width - 80 && r.y > 80 && r.y < height - 90)!;
  assert(room, 'a reactor in reach of a finger');
  await drag(p, room, { x: -60, y: 25 });
  await settle(p);
  assert.deepEqual(await orders(p), [], 'moving the map is no order');
  assert(await aiming(p));
  // Neither does open space, which says what to do.
  const far = (await rival(p))!.rooms;
  const [left, top] = [Math.min(...far.map((r) => r.x)), Math.min(...far.map((r) => r.y))];
  const empty = { x: left > 160 ? left - 75 : width - 25, y: top > 130 ? top - 45 : 75 };
  await p.touchscreen.tap(empty.x, empty.y);
  await settle(p);
  if (await p.evaluate(() => !window.watchBelt.ship!.route.length)) assert(await aiming(p), 'a tap beside it goes on choosing');
  assert.deepEqual(await orders(p), [], 'a tap beside it is no order');
  assert.equal(await p.locator('.sheet').count(), 0, 'and opens nothing');
  // Cancel leaves without an order.
  await tap(p, 'cancel');
  await settle(p);
  assert(!(await aiming(p)));
  assert.deepEqual(await orders(p), []);

  // The room under the finger, and no other, without a second question.
  await tap(p, 'takeAim');
  await settle(p);
  const aim = (await rival(p))!;
  const goal = aim.rooms.find((r) => r.type === 'reactor' && r.x > 80 && r.x < width - 80 && r.y > 80 && r.y < height - 90)!;
  await p.touchscreen.tap(goal.x, goal.y);
  await p.waitForFunction(() => window.watchBelt.ship!.route.some((w) => w.kind === 'attack'), undefined, { timeout: 5000 });
  assert.deepEqual(await orders(p), [{ ship: aim.id, module: goal.id }]);
  assert(!(await aiming(p)), 'and the usual controls are back');
  assert.match((await action(p, 'takeAim').getAttribute('class'))!, /active/, 'Attack shows that there is a target');
  await p.waitForFunction(() => document.querySelector('.toast')!.textContent!.startsWith('Attacking '));
  await fits(p, width, height, 'the bar during an attack');
  await shot(p, name('attack-ordered'));

  // Another target takes the place of the first.
  await tap(p, 'takeAim');
  await settle(p);
  const again = (await rival(p))!;
  const other = again.rooms.find((r) => r.id !== goal.id && ['smallStorage', 'largeStorage', 'command', 'quarters', 'reactor'].includes(r.type) && r.x > 80 && r.x < width - 80 && r.y > 80 && r.y < height - 90)!;
  await p.touchscreen.tap(other.x, other.y);
  await p.waitForFunction((id) => window.watchBelt.ship!.route.some((w) => w.module === id), other.id, { timeout: 5000 });
  assert.deepEqual(await orders(p), [{ ship: again.id, module: other.id }]);

  // Hold is in reach there too. It clears the target.
  await tap(p, 'takeAim');
  await tap(p, 'stance:hold');
  await p.waitForFunction(() => window.watchBelt.ship!.stance === 'hold' && !window.watchBelt.ship!.route.length);
  await tap(p, 'stance:attack');
  await p.waitForFunction(() => window.watchBelt.ship!.stance === 'attack');
  await tap(p, 'cancel');
  // While the match stands still nothing can be ordered.
  await tap(p, 'takeAim');
  await tap(p, 'pause');
  await tap(p, 'hide');
  await settle(p);
  const still = (await rival(p))!.rooms.find((r) => r.type === 'reactor')!;
  await p.touchscreen.tap(still.x, still.y);
  await settle(p);
  assert(await p.locator('.holding .hold').isVisible(), 'a tap brings the pause card back');
  assert.deepEqual(await orders(p), []);
}
try {
  const phones = process.argv.includes('--small') ? [[667, 375]] : process.argv.includes('--narrow') ? [[568, 320]] : process.argv.includes('--large') ? [[956, 440]] : [[956, 440], [667, 375]];
  for (const [width, height] of phones) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    let p = await context.newPage();
    const name = (n: string) => `${width}-${n}-${engine.name()}`;
    await launch(p, url, errors);
    await solo(p, 7, 1);
    await observe(p);
    if (await action(p, 'close').count()) await tap(p, 'close');
    // At home nobody is in sight, and it says so instead of doing nothing.
    await tap(p, 'takeAim');
    await settle(p);
    assert.match(await words(p), /No rival ship in sight/);
    await fits(p, width, height, 'the bar without a target');
    await p.touchscreen.tap(width / 2, height / 2);
    await settle(p);
    assert.match(await p.locator('.toast').innerText(), /No rival ship in sight/);
    assert.equal(await p.locator('.sheet').count(), 0);
    await shot(p, name('attack-nobody'));
    await tap(p, 'cancel');
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    // The next match has a rival ship ahead.
    await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-battle')).saveBattle(), '/tests/belt-foundry-ui-battle.ts');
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
    await p.waitForFunction(() => !!window.watchBelt.rival);
    await attack(p, name, width, height);
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
