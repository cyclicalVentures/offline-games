/** Tap the real controls on a saved starter with a committed Fabricator II.
 * Only starting supplies are used. No ore is available, so the queue waits. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import type { State } from '../src/games/belt-foundry/core/state';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { action, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';

const errors: string[] = [];
const server = await site('dev');
try {
  for (const [engine, width, height, mode] of [[chromium, 568, 320, 'warp'], [webkit, 844, 390, 'colony']] as const) {
    const state = newMatch({ match: 'yard', seed: 3, mode, players: [{ name: 'Builder', human: true }] });
    const hull = state.hulls.find((h) => h.owner === 0)!;
    const old = hull.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
    const hall = Array.from({ length: 7 }, (_, i) => ({ id: null, type: 'corridor', x: -5 + i, y: -3, rot: 0 } as const));
    const rooms = [{ id: null, type: 'fab1', x: -4, y: -5, rot: 0 }, { id: null, type: 'fab2', x: -1, y: -5, rot: 0 }] as const;
    const applied = perform(state, 0, { type: 'refit', ship: hull.id, modules: [...old, ...hall, ...rooms] });
    assert(applied.ok, JSON.stringify(applied));
    const fab = hull.parts.find((p) => p.fab)!.id;
    assert(hull.ghosts.length);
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
          checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules }, journal: [],
        });
      }, ['/src/games/belt-foundry/net/store.ts', JSON.stringify(state), RULES]);
      await tap(p, 'slots');
      await tap(p, 'slot:0');
      await p.locator('canvas[data-surface=map]').waitFor();
      await p.waitForFunction(() => !!window.beltTable.state);
      if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
      await p.waitForFunction(() => !window.beltTable.state!.pause);
      await tap(p, 'systems');
      await tap(p, 'shareMaterials');
      await p.locator('[data-do=shareMaterials][aria-pressed=false]').waitFor();
      await tap(p, 'shareMaterials');
      await p.locator('[data-do=shareMaterials][aria-pressed=true]').waitFor();
      await tap(p, 'construction');
      const key = (s: string) => 'partsQueue:' + s + ':' + fab;
      await action(p, key('start')).waitFor();
      await shot(p, 'materials-' + mode);
      await tap(p, key('start'));
      await tap(p, key('pause'));
      await action(p, key('resume')).waitFor();
      const plan = p.locator('.build-queue');
      await plan.locator('summary').tap();
      const balance = plan.locator('.part-balance').first();
      await balance.scrollIntoViewIfNeeded();
      assert.match(await balance.textContent() ?? '', /Needed.*On ship.*At depot.*Incoming.*Missing/s);
      assert(await plan.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await shot(p, 'balance-' + mode);
      await tap(p, key('resume'));
      await tap(p, key('cancel'));
      await action(p, key('start')).waitFor();
      const now = JSON.parse(await p.evaluate(() => window.beltTable.real().state)) as State;
      assert.equal(now.hulls.find((h) => h.id === hull.id)!.parts.find((m) => m.id === fab)!.fab!.good, null);
      assert.deepEqual([...problems(now), ...tallyProblems(now)], []);
      assert.deepEqual(errors, []);
      console.log(engine.name(), mode, width, height, 'passed');
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
