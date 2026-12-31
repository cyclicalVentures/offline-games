/** Count real touch starts, and wait for each bot delivery from a fresh solo match.
 * Run this same probe with --baseline from the unmodified .25 checkout. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { action, enterAmount, observe, tap } from './belt-foundry-input';
import { launch, site, shot } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

const baseline = process.argv.includes('--baseline');
const warp = process.argv.includes('--warp');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const name = [baseline ? 'before' : 'after', engine.name(), warp ? 'warp' : 'colony'].join('-');
const server = await site();
const browser = await engine.launch();
const w = warp ? 874 : 568, h = warp ? 402 : 320;
const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: w, height: h } });
const cdp = engine === chromium ? await page.context().newCDPSession(page) : undefined;
const key = (k: string) => tap(page, k);
const snap = (stage: string) => shot(page, name + '-' + stage);
const errors: string[] = [];
const qty = warp ? 'amount' : 'transferQty';
const repeat = page.locator('[data-do^="repeatHaul:"]:visible').first();
const count = async (label: string, expected: number) => {
  const result = await page.evaluate(() => ({
    tick: window.watchBelt.view.tick, taps: (window as Window & { touches?: string[] }).touches?.splice(0),
    active: Object.keys(window.watchBelt.view.me.transfers),
    steel: Object.values(window.watchBelt.view.ships).flatMap(s => s.own ? [s.cargo.stock.steel] : []),
    receipts: window.watchBelt.view.me.completedTransfers,
  }));
  console.log(name, label, JSON.stringify(result));
  assert.equal(result.taps?.length, expected);
  assert.equal(result.active.length, 0);
  return result;
};
const delivered = async (to: number) => page.waitForFunction(n => {
  const v = window.watchBelt.view;
  return !Object.keys(v.me.transfers).length &&
    Object.values(v.ships).some(s => s.own && s.name === 'Courier' && s.cargo.stock.steel === n);
}, to, { timeout: 55000 });
async function visible(k: string) {
  const el = action(page, k);
  await el.waitFor();
  assert(await el.evaluate(b => {
    const r = b.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth &&
      r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2));
  }), k + ' is visible with a full touch target');
}
try {
  await launch(page, server.resolvedUrls!.local[0], errors);
  await observe(page);
  await key('solo');
  if (!warp) await key('mode:colony');
  await key('rivals:0');
  await page.locator('[name=seed]').fill('7');
  await key('start');
  await page.locator('canvas[data-surface=map]').waitFor();
  await viewport(page, cdp, w, h, w === 874 ? 62 : 0);
  if (await action(page, 'close').isVisible()) await key('close');
  const other = await page.evaluate(() => {
    const touches: string[] = [];
    Object.assign(window, { touches });
    document.addEventListener('touchstart', e => touches.push((e.target as Element).closest('[data-do]')?.getAttribute('data-do') ?? '?'), {capture:true,passive:true});
    return Object.keys(window.watchBelt.view.ships).find(id => window.watchBelt.view.ships[+id].name === 'Courier');
  });
  await key('transfer');
  await key((baseline ? 'nearby:' : warp ? 'option:peer:' : 'option:transferWith:ship:') + other);
  const amount = page.locator('[name=' + qty + ']:visible').first();
  assert.equal(await amount.inputValue(), '68');
  await enterAmount(page, qty, '5');
  await key('sendTransfer');
  await delivered(17);
  assert.deepEqual((await count('original', 6)).steel, [63, 17]);
  if (!baseline) {
    await repeat.waitFor();
    assert(!await action(page, 'sendTransfer').isVisible());
    await snap('complete');
  }
  await key(warp ? 'close' : 'leaveMarket');
  await count('leave', 1);
  await key('transfer');
  await snap('reopen');
  if (baseline) {
    await key('nearby:' + other);
    assert.equal(await amount.inputValue(), '63');
    await enterAmount(page, qty, '5');
  } else {
    const review = (await repeat.getAttribute('data-do'))!;
    await visible(review);
    await key(review);
  }
  assert.equal(await amount.inputValue(), '5');
  await visible('sendTransfer');
  await snap('review');
  assert.equal(await page.evaluate(() => Object.keys(window.watchBelt.view.me.transfers).length), 0);
  await key('sendTransfer');
  await page.locator('.haul-progress').waitFor();
  assert(!await action(page, 'sendTransfer').isVisible());
  assert(!await repeat.isVisible());
  await snap('active');
  await delivered(22);
  const result = await count('reopen and deliver again', baseline ? 6 : 3);
  assert.deepEqual(result.steel, [58, 22]);
  if (!baseline) {
    assert.equal(result.receipts?.length, 2);
    assert.equal(result.receipts?.at(-1)?.goods.steel, 5);
    await key((await repeat.getAttribute('data-do'))!);
  }
  assert.equal(await amount.inputValue(), '5');
  await key('sendTransfer');
  await delivered(27);
  assert.deepEqual((await count('deliver again while open', baseline ? 1 : 2)).steel, [53, 27]);
  assert.deepEqual(errors, []);
} catch (e) {
  console.log(name, errors, (await page.locator('.bf').innerText()).slice(-680));
  await snap('failed');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
