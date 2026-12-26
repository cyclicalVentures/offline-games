/** Sending a ship somewhere: one finished gesture is exactly one order, everything else is none. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { viewport } from './belt-foundry-viewport';
import { launch, shot, site, solo } from './belt-foundry-play';
import { action, observe, tap } from './belt-foundry-input';
import { fingers, wait } from './belt-foundry-touch';
import type { Command } from '../src/games/belt-foundry/shared';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];
const p = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
const key = (k: string) => tap(p, k);
declare global {
  interface Window {
    beltOrders: Command[];
  }
}
/** What reached the host's session since the last time, moves only. */
const orders = () =>
  p.evaluate(() => window.beltOrders.splice(0).flatMap((c) => (c.type === 'move' ? [{ heading: c.heading, queue: c.queue }] : [])));
const goal = () => p.evaluate(() => window.watchBelt.goal);
const moving = async () => !!(await p.locator('.orders .instruction').count());
let checks = 0;
async function expects(what: string, count: number, stays = false) {
  await wait(250);
  const got = await orders();
  assert.equal(got.length, count, `${what}: ${JSON.stringify(got)}`);
  assert.equal(await moving(), stays, what + ': still choosing a place');
  if (!count) assert.equal(await goal(), undefined, what + ': the preview is gone');
  checks++;
  return got;
}
try {
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await p.evaluate(async (path) => {
    const { HostSession } = (await import(path)) as typeof import('../src/games/belt-foundry/net/host');
    const { send } = HostSession.prototype;
    window.beltOrders = [];
    HostSession.prototype.send = function (command) {
      window.beltOrders.push(command);
      return send.call(this, command);
    };
  }, '/src/games/belt-foundry/net/host.ts');
  await solo(p, 7, 1);
  await viewport(p, cdp, 844, 390, 47, 47);
  await key('center');
  await key('out');
  await key('out');
  p.setDefaultTimeout(4000);
  const f = await fingers(p);
  const [a, b] = [
    { x: 560, y: 130 },
    { x: 640, y: 170 },
  ];

  await p.touchscreen.tap(a.x, a.y);
  await f.drag({ x: 300, y: 200 }, { x: 420, y: 230 });
  await expects('looking around without Move', 0);
  if (await action(p, 'close').count()) await key('close');
  await key('center');
  await key('out');
  await key('out');

  await key('move');
  await key('cancel');
  await expects('Move and then Cancel', 0);

  await key('move');
  await p.touchscreen.tap(a.x, a.y);
  assert.equal((await expects('a tap', 1))[0].heading, null);

  await key('move');
  await f.down(a);
  await f.slide(b);
  assert.deepEqual(await orders(), [], 'nothing is sent while the finger is down');
  assert(await goal(), 'the ship to be is shown');
  await shot(p, 'move-preview-' + engine.name());
  await f.up();
  assert.equal(typeof (await expects('a drag', 1))[0].heading, 'number');

  // The phone takes the finger away.
  await key('move');
  await f.down(a);
  await f.slide(b);
  assert(await goal());
  await f.lose();
  await expects('a drag that the phone interrupts', 0, true);
  await f.drag(a, b);
  await expects('the next complete drag', 1);

  // The phone is turned while the finger is down.
  for (const back of [false, true]) {
    await key('move');
    await f.down(a);
    await f.slide(b);
    assert(await goal());
    await viewport(p, cdp, 390, 844, 47);
    await wait(200);
    assert.equal(await goal(), undefined, 'turning the phone clears the preview');
    if (back) {
      await viewport(p, cdp, 844, 390, 47, 47);
      await wait(200);
      await f.slide({ x: b.x + 30, y: b.y });
    }
    await f.up();
    await wait(250);
    assert.deepEqual(await orders(), [], 'turning the phone sends nothing');
    if (!back) await viewport(p, cdp, 844, 390, 47, 47);
    await wait(300);
    await expects('a drag cut short by turning the phone', 0, true);
    await f.drag(a, b);
    await expects('the first complete drag afterwards', 1);
  }

  await key('move');
  await f.down(a, { x: 420, y: 220 });
  await f.slide([{ x: a.x + 40, y: a.y }, { x: 380, y: 220 }]);
  await f.up();
  await expects('two fingers', 0, true);
  const edge = await action(p, 'cancel').boundingBox();
  await f.drag(a, { x: edge!.x + edge!.width / 2, y: edge!.y + edge!.height / 2 });
  await expects('a drag that ends on a button', 0, true);
  await key('cancel');
  await expects('Cancel afterwards', 0);

  // Several stops, one order each, until Done.
  await key('move');
  await key('queue');
  // Far enough from the ship and from each other that none is reached meanwhile.
  for (const [i, at] of [{ x: 220, y: 250 }, { x: 610, y: 250 }, { x: 230, y: 140 }].entries()) {
    await p.touchscreen.tap(at.x, at.y);
    assert.equal((await expects('stop ' + (i + 1), 1, true))[0].queue, true);
  }
  await p.waitForFunction(() => window.watchBelt.ship!.route.length >= 3);
  await key('cancel');
  await expects('Done', 0);

  // Changing one's mind quickly: the newest order counts, and none is swallowed.
  for (const at of [a, { x: 300, y: 130 }, b]) {
    await key('move');
    await p.touchscreen.tap(at.x, at.y);
  }
  await expects('three quick changes', 3);
  await p.waitForFunction(() => window.watchBelt.ship!.route.length === 1);
  await shot(p, 'move-done-' + engine.name());

  // While the match stands still nothing leaves, and the reason comes back into view.
  await key('pause');
  await key('hide');
  await key('move');
  await p.touchscreen.tap(a.x, a.y);
  await wait(250);
  assert.deepEqual(await orders(), [], 'paused');
  await action(p, 'resume').waitFor();

  assert.deepEqual(errors, []);
  console.log('PASS moves by touch,', engine.name(), checks, 'gestures');
} catch (e) {
  console.error(e, errors);
  await shot(p, 'move-failed-' + engine.name());
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
