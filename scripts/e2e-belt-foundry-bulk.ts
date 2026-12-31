/** Compare the same docked fleet with --baseline on the parent. The saved fixture
 * starts beside Depot 1. All cargo choices and submissions use player touches. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { CELL, type GameMode, type Stock } from '../src/games/belt-foundry/shared';
import { along, park, shipAt } from '../tests/belt-foundry/colony/people-ships';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const baseline = process.argv.includes('--baseline');
const mixed = { steel: 15, wire: 12, control: 7, polymer: 5, wafer: 4, copper: 3, carbon: 2, iron: 1 };
const starter = { steel: 68, wire: 14, polymer: 10, wafer: 8 };
const server = await site('dev');
const errors: string[] = [];

async function run(p: Page, mode: GameMode, width: number, height: number, edge: number) {
  const tag = mode + '-' + width;
  const game = newMatch({ match: 'bulk', mode, seed: 7, players: [{ name: 'Ada', human: true }] });
  const first = game.hulls[0];
  park(game, first, 0);
  const second = shipAt(game, 0, along(['command', 'quarters', 'reactor', 'largeStorage', 'largeStorage']),
    { ...mixed, ...(mode === 'colony' && { food: 3, water: 2 }) });
  second.y += 20 * CELL;
  second.name = 'Supply ship';
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  await observe(p);
  await p.evaluate(async ([path, state, rules]) => {
    const { BrowserStore } = await import(path) as typeof import('../src/games/belt-foundry/net/store');
    const { match, tick } = JSON.parse(state);
    await new BrowserStore().commit(match, {
      slot: { match, title: 'Docked fleet', mode: 'solo', names: ['Ada'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
      checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules }, journal: [],
    });
  }, ['/src/games/belt-foundry/net/store.ts', JSON.stringify(game), RULES]);
  const cdp = p.context().browser()?.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
  const area = await viewport(p, cdp, width, height, edge);
  const snap = async (stage: string, primary = 'sendLoads') => {
    await p.waitForTimeout(100);
    await shot(p, tag + '-' + stage);
    const issues = await flaws(p, area, primary);
    errors.push(...issues.map(i => tag + ' ' + stage + ' ' + i));
    assert.equal(await p.locator('.unload select').count(), 0);
  };
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
  if (mode === 'colony' && await action(p, 'close').isVisible()) await tap(p, 'close');
  // Exercise draft editing and cancellation separately, then start the measured path on the map.
  if (!baseline && width === 568) {
    const wire = 'load-' + first.id + '-wire';
    const group = 'loadShip:' + first.id, other = 'loadShip:' + second.id;
    const food = 'load:' + second.id + ':food';
    for (const k of ['transfer', 'bulk:0', 'load:' + first.id + ':wire', 'dec:' + wire]) await tap(p, k);
    assert.equal(await action(p, group).getAttribute('aria-pressed'), 'mixed');
    await viewport(p, cdp, 320, 568, 0);
    await viewport(p, cdp, width, height, edge);
    await snap('partial', group);
    await tap(p, group);
    assert.equal(await action(p, 'digits:' + wire).inputValue(), '13');
    if (mode === 'colony') {
      await tap(p, food);
      assert.match(await action(p, other).innerText(), /Food & water separate/);
    }
    await tap(p, other);
    await tap(p, other);
    assert.equal(await action(p, other).getAttribute('aria-pressed'), 'false');
    assert.equal(await action(p, 'digits:' + wire).inputValue(), '13');
    await tap(p, group);
    if (mode === 'colony') {
      assert.equal(await action(p, food).getAttribute('aria-pressed'), 'true');
      assert.match(await action(p, 'sendLoads').innerText(), /Transfer 3 /);
    } else assert.ok(await action(p, 'sendLoads').isDisabled());
    await tap(p, 'destination:1');
    assert.ok(await action(p, 'sendLoads').isDisabled());
    await tap(p, 'leaveMarket');
    await tap(p, mode === 'colony' ? 'leaveMarket' : 'close');
    console.log(tag, 'manual amount, rotation, independent deselection, depot change and Back passed');
  }
  let taps = 0;
  const key = async (k: string) => { await tap(p, k); taps++; };
  const all = async (id: number, stock: Stock) => {
    if (baseline) {
      for (const g of Object.keys(stock)) await key('load:' + id + ':' + g);
    } else {
      const toggle = 'loadShip:' + id;
      const name = id === first.id ? /Prospector.*Select all.*100/ : /Supply ship.*Select all.*49/;
      assert.equal(await p.getByRole('button', { name, pressed: false }).count(), 1);
      await key(toggle);
      assert.equal(await action(p, toggle).getAttribute('aria-pressed'), 'true');
    }
    for (const [g, n] of Object.entries(stock))
      assert.equal(await action(p, 'digits:load-' + id + '-' + g).inputValue(), String(n));
  };
  await key('transfer');
  await key('bulk:0');
  assert.ok(await action(p, 'sendLoads').isDisabled());
  await snap('empty', baseline ? 'sendLoads' : 'loadShip:' + first.id);
  await all(first.id, starter);
  assert.equal(taps, baseline ? 6 : 3);
  console.log(tag, 'starter selection from map', taps);
  await snap('starter');
  await all(second.id, mixed);
  if (mode === 'colony') for (const g of ['food', 'water'])
    assert.equal(await action(p, 'load:' + second.id + ':' + g).getAttribute('aria-pressed'), 'false');
  assert.equal(await p.evaluate(() => Object.keys(window.watchBelt.view.me.transfers).length), 0);
  assert.match(await action(p, 'sendLoads').innerText(), /149/);
  await snap('both');
  await key('sendLoads');
  assert.equal(taps, baseline ? 15 : 5);
  console.log(tag, 'map through sending 149 units from two ships', taps);
  await action(p, 'destination:0', '.unload').waitFor();
  await p.waitForFunction(() => Object.keys(window.watchBelt.view.me.transfers).length === 2);
  const loads = await p.evaluate(() => Object.values(window.watchBelt.view.me.transfers)
    .map(t => [t.from, t.station, t.manifest]));
  assert.deepEqual(loads, [[first.id, 0, starter], [second.id, 0, mixed]]);
  await snap('submitted', 'destination:0');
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
          console.error((await p.locator('.bf').innerText()).slice(-700));
          throw err;
        } finally { await p.close(); }
      }
    } finally { await browser.close(); }
  }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
