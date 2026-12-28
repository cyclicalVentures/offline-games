/** Run with node --import tsx scripts/e2e-belt-foundry-bot-bay.ts. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { initial } from '../src/games/belt-foundry/ui/editor';
import { site, shot } from './belt-foundry-play';
import { home, joinLobby, key, openBelt, phones, seen, tap } from './belt-foundry-party';
import { grid, observe, pieces, reveal } from './belt-foundry-input';

const server = await site('dev');
const errors: string[] = [];
const seats = await phones(2, errors, ['chromium', 'webkit'], { width: 568, height: 320 });
const [h, g] = seats.map(s => s.page);
const both = (work: (p: Page, i: number) => Promise<void>) => Promise.all([h, g].map(work));
const snap = (p: Page, scene: string) => shot(p, (p === h ? 'chromium-568-' : 'webkit-956-') + scene);
const legacyKey = 'belt-foundry.design.1.legacy';
const legacy = JSON.stringify({ name: 'Early tug', pieces: initial('ship').filter(m => m.type !== 'quarters'), updated: 1 });
const missing = /bot bay.*Quarters/i;

async function check(p: Page) {
  assert(!(await pieces(p)).some(m => m.type === 'quarters'));
  assert(await key(p, 'apply').isDisabled());
  await p.locator('.drawing output').filter({ hasText: missing }).waitFor();
}
async function removeBay(p: Page) {
  const bay = (await pieces(p)).find(m => m.type === 'quarters')!;
  const at = await grid(p, bay.x + 1, bay.y + 1);
  await p.touchscreen.tap(at.x, at.y);
  await tap(p, 'erase');
  await check(p);
}
async function workshop(p: Page, i: number) {
  await home(p, server.resolvedUrls!.local[0], seats[i].name);
  // Only the old-format blueprint is preloaded. Edits go through the real controls.
  await p.evaluate(([k, v]) => localStorage.setItem(k, v), [legacyKey, legacy]);
  await openBelt(p);
  await observe(p);
  await tap(p, 'workshop');
  assert(await key(p, 'copyDesign:legacy').isDisabled());
  await tap(p, 'newDesign');
  await removeBay(p);
  await snap(p, 'workshop-no-bay');
  await tap(p, 'designs');
  assert(await key(p, 'saveDesign').isDisabled());
  assert.match(await p.locator('.sheet [role=alert]').innerText(), missing);
  await tap(p, 'close');
  await tap(p, 'leaveGrid');
  const draft = p.locator('[data-do^="openDesign:"]').filter({ hasText: 'Not saved yet' });
  assert.equal(await draft.count(), 1);
  await p.reload();
  await p.locator('.bf .home').waitFor();
  await observe(p);
  await tap(p, 'workshop');
  await draft.tap();
  await check(p);
  await reveal(p, 'category:Bots');
  await tap(p, 'part:quarters');
  await tap(p, 'place');
  assert(await key(p, 'apply').isEnabled());
  await tap(p, 'apply');
  await tap(p, 'saveDesign');
  await p.locator('.sheet').waitFor({ state: 'hidden' });
  await removeBay(p);
  await tap(p, 'designs');
  assert(await key(p, 'saveDesign').isDisabled());
  assert(await key(p, 'saveNew').isDisabled());
  await p.locator('.toast').waitFor({state: 'hidden'});
  await snap(p, 'blocked-replace');
  await tap(p, 'close');
  await tap(p, 'leaveGrid');
  await tap(p, 'openDesign:legacy');
  await check(p);
  await tap(p, 'leaveGrid');
  assert.equal(await p.evaluate(k => localStorage.getItem(k), legacyKey), legacy);
  await tap(p, 'home');
  console.log(seats[i].name, 'workshop draft survived reload, repaired, blocked overwrite and copy, old design intact');
}

async function match(p: Page, tag: string) {
  await p.locator('canvas[data-surface=map]').waitFor();
  if (await key(p, 'close').isVisible()) await tap(p, 'close');
  const before = await p.evaluate(() => Object.keys(window.watchBelt.ship!.modules));
  await tap(p, 'build');
  await removeBay(p);
  await snap(p, tag + '-edit');
  await tap(p, 'designs');
  assert(await key(p, 'saveNew').isDisabled());
  await tap(p, 'close');
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  await check(p);
  await tap(p, 'leaveGrid');
  assert.deepEqual(await p.evaluate(() => Object.keys(window.watchBelt.ship!.modules)), before);
  await tap(p, 'newShip');
  await tap(p, 'designs');
  await tap(p, 'openDesign:legacy');
  await check(p);
  assert.equal(await p.locator('.toast').textContent(), '');
  await snap(p, tag + '-placement');
  await tap(p, 'designs');
  assert(await key(p, 'saveNew').isDisabled());
  assert(await key(p, 'saveDesign').isDisabled());
  await tap(p, 'close');
  await tap(p, 'undo');
  assert(await key(p, 'apply').isEnabled());
  await tap(p, 'leaveGrid');
  assert.equal(await p.evaluate(k => localStorage.getItem(k), legacyKey), legacy);
  console.log(tag, 'Apply, reopen, save, replace and Position guarded. Live hull unchanged.');
}
try {
  await g.setViewportSize({ width: 956, height: 440 });
  await both(workshop);
  await tap(h, 'solo');
  await tap(h, 'mode:warp');
  await tap(h, 'rivals:0');
  await tap(h, 'start');
  await match(h, 'warp-solo');
  await tap(h, 'menu');
  await tap(h, 'exit');
  await key(h, 'slots').waitFor();
  await both(async p => {
    await p.locator('.lib-back').tap();
    await p.locator('.lib-lobby').waitFor();
  });
  await joinLobby(h, [g]);
  await openBelt(h, 'host');
  await openBelt(g, 'guest');
  await tap(h, 'mode:colony');
  await tap(h, 'rivals:0');
  for (const p of [h, g]) await tap(p, 'ready');
  await tap(h, 'start');
  await both((p, i) => match(p, i ? 'colony-guest' : 'colony-host'));
  assert.deepEqual(errors, []);
  console.log('PASS bot bay requirement through the launcher, solo and paired host/guest');
} catch (error) {
  console.error(error, errors);
  await both(async p => { console.log(await seen(p)); await snap(p, 'bay-failure'); });
  process.exitCode = 1;
} finally {
  await Promise.all(seats.map(s => s.browser.close()));
  await server.close();
}
