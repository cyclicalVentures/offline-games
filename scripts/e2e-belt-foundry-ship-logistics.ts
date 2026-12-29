/** Public depot navigation and a real split of starter stock. No input except touch. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { action, enterAmount, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, site, shot } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const colony = process.argv.includes('--colony');
const server = await site();
const browser = await engine.launch();
const p = await browser.newPage({ viewport: { width: 874, height: 402 }, hasTouch: true, isMobile: true });
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
const errors: string[] = [];
const key = (k: string) => tap(p, k);
const name = engine.name() + '-' + (colony ? 'colony' : 'warp');
const snap = (stage: string) => shot(p, name + '-' + stage);
async function resize(w: number, h: number) {
  await viewport(p, cdp, w, h, Math.max(w, h) === 874 ? 62 : 0);
  await p.waitForTimeout(175);
}
async function accessible(k: string) {
  const control = action(p, k);
  await control.waitFor();
  assert(await control.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
      el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }), k + ' must be accessible without scrolling');
}
const cargo = () => p.evaluate(() => Object.values(window.watchBelt.view.ships)
  .flatMap(s => s.own ? [[s.name, s.cargo.stock.steel ?? 0]] : []));
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await key('solo');
  if (colony) await key('mode:colony');
  await key('rivals:0');
  await p.locator('[name=seed]').fill('7');
  await key('start');
  await p.locator('canvas[data-surface=map]').waitFor();
  if (await action(p, 'close').isVisible()) await key('close');
  await resize(874, 402);
  await key('fit');
  await accessible('depots');
  assert.match(await action(p, 'depots').innerText(), /3 depots/);
  await snap('overview');
  await key('depots');
  assert.equal(await p.locator('.sheet [data-do^="depot:"]').count(), 3);
  await snap('ports');
  await key('depot:2');
  await p.locator('.sheet h2').filter({ hasText: 'Depot 3' }).waitFor();
  await key('close');
  await key('center');
  await key('move');
  await p.touchscreen.tap(553, 165);
  await key('route');
  await p.locator('.sheet').filter({ hasText: '1. Move' }).waitFor();
  await key('pop');
  await key('close');
  await p.waitForFunction(() => window.watchBelt.ship?.route.length === 0);
  await resize(568, 320);
  const peer = await p.evaluate(() => Object.entries(window.watchBelt.view.ships).find(([,s]) => s.own && s.name === 'Courier')![0]);
  await key('transfer');
  await accessible('nearby:' + peer);
  await snap('nearby');
  const selector = colony ? 'transferWith' : 'peer';
  await key('pick:' + selector);
  const rows = p.locator('.picker [role=option]');
  assert.match(await rows.first().innerText(), /Courier/);
  assert.equal(await rows.count(), colony ? 5 : 4);
  await rows.first().tap();
  // Return to the default out-of-range depot and try the shorter path.
  await key('pick:' + selector);
  await p.locator('.picker [role=option]').filter({ hasText: 'Depot 3' }).tap();
  await key('nearby:' + peer);
  const qty = colony ? 'transferQty' : 'amount';
  assert.equal(await p.locator('[name=' + qty + ']').first().inputValue(), '68');
  await enterAmount(p, qty, '5');
  await accessible('sendTransfer');
  const before = await cargo();
  await key('sendTransfer');
  const cancel = p.locator('.haul-progress [data-do^="cancelTransfer:"]');
  await cancel.waitFor();
  await accessible((await cancel.getAttribute('data-do'))!);
  assert(!await action(p, 'sendTransfer').isVisible());
  assert(!/Transfer #/.test(await p.locator('.toast').innerText()));
  await snap('hauling');
  await p.waitForFunction(() => Object.values(window.watchBelt.view.me.transfers).some(t => t.carried.steel));
  await p.waitForFunction(() => Object.values(window.watchBelt.view.ships).some(s => s.own && s.name === 'Courier' && s.cargo.stock.steel === 17), null, { timeout: 40000 });
  assert.deepEqual(await cargo(), [['Prospector', 63], ['Courier', 17]]);
  const repeat = p.locator('[data-do^="repeatHaul:"]:visible').first();
  await repeat.waitFor();
  await repeat.tap();
  await key('sendTransfer');
  await cancel.waitFor();
  await cancel.tap();
  await p.waitForFunction(() => !Object.keys(window.watchBelt.view.me.transfers).length);
  for (const [w,h] of [[402,874], [360,800]]) {
    await resize(w,h);
    assert(await p.locator('.bf .turn').isVisible());
    await resize(h,w);
    await accessible('sendTransfer');
  }
  await key(colony ? 'leaveMarket' : 'close');
  await resize(568, 320);
  await key('build');
  const draft = await pieces(p);
  await reveal(p, 'category:Industry');
  await key('part:fab1');
  await key('place');
  assert.equal((await pieces(p)).length, draft.length + 1);
  await p.locator('.workshop .folded').waitFor({ timeout: 3000 });
  await accessible('undo');
  await snap('folded');
  await key('undo');
  assert.deepEqual(await pieces(p), draft);
  console.log('PASS', name, before, await cargo(), 'one delivered, second cancelled');
  assert.deepEqual(errors, []);
} catch (e) {
  console.log((await p.locator('.bf').innerText()).slice(-770), errors);
  await snap('error');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
