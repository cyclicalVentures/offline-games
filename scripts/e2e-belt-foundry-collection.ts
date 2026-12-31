/** Compare eight purchases in My orders. Use --baseline with the parent game. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { RULES } from '../src/games/belt-foundry/net/authority';
import type { GameMode } from '../src/games/belt-foundry/shared';
import { park } from '../tests/belt-foundry/colony/people-ships';
import { endow, quiet } from '../tests/belt-foundry/settled';
import { action, choose, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const baseline = process.argv.includes('--baseline');
const errors: string[] = [];
const server = await site('dev');

async function docked(p: Page, mode: GameMode) {
  const state = newMatch({ mode, seed: 7, match: 'orders', players: ['Builder', 'Supplier'].map(name => ({ name, human: true })) });
  quiet(state);
  park(state, state.hulls[0], 0);
  state.corps[1].human = false;
  for (const good of ['wire', 'steel', 'polymer', 'wafer'] as const) {
    endow(state, 1, good, 6);
    const order = { type: 'placeOrder', station: 0, good, stop: null } as const;
    assert(perform(state, 1, { ...order, kind: 'limit', side: 'sell', qty: 6, limit: 100, maxSpend: null }).ok);
    for (let i = 0; i < 2; i++)
      assert(perform(state, 0, { ...order, kind: 'market', side: 'buy', qty: 3, destination: null, limit: null, maxSpend: 3000 }).ok);
  }
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await p.evaluate(async ([path, state, rules]) => {
    const { BrowserStore } = await import(path) as typeof import('../src/games/belt-foundry/net/store');
    const { match, tick } = JSON.parse(state);
    await new BrowserStore().commit(match, {
      slot: { match, title: 'Purchases', mode: 'solo', names: ['Builder'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
      checkpoint: { state, tick, after: 0, seats: [0, 1].map(() => ({ last: 0, receipts: [] })), rules }, journal: [],
    });
  }, ['/src/games/belt-foundry/net/store.ts', JSON.stringify(state), RULES]);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
  if (mode === 'colony' && await action(p, 'close').isVisible()) await tap(p, 'close');
}

async function run(p: Page, mode: GameMode, width: number, height: number, edge: number) {
  const tag = mode + '-' + width;
  await docked(p, mode);
  const cdp = p.context().browser()?.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
  const area = await viewport(p, cdp, width, height, edge);
  const snap = async (stage: string, primary: string) => {
    await p.waitForTimeout(120);
    await shot(p, tag + '-' + stage);
    const issues = await flaws(p, area, primary);
    errors.push(...issues.map(i => tag + ' ' + stage + ' ' + i));
    assert.equal(await p.locator('.collect-paid select').count(), 0);
  };
  const cash = await p.evaluate(() => window.watchBelt.view.me.cash);
  const orders = ['resources', 'floor:market', 'market:orders'];
  const pickup = p.getByRole('region', { name: 'Collect purchases' });
  if (!baseline && width === 568) {
    // Manual selection and cancellation are separate from the measured path.
    for (const k of [...orders, 'reviewPaid']) await tap(p, k);
    assert.ok(await action(p, 'collectPaid').isDisabled());
    for (const k of ['pickLot:2-0', 'dec:parcel-2-0', 'pickLot:1-0']) await tap(p, k);
    await viewport(p, cdp, 320, 568, 0);
    await viewport(p, cdp, width, height, edge);
    assert.equal(await action(p, 'digits:parcel-2-0').inputValue(), '2');
    assert.match(await action(p, 'collectPaid').innerText(), /Collect 5/);
    await action(p, 'pickLot:1-0').scrollIntoViewIfNeeded();
    await snap('manual', 'pickLot:1-0');
    await choose(p, 'collectTo', 1);
    assert.ok(await action(p, 'collectPaid').isDisabled());
    assert.equal(await action(p, 'selectPaid').count(), 0);
    await choose(p, 'collectTo', 0);
    await tap(p, 'selectPaid');
    await tap(p, 'clearPaid');
    assert.ok(await action(p, 'collectPaid').isDisabled());
    await tap(p, 'reviewPaid');
    await tap(p, 'leaveMarket');
    assert.equal(await p.evaluate(() => Object.keys(window.watchBelt.view.me.transfers).length), 0);
    console.log(tag, 'manual edit, rotation, switching ships, Clear and Back passed');
  }
  let taps = 0;
  const key = async (k: string) => { await tap(p, k); taps++; };
  for (const k of orders) await key(k);
  await snap('orders', baseline ? 'market:orders' : 'selectPaid');
  if (baseline) {
    await p.locator('.collect-paid summary').tap();
    taps++;
    assert.ok(await action(p, 'collectPaid').isDisabled());
    for (let id = 1; id <= 8; id++) await key('pickLot:' + id + '-0');
    await action(p, 'collectPaid').scrollIntoViewIfNeeded();
  } else {
    const group = pickup.getByRole('group', { name: 'Purchases' });
    assert.equal(await group.getByRole('button', { name: 'Select all' }).count(), 1);
    assert.equal(await group.getByRole('button', { name: /Purchases.*24 ready/, expanded: false }).count(), 1);
    await key('selectPaid');
    assert.equal(await action(p, 'reviewPaid').getAttribute('aria-expanded'), 'true');
    assert.equal(await pickup.getByRole('button', { name: 'Prospector', pressed: true }).count(), 1);
    assert.equal(await pickup.getByRole('button', { name: 'Collect 24' }).count(), 1);
  }
  assert.equal(await p.locator('.collect-paid [aria-pressed=true][data-do^="pickLot:"]').count(), 8);
  assert.equal(await p.evaluate(() => Object.keys(window.watchBelt.view.me.transfers).length), 0);
  assert.match(await action(p, 'collectPaid').innerText(), /Collect 24/);
  await snap('selected', 'collectPaid');
  await key('collectPaid');
  assert.equal(taps, baseline ? 13 : 5);
  console.log(tag, 'map to collecting eight receipts', taps, 'taps');
  await p.waitForFunction(() => Object.keys(window.watchBelt.view.me.transfers).length === 8);
  await snap('loading', 'market:orders');
  await p.waitForFunction(() => Object.values(window.watchBelt.view.me.purchases!).filter(o => o.delivered === 3).length === 8,
    undefined, { timeout: 30000 });
  assert.deepEqual(await p.evaluate(() => window.watchBelt.ship!.cargo.stock), { steel: 74, wire: 20, polymer: 16, wafer: 14 });
  assert.equal(await p.evaluate(() => window.watchBelt.view.me.cash), cash);
  assert.equal(await p.locator('.collect-paid').count(), 0);
  await snap('delivered', 'market:orders');
}

try {
  for (const [engine, sizes] of [[webkit, [[568, 320, 0], [844, 390, 47]]], [chromium, [[740, 360, 24]]]] as const) {
    const browser = await engine.launch();
    try {
      for (const [width, height, edge] of sizes) for (const mode of ['warp', 'colony'] as const) {
        if (process.argv.includes('--narrow') && width !== 568) continue;
        const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        try { await run(p, mode, width, height, edge); }
        catch (err) {
          await shot(p, mode + '-' + width + '-failure');
          console.error((await p.locator('.bf').innerText()).slice(0, 400));
          throw err;
        } finally { await p.close(); }
      }
    } finally { await browser.close(); }
  }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
