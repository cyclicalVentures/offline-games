/** Exercise the production UI through the launcher, from a saved, running two-ship match. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { step } from '../src/games/belt-foundry/core/step';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { nominal } from '../src/games/belt-foundry/ui/throughput';
import { along, shipAt } from '../tests/belt-foundry/colony/people-ships';
import { action, choose, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const errors: string[] = [];
const server = await site('dev');
try {
  for (const engine of [chromium, webkit]) {
    const mode = engine === chromium ? 'warp' : 'colony';
    const state = newMatch({ match: 'rates', mode, seed: 7, players: [{ name: 'Builder', human: true }, { name: 'Other', human: false }] });
    const h = shipAt(state, 0, along(['command', 'reactor', 'quarters', 'fab1', 'fab2', 'smallStorage', 'smallStorage']), { iron: 96, carbon: 32 });
    h.name = 'Copper Kite';
    const [first, second] = h.parts.filter((p) => p.fab);
    for (const [module, good] of [[first.id, 'steel'], [second.id, 'motor']] as const)
      assert(perform(state, 0, { type: 'setRecipe', ship: h.id, module, good, limit: null }).ok);
    while (state.tick < (mode === 'warp' ? 285 : 645)) step(state);
    const browser = await engine.launch();
    const name = 'rates-' + engine.name();
    const p = await browser.newPage({ viewport: { width: 956, height: 440 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    try {
      const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
      await launch(p, server.resolvedUrls!.local[0], errors, true);
      p.setDefaultTimeout(20000);
      await p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
      await p.evaluate(async ([path, state, rules]) => {
        const { BrowserStore } = await import(path) as typeof import('../src/games/belt-foundry/net/store');
        const { match, tick } = JSON.parse(state);
        await new BrowserStore().commit(match, {
          slot: { match, title: 'Two ships', mode: 'solo', names: ['Builder'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
          checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }, { last: 0, receipts: [] }], rules }, journal: [],
        });
      }, ['/src/games/belt-foundry/net/store.ts', JSON.stringify(state), RULES]);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      await p.locator('canvas[data-surface=map]').waitFor();
      await p.waitForFunction(() => !!window.beltTable.state);
      if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
      await tap(p, 'resources');
      await tap(p, 'floor:rates');
      await choose(p, 'rateShip', String(h.id));
      assert.equal(await p.locator('.rate-room').count(), 2);
      assert.match(await p.locator('.rate-scope').innerText(), mode === 'warp' ? /Warm-up/i : /Last 60 s/i);
      assert(Number(await p.locator('[data-key="rate-steel"] td').first().innerText()) > 0);
      assert(await action(p, 'rateRoom:' + second.id).locator('small.gold').isVisible());
      for (const [w, y, edge, opposite] of [[956, 440, 62, 0], [844, 390, 47, 47], [956, 440, 0, 62], [568, 320, 0, 0]]) {
        const area = await viewport(p, cdp, w, y, edge, opposite);
        const issues = await flaws(p, area, 'leaveMarket');
        issues.push(...await p.locator('.rate-scope,.rate-table,.rate-machines,.power-readings,.rate-room').evaluateAll((nodes) =>
          nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className + ' overflow ' + (el.scrollWidth - el.clientWidth))));
        errors.push(...issues.map((s) => name + ' ' + w + ' ' + s));
        await shot(p, name + '-' + w + '-' + edge);
      }
      await tap(p, 'rateRoom:' + second.id);
      await p.locator('.fab-actual').waitFor();
      assert.match(await p.locator('.fab-actual').innerText(), /No batches finished/i);
      await shot(p, name + '-room-568');
      await tap(p, 'pick:recipe');
      for (const g of ['motor', 'battery'] as const) {
        const info = p.locator('.picker [data-value="' + g + '"] .nominal');
        await info.scrollIntoViewIfNeeded();
        assert.equal(await info.textContent(), nominal(g));
        assert(await info.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      }
      await shot(p, name + '-picker-568');
      const area = await viewport(p, cdp, 956, 440, 62, 0);
      errors.push(...await flaws(p, area));
      await shot(p, name + '-picker-956');
      await p.locator('.picker [data-value="motor"]').tap();
      await p.locator('.fab-actual').waitFor();
      await shot(p, name + '-room-956');
      console.log(name, mode, 'ship selector, production, energy, shortage, room, recipes', errors);
    } catch (e) {
      await shot(p, name + '-failure');
      console.log(errors);
      throw e;
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
