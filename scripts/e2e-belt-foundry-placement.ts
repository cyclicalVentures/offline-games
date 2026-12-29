/** Actual launcher, touch actions and authoritative market receipts. No injected goods. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { boundsOf } from '../src/games/belt-foundry/shared';
import { action, grid, observe, pieces, tap } from './belt-foundry-input';
import { launch, site, shot } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const mode = process.argv.includes('--warp') ? 'warp' : 'colony';
const browser = await engine.launch();
const p = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 874, height: 402 } });
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
const key = (name: string) => tap(p, name);
const snap = (name: string) => shot(p, engine.name() + '-' + mode + '-' + name);
const errors: string[] = [];
const sheet = p.locator('.sheet');
const wallet = () => p.evaluate(() => window.watchBelt.view.me.cash);
const orderCount = () => p.evaluate(() => Object.keys(window.watchBelt.view.me.orders).length);
async function resize(w: number, h: number) {
  await viewport(p, cdp, w, h, Math.max(w, h) === 874 ? 62 : 0);
  await p.waitForTimeout(200);
}
async function visible(page: Page, name: string) {
  const button = action(page, name);
  await button.waitFor();
  assert(await button.evaluate(el => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
      r.bottom <= innerHeight && el.contains(document.elementFromPoint(x, y));
  }), 'visible tap target ' + name);
}
async function fits() {
  const { x, y, w, h } = boundsOf(await pieces(p));
  const lo = await grid(p, x - .5, y - .5);
  const hi = await grid(p, x + w - .5, y + h - .5);
  const box = await p.locator('canvas[data-surface=builder]').boundingBox();
  assert(box && lo.x >= box.x && lo.y >= box.y && hi.x <= box.x + box.width && hi.y <= box.y + box.height,
    JSON.stringify({ lo, hi, box }));
  console.log('Hull fits', { lo, hi, box });
}
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await key('solo');
  if (mode === 'colony') await key('mode:colony');
  await key('rivals:0');
  await p.locator('[name=seed]').fill('7');
  await key('start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await resize(874, 402);
  await key('newShip');
  const start = await pieces(p);
  const cash = await wallet(), orders = await orderCount();
  await key('designs');
  await key('example:miner');
  await p.waitForTimeout(300);
  await fits();
  await key('undo');
  assert.deepEqual(await pieces(p), start);
  await key('redo');
  await resize(568, 320);
  await fits();
  await snap('miner');
  await visible(p, 'apply');
  await key('apply');
  await sheet.locator('[data-part=core]').waitFor();
  const need = async () => sheet.locator('.materials tbody tr').evaluateAll(rows =>
    Object.fromEntries(rows.map(r => [r.firstElementChild!.textContent!, Number(r.lastElementChild!.textContent)])));
  const initial = await need();
  assert.equal(initial.Motor, 4);
  await visible(p, 'buyMissing');
  await snap('core');
  await key('partsScope:whole');
  const whole = await need();
  assert.equal(whole.Motor, 5);
  assert(whole.Steel > initial.Steel);
  await key('buyMissing');
  await sheet.locator('h2').filter({ hasText: 'Whole ship' }).waitFor();
  await visible(p, 'confirmParts');
  await snap('whole-quote');
  await key('close');
  await key('partsScope:core');
  await key('buyMissing');
  await key('pickupParts:1');
  await sheet.locator('h2').filter({ hasText: 'Placement core' }).waitFor();
  await snap('core-quote');
  for (const [w, h] of [[360, 800], [402, 874]]) {
    await resize(w, h);
    assert(await p.locator('.bf .turn').isVisible());
    await resize(h, w);
    await sheet.locator('h2').filter({ hasText: 'Placement core' }).waitFor();
  }
  await visible(p, 'confirmParts');
  assert.equal(await wallet(), cash);
  assert.equal(await orderCount(), orders);
  const offer = await sheet.locator('[data-good]').evaluateAll(rows =>
    Object.fromEntries(rows.map(r => [r.getAttribute('data-good')!, Number(r.querySelector('span:last-child')!.textContent!.split('/')[0])])));
  assert.equal(offer.motor, 4);
  assert((offer.steel ?? 0) <= initial.Steel);
  await snap('landscape');
  const cap = Number((await action(p, 'confirmParts').innerText()).match(/[\d,.]+/)![0].replaceAll(',', ''));
  await key('confirmParts');
  await sheet.locator('.parts-result').waitFor();
  await p.waitForFunction(n => window.watchBelt.view.me.cash < n, cash);
  const spent = (cash - await wallet()) / 100;
  assert(spent > 0 && spent <= cap);
  assert.match(await sheet.locator('.parts-result').innerText(), /Filled 26\/26/);
  assert(!await action(p, 'buyMissing').isVisible(), 'no second purchase of freight awaiting arrival');
  assert.deepEqual(errors, []);
  await snap('receipt');
  console.log('PASS', { mode, engine: engine.name(), cash, initial, whole, offer, cap, spent,
    receipt: await sheet.locator('.parts-result').innerText() });
} catch (e) {
  console.log((await p.locator('.bf').innerText()).slice(-850));
  await snap('failure');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
