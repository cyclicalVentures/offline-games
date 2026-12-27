/** Two actual game clients. Only the opening situation, end time and fast-forward are seeded. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { duel } from '../tests/belt-foundry/alert-duel';
import { purchases } from './belt-foundry-purchases';
import { action, observe, tap } from './belt-foundry-input';
import { NAMES, phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';
import { beginWith, engines } from './belt-foundry-trip';
import { viewport } from './belt-foundry-viewport';

const pair = engines();
const errors: string[] = [];
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const table = await phones(2, errors, pair);
const [host, guest] = table.map(t => t.page);
const both = <T>(fn: (p: Page, i: number) => Promise<T>) => Promise.all([host, guest].map(fn));
const snap = (p: Page, name: string) => shot(p, pair[p === host ? 0 : 1] + '-' + name);
const real = async () => {
  const v = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual([...problems(v), ...tallyProblems(v)], []);
  return v;
};
async function setup(state: State) {
  await beginWith(host, guest, origin, state);
  await both(async (p, i) => {
    p.setDefaultTimeout(9000);
    await observe(p);
    const cdp = pair[i] === 'chromium' ? await p.context().newCDPSession(p) : undefined;
    if (cdp) await viewport(p, cdp, 568, 320, 0);
    else await viewport(p, undefined, 844, 390, 47);
    const tick = await p.evaluate(() => window.beltTable.view.tick);
    await p.waitForFunction(t => window.beltTable.view.tick > t + 5 && !window.beltTable.state?.pause, tick, { timeout: 30000 });
    if (await action(p, 'close').isVisible()) await tap(p, 'close');
  });
}

async function viewer(p: Page, i: number) {
  const shotCount = () => p.evaluate(() => window.beltTable.applied.length + window.beltTable.sent.length);
  const before = await shotCount();
  const id = (seat: number) => 'inspectHull:' + seat + ':0';
  await tap(p, id(1 - i));
  const modal = p.locator('.final-ship[open]');
  assert((await modal.innerText()).includes(NAMES[1 - i]));
  const canvas = modal.locator('canvas');
  const pixels = () => canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL());
  const box = (await canvas.boundingBox())!;
  assert(box.height > 0.7 * p.viewportSize()!.height);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const f = await fingers(p);
  const fit = await pixels();
  await snap(p, 'hull-fit');
  await f.down({ x: x - 30, y }, { x: x + 30, y });
  await f.slide([{ x: x - 70, y }, { x: x + 70, y }]);
  await f.up();
  const close = await pixels();
  assert(close !== fit, 'pinch zoom changed the rendered rooms');
  await f.drag({ x, y }, { x: x + 68, y: y - 29 });
  assert((await pixels()) !== close, 'drag moved the hull');
  await snap(p, 'hull-zoom');
  await tap(p, 'shipFit');
  assert((await pixels()) === fit, 'Fit restores the original framing');
  if (pair[i] === 'chromium') {
    await p.mouse.move(x, y);
    await p.mouse.wheel(0, -340);
  } else {
    // Mobile WebKit's browser automation has no mouse wheel command.
    await canvas.dispatchEvent('wheel', { clientX: x, clientY: y, deltaY: -340 });
  }
  await p.waitForTimeout(300);
  assert((await pixels()) !== fit, 'wheel zoom');
  await tap(p, 'shipBack');
  await tap(p, 'page:ships');
  await tap(p, id(i));
  assert((await modal.innerText()).includes(NAMES[i]));
  const size = p.viewportSize()!;
  await p.setViewportSize({ width: size.height, height: size.width });
  await p.locator('.turn').waitFor();
  assert(!(await modal.isVisible()));
  await p.setViewportSize(size);
  await modal.waitFor();
  await p.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  assert.equal(await shotCount(), before, 'read-only viewer sent no orders');
  await tap(p, 'page:overall');
}

async function combat() {
  const { state } = duel('colony', 0);
  for (const h of state.hulls) h.name = 'Prospector';
  state.colony!.clock.ends = state.tick + 1200;
  await setup(state);
  await both(async (p, i) => {
    await p.waitForFunction(() => !!window.watchBelt.rival);
    assert.equal((await action(p, 'inspectHull:1:0').count()), 0);
    await p.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText;
      const words = new Set<string>();
      Object.assign(window, { combatWords: words });
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        if (this.canvas.dataset.surface === 'map' && args[0].includes('Prospector')) words.add(args[0]);
        return draw.apply(this, args);
      };
    });
    for (let n = 0; n < 4; n++) await p.keyboard.press('-');
    await p.waitForTimeout(300);
    await snap(p, 'far');
    await tap(p, 'center');
    await tap(p, 'takeAim');
    const name = NAMES[1 - i] + ' · Prospector';
    await p.waitForFunction(name => (Reflect.get(window, 'combatWords') as Set<string>).has(name), name);
    await snap(p, 'visible');
    await tap(p, 'cancel');
    const other = await p.evaluate(() => window.watchBelt.rival!.rooms.find(r => r.type === 'command')!);
    await p.touchscreen.tap(other.x, other.y);
    assert((await p.locator('.sheet').innerText()).includes(name));
    await snap(p, 'target');
  });
  await tap(host, 'close');
  await tap(guest, 'attack');
  await host.locator('.attack-warning').filter({ hasText: NAMES[1] }).waitFor();
  await snap(host, 'under-attack');
  await tap(guest, 'route');
  assert((await guest.locator('.sheet').innerText()).includes(NAMES[0] + ' · Prospector'));
  await snap(guest, 'attacking');
  await tap(guest, 'stance:hold');
  await tap(guest, 'close');
  await tap(host, 'menu');
  await tap(host, 'alerts');
  assert((await host.locator('.sheet').innerText()).includes('Prospector attacked by ' + NAMES[1]));
  await tap(host, 'close');
  console.log('Both players chose a visible Prospector by name. Host received the guest hit.');
  await real();
  for (let i = 0; i < 7 && !(await host.evaluate(() => window.beltTable.view.result)); i++) {
    await host.evaluate(() => window.beltTable.skip(200));
    await host.waitForTimeout(400);
  }
  await both(async p => { await action(p, 'page:ships').waitFor(); await snap(p, 'results'); });
  await both(viewer);
  await tap(guest, 'inspectHull:0:0');
  await tap(host, 'extend');
  await both(async p => {
    await p.waitForFunction(() => window.beltTable.view.colony!.clock.extended === 1);
    await action(p, 'race').waitFor();
    assert.equal(await p.locator('.final-ship').count(), 0);
    assert.equal(await p.locator('[data-do^="inspectHull:"]').count(), 0);
  });
  await real();
  console.log('Both players inspected both ships. Pan, pinch, wheel, Fit, Back and host extension passed.');
}
try {
  if (process.argv.includes('--orders')) {
    await purchases(host, guest, setup, real, snap, origin);
  } else await combat();
  assert.deepEqual(errors, []);
} catch (error) {
  await both(async p => {
    console.log(pair[p === host ? 0 : 1], await p.locator('.bf').innerText().then(t => t.slice(0, 310)));
    await snap(p, 'failed');
  }).catch(() => {});
  console.log(errors);
  throw error;
} finally {
  await Promise.all(table.map(t => t.browser.close()));
  await server.close();
}
