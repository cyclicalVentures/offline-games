/** Fresh solo matches. Each key is a real finger tap, with no assistance scrolling to a control. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

const errors: string[] = [];
const server = await site('dev');
const baseline = process.argv.includes('--baseline');

async function play(p: Page, mode: 'warp' | 'colony', w: number, h: number, inset: number) {
  const tag = mode + '-' + w;
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await p.evaluate(path => import(path), '/tests/belt-foundry-ui-table.ts');
  const cdp = p.context().browser()?.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
  const area = await viewport(p, cdp, w, h, inset);
  const snap = (screen: string) => shot(p, tag + '-' + screen);
  const key = async (name: string) => {
    const target = action(p, name);
    await target.waitFor();
    assert(await target.evaluate(b => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), tag + ' hidden ' + name);
    await tap(p, name);
  };
  const check = async (screen: string) => {
    await snap(screen);
    const result = await p.evaluate(({ area, baseline }) => {
      const boxes: Record<string, number[]> = {};
      const failures: string[] = [];
      for (const b of document.querySelectorAll<HTMLElement>('.flight-ui button')) {
        const r = b.getBoundingClientRect();
        const name = b.dataset.ship || b.dataset.do!;
        if (!r.width || !r.height || getComputedStyle(b).visibility === 'hidden' || b.closest('.stock')) continue;
        boxes[name] = [r.x, r.y, r.width, r.height].map(Math.round);
        if (!b.getAttribute('aria-label') && !b.innerText.trim()) failures.push(name + ' unnamed');
        if (r.width < 43.9 || r.height < 43.9 || r.left < area.left || r.right > innerWidth - area.right + 0.1 ||
          r.top < area.top || r.bottom > innerHeight - area.bottom + 0.1) failures.push(name + ' bounds');
        if (!b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) failures.push(name + ' covered');
        if (!baseline && ['move','transfer','build','takeAim','stop'].includes(name) && b.closest('.orders') &&
          (r.height < 52 || r.height > 60)) failures.push(name + ' height');
      }
      return {boxes, failures};
    }, {area, baseline});
    console.log(tag, screen, JSON.stringify(result));
    if (!baseline) {
      errors.push(...result.failures.map(f => tag + ' ' + screen + ' ' + f));
      assert.match(await action(p, 'resources').innerText(), /1,000/);
      assert.match(await action(p, 'race').innerText(), /\d+:\d\d/);
      assert(result.boxes.alerts);
    }
    return result.boxes;
  };
  try {
    await tap(p, 'solo');
    if (mode === 'colony') await tap(p, 'mode:colony');
    await tap(p, 'rivals:0');
    await p.locator('[name=seed]').fill('7');
    await tap(p, 'start');
    await p.locator('canvas[data-surface=map]').waitFor();
    await p.waitForFunction(() => !!window.watchBelt.ship);
    if (mode === 'colony' && await action(p, 'close').isVisible()) await key('close');
    const map = await check('map');
    const right = (box: number[]) => box[0] + box[2];
    if (!baseline) {
      assert(Math.abs(map.move[0] - Math.max(inset, 6)) <= 1);
      assert(Math.abs(w - right(map.build) - Math.max(inset, 6)) <= 1);
      assert(map.takeAim[0] > w / 2 - 30);
      assert(await p.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.matches('[data-surface=map]')));
    }
    await key('route');
    await check('flight-orders');
    if (!baseline) assert.equal(await p.locator('[data-do=stop]:visible').count(), 1);
    await key('queueMove');
    await snap('queue');
    await key('cancel');
    const [pilot, other] = await p.locator('.ship-tabs button').evaluateAll(bs => bs.map(b => b.getAttribute('data-ship')!));
    await key('switchShip:' + other);
    const courier = await check('courier');
    if (!baseline) for (const k of [pilot,other,'move','stop','transfer','build','alerts']) assert.deepEqual(courier[k], map[k], k);
    await key('switchShip:' + pilot);
    await key('takeAim');
    await snap('aim');
    await key('cancel');
    await key('transfer');
    await snap('transfer');
    await key(mode === 'colony' ? 'leaveMarket' : 'close');
    await key('build');
    await snap('build');
    await key('leaveGrid');
    await key('alerts');
    await check('alerts');
    await key('close');
    await key('move');
    await snap('move');
    await p.touchscreen.tap(Math.round(w * .62), Math.round(h * .53));
    await p.waitForFunction(() => window.beltTable.applied.some(c => c.type === 'move' && c.ok));
    await key('stop');
    await p.waitForFunction(() => window.beltTable.applied.some(c => c.type === 'stop' && c.ok));
    const orders = await p.evaluate(() => window.beltTable.applied.map(c => c.type));
    assert.deepEqual(orders, ['move','stop']);
    console.log(tag,'PASS move 2, stop 1, orders 1, switch 1, arm 1, transfer 1, build 1, alerts 1');
  } catch (e) {
    await snap('error');
    errors.push(tag + ' ' + String(e).slice(0,240));
  }
}
try {
  for (const [engine,sizes] of [[webkit,[[568,320,0],[844,390,47]]],[chromium,[[740,360,24]]]] as const) {
    if (process.argv.includes('--narrow') && engine === chromium) continue;
    const b = await engine.launch();
    try {
      for(const [w,h,e] of sizes) for (const mode of ['warp','colony'] as const) {
        if (process.argv.includes('--narrow') && w !== 568) continue;
        const p = await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true,serviceWorkers:'block'});
        try { await play(p,mode,w,h,e); } finally { await p.close(); }
      }
    } finally { await b.close(); }
  }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
