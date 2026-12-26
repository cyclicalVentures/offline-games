/** Wreck a new solo ship in a disposable test profile. Reopen six seconds
 * before the new ship is due. Only the game can send a replacement. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, observe, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';
assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const browser = await (process.argv.includes('--webkit') ? webkit : chromium).launch();
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});
const errors: string[] = [];
let p = await context.newPage();
const key = (k: string) => tap(p, k);
try {
  await launch(p, url, errors);
  await solo(p, 7, 1);
  await key('menu');
  await key('exit');
  await action(p, 'slots').waitFor();
  const run = await p.evaluate(async (path) => {
    const helper = (await import(path)) as typeof import('../tests/belt-foundry-ui-race');
    return helper.saveAfterLoss();
  }, '/tests/belt-foundry-ui-race.ts');
  await p.close();
  p = await context.newPage();
  await launch(p, url, errors);
  await observe(p);
  await key('slots');
  await key('slot:0');
  await action(p, 'resume').waitFor();
  await key('menu');
  assert.match(await p.locator('.sheet').innerText(), /Replacement ship due .*0:06/);
  await key('close');
  await key('resume');
  await key('relief');
  assert.equal(await p.locator('.sheet').count(), 0);
  await shot(p, 'relief-home');
  await action(p, 'move').waitFor({ timeout: 15000 });
  await p.locator('.toast').filter({ hasText: 'Replacement ship arrived' }).waitFor();
  await shot(p, 'relief-ship');
  const after = await p.evaluate(() => {
    const { view, ship, cellSize } = window.watchBelt;
    return {
      tick: view.tick,
      due: view.me.relief,
      id: Number(Object.keys(view.ships).find((k) => view.ships[+k] === ship)),
      bots: ship?.crew.bots,
      cellSize,
    };
  });
  assert(after.tick >= run.due && after.id !== run.lost && Number.isInteger(after.id));
  assert.equal(after.due, null);
  assert.equal(after.bots, 10);
  assert(after.cellSize > 18);
  assert(await action(p, 'move').isEnabled());
  await key('move');
  await key('cancel');
  await key('alerts');
  assert.match(await p.locator('.sheet').innerText(), /Replacement ship arrived/);
  assert.deepEqual(errors, []);
  console.log('PASS', browser.browserType().name(), run, after);
} catch (e) {
  console.error(errors, (await p.locator('body').innerText()).slice(-650));
  await shot(p, 'relief-failure');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
