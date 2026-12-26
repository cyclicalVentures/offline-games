/** Rooms, doors and floors on the phone: the ship a match starts with, a larger
 * one with armor, damage and a part no bot can walk to, and both in the builder.
 * The same taps every time, so that two builds can be laid side by side.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit. */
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
/** Nothing changes any more, so that pictures of two builds show the same moment. */
async function freeze(p: Page) {
  await tap(p, 'menu');
  await tap(p, 'pause');
  await tap(p, 'close');
}
try {
  for (const [width, height] of [
    [956, 440],
    [568, 320],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const name = (n: string) => `${width}-${n}-${engine.name()}`;
    const large = width > 700;
    let p = await context.newPage();
    await launch(p, url, errors);
    await solo(p, 7, 1);
    await tap(p, 'center');
    await p.waitForTimeout(3200);
    await freeze(p);
    await settle(p);
    await shot(p, name('start'));
    await tap(p, 'build');
    await settle(p);
    await shot(p, name('start-builder'));
    await tap(p, 'leaveGrid');
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-rooms')).saveRooms(), '/tests/belt-foundry-ui-rooms.ts');
    await p.close();

    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await tap(p, 'resume');
    await p.locator('canvas[data-surface=map]').waitFor();
    await p.waitForFunction(() => !!window.watchBelt?.ship);
    await tap(p, 'center');
    await p.waitForTimeout(1500);
    await freeze(p);
    await settle(p);
    await shot(p, name('ship'));
    // The damaged reactor, picked by hand where rooms are large enough for a finger.
    if (large) {
      const hurt = await p.evaluate(() => window.watchBelt.room('reactor', true));
      await p.touchscreen.tap(hurt.x, hurt.y);
    } else {
      await tap(p, 'systems');
      await p.locator('.sheet').getByRole('button', { name: /Reactor/ }).first().tap();
    }
    await p.locator('.sheet h2').filter({ hasText: 'Reactor' }).waitFor();
    await settle(p);
    await shot(p, name('picked'));
    await tap(p, 'close');
    if (large) {
      for (const n of ['near', 'close']) {
        await tap(p, 'in');
        await settle(p);
        await shot(p, name(n));
      }
      await tap(p, 'center');
      for (const n of ['out', 'far']) {
        await tap(p, 'out');
        await settle(p);
        await shot(p, name(n));
      }
      await tap(p, 'center');
    }
    await tap(p, 'build');
    await settle(p);
    await shot(p, name('builder'));
    await tap(p, 'fold');
    await tap(p, 'fitGrid');
    await settle(p);
    await shot(p, name('builder-wide'));
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
