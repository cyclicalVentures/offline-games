/** Measure from the map to two wire aboard. Use --before on signed 0.22.6. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { CELL } from '../src/games/belt-foundry/shared';
import { endow, limit, quiet } from '../tests/belt-foundry/settled';
import { Scene } from '../tests/belt-foundry/scene';
import type { State } from '../src/games/belt-foundry/core/state';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { choices, action, choose, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';

const errors: string[] = [];
const server = await site('dev');
try {
  const before = process.argv.includes('--before');
  for (const engine of [chromium, webkit]) for (const mode of ['warp', 'colony'] as const) {
    const [width, height] = mode === 'warp' ? [568, 320] : [844, 390];
    const state = newMatch({ match: 'loading', mode, seed: 7, players: [{ name: 'Builder', human: true }, { name: 'Other', human: true }] });
    const scene = Object.assign(Object.create(Scene.prototype) as Scene, { state });
    quiet(state);
    const hull = scene.hull();
    const depot = state.world.stations[0];
    Object.assign(hull, { x: depot.x - depot.radius - 14 * CELL, y: depot.y, heading: 0 });
    state.corps[1].human = false;
    endow(state, 1, 'wire', 10);
    limit(scene, 1, 'sell', 'wire', 10, 1);
    const start = scene.stock(hull, 'wire');
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      await launch(p, server.resolvedUrls!.local[0], errors, true);
      p.setDefaultTimeout(20000);
      await p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
      await p.evaluate(async ([path, state, rules]) => {
        const { BrowserStore } = await import(path) as typeof import('../src/games/belt-foundry/net/store');
        const { match, tick } = JSON.parse(state);
        await new BrowserStore().commit(match, {
          slot: { match, title: 'Shipyard', mode: 'solo', names: ['Builder'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
          checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }, { last: 0, receipts: [] }], rules }, journal: [],
        });
      }, ['/src/games/belt-foundry/net/store.ts', JSON.stringify(state), RULES]);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      await p.locator('canvas[data-surface=map]').waitFor();
      await p.waitForFunction(() => !!window.beltTable.state);
      if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
      await p.waitForFunction(() => !window.beltTable.state!.pause);
      let count = 0;
      const press = async (key: string) => { await tap(p, key); count++; };
      for (const key of ['resources', 'trade:buy:wire', 'inc:qty']) await press(key);
      if (!before) {
        assert.equal(await choices(p, 'buyTo').getAttribute('data-value'), String(hull.id));
        assert.match(await action(p, 'submit').innerText(), /Buy & load/i);
      }
      await shot(p, 'buy-' + engine.name() + '-' + mode);
      await press('submit');
      await p.waitForFunction(() => !!window.beltTable.view.me.orders[1]?.filled);
      if (before) {
        await press('pickup:wire:0');
        await press('sendTransfer');
      }
      await p.waitForFunction((wire) => window.beltTable.state!.cargo.wire === wire, start + 2, { timeout: 45000 });
      assert.equal(count, before ? 6 : 4);
      if (!before) {
        await p.waitForFunction(() => window.beltTable.view.me.purchases?.[1]?.status === 'Complete');
        await shot(p, 'aboard-' + engine.name() + '-' + mode);
      }
      const now = JSON.parse(await p.evaluate(() => window.beltTable.real().state)) as State;
      assert.equal(now.accounts[0].closed[0].filled, 2);
      assert.equal(now.accounts[0].cash, state.accounts[0].cash - 200);
      assert.deepEqual(now.hulls.find((h) => h.id === hull.id)!.route, []);
      assert.deepEqual([...problems(now), ...tallyProblems(now)], []);
      assert.deepEqual(errors, []);
      console.log(engine.name(), mode, width, height, count, 'taps, 2 wire aboard for 200 cents');
      if (!before) {
        await tap(p, 'showOrders');
        for (const id of [2, 3]) {
          await tap(p, 'side:buy');
          assert.equal(await choices(p, 'buyTo').getAttribute('data-value'), String(hull.id));
          await choose(p, 'buyTo', 'depot');
          assert.match(await action(p, 'submit').innerText(), /Buy to depot/i);
          await tap(p, 'submit');
          await p.waitForFunction((order) => !!window.beltTable.view.me.purchases?.[order]?.available.length, id);
        }
        await p.locator('.collect-paid summary:visible').first().tap();
        assert(await action(p, 'collectPaid').isDisabled());
        await tap(p, 'pickLot:3-0');
        await tap(p, 'pickLot:2-0');
        assert.match(await action(p, 'collectPaid').innerText(), /Collect 2/i);
        await shot(p, 'manual-' + engine.name() + '-' + mode);
        await tap(p, 'collectPaid');
        await p.waitForFunction((wire) => window.beltTable.state!.cargo.wire === wire, start + 4, { timeout: 45000 });
        const end = JSON.parse(await p.evaluate(() => window.beltTable.real().state)) as State;
        assert.deepEqual(end.corps[0].purchases!.map((o) => o.delivered), [2, 1, 1]);
        assert.equal(end.accounts[0].cash, state.accounts[0].cash - 400);
        assert.deepEqual([...problems(end), ...tallyProblems(end), ...errors], []);
        console.log(engine.name(), mode, 'two depot orders collected together, 4 wire total for 400 cents');
      }
    } catch (error) {
      const page = browser.contexts()[0]?.pages()[0];
      if (page) await shot(page, 'loading-failure');
      throw error;
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
