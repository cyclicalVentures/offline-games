/** The last step of practice: fly out of the safe zone, choose a room of the practice target and watch the first beam.
 * It is offered after the first batch, can be left out, and goes on where it was after leaving the game in the middle.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit, --small on a small phone. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, observe, tap } from './belt-foundry-input';
import { launch, mode, site, shot } from './belt-foundry-play';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = process.argv.includes('--small') ? [667, 375] : [956, 440];
const browser = await engine.launch();
const errors: string[] = [];
const step = (p: Page) => p.locator('.coach').getAttribute('data-step');
const text = (p: Page) => p.locator('.coach').innerText();
/** Nothing of the lesson lies over the bar or outside the screen. */
async function fits(p: Page) {
  const [coach, bar] = await Promise.all(['.practice', '.orders'].map((q) => p.locator('.bf ' + q).boundingBox()));
  assert(coach && bar && coach.x >= 0 && coach.x + coach.width <= width && coach.y >= 0 && coach.y + coach.height <= bar.y, JSON.stringify([coach, bar]));
}
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  let p = await context.newPage();
  const name = (n: string) => `${width}-beam-${n}-${engine.name()}`;
  const again = async () => {
    await p.close();
    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await tap(p, 'resume');
    await p.locator('.coach').waitFor();
    if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
  };
  const leave = async () => {
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
  };
  await launch(p, url, errors);
  await observe(p);
  await tap(p, 'practice');
  await p.locator('.coach').waitFor();
  // The steps before it have their own check. This starts right after the first batch.
  const key = await p.evaluate(() => 'belt-foundry.practice.' + window.watchBelt.view.match);
  await leave();
  await p.evaluate((key) => localStorage.setItem(key, JSON.stringify({ phase: 'done', index: 7, mined: true, collected: true, startOre: 0 })), key);
  await again();
  assert.equal(await step(p), 'done');
  assert(await action(p, 'skip').count(), 'practice can end here');
  await fits(p);
  await shot(p, name('offer'));
  await tap(p, 'nextLesson');
  assert.equal(await step(p), 'target');
  assert.match(await text(p), /safe zone/);
  await fits(p);
  await tap(p, 'lessonFly');
  await p.waitForFunction(() => window.watchBelt.ship!.route.length === 1);
  // Leaving in the middle of the way changes nothing.
  await leave();
  await again();
  assert.equal(await step(p), 'target');
  await p.waitForFunction(() => /Tap Attack/.test(document.querySelector('.coach')!.textContent!), undefined, { timeout: 60000 });
  await shot(p, name('there'));
  await tap(p, 'takeAim');
  await p.waitForTimeout(400);
  const room = await p.evaluate(() => window.watchBelt.rival!.rooms.find((r) => r.type === 'reactor')!);
  await shot(p, name('choose'));
  await p.touchscreen.tap(room.x, room.y);
  await p.waitForFunction((id) => window.watchBelt.ship!.route.some((w) => w.module === id), room.id);
  await p.waitForFunction(() => /It burns/.test(document.querySelector('.coach')!.textContent!), undefined, { timeout: 60000 });
  await fits(p);
  await shot(p, name('burns'));
  await p.waitForFunction(() => document.querySelector('.coach')!.getAttribute('data-step') === 'finish', undefined, { timeout: 60000 });
  await fits(p);
  await shot(p, name('done'));
  // The target is nobody's rival.
  await tap(p, 'race');
  assert.equal(await p.locator('.sheet h3').count(), 1);
  await tap(p, 'close');
  await tap(p, 'skip');
  await action(p, 'practice').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS practice beam', engine.name(), width);
} finally {
  await browser.close();
  await server.close();
}
