/** A saved two-room plan. Priority is changed through the normal touch controls. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { shipAt } from '../tests/belt-foundry/colony/people-ships';
import type { ModuleType, Placed } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';

const at = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const errors: string[] = [];
const server = await site('dev');
try {
  const browser = await engine.launch(engine === chromium ? { args: ['--renderer-process-limit=1', '--disable-background-networking'] } : {});
  try {
    for (const mode of ['warp', 'colony'] as const) {
      const state = newMatch({ match: 'yard', mode, seed: 7, players: [{ name: 'Builder', human: true }] });
      const ship = shipAt(state, 0, [
        ...Array.from({ length: 13 }, (_, i) => at('corridor', i - 6, 0)),
        at('airlock', 7, 0), at('thruster', -8, 0, 2), at('quarters', -5, -2), at('command', -2, -2),
        at('reactor', 0, -2), at('largeStorage', 2, -2), at('fab2', -4, 1),
      ]);
      const original = ship.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
      assert(perform(state, 0, { type: 'refit', ship: ship.id, modules: [...original,
        ...[1, 3].map(x => ({ ...at('smallStorage', x, 1), id: null }))] }).ok);
      const [first, second] = ship.ghosts;
      ship.name = 'Copper Kite';
      const name = mode + '-' + engine.name();
      const p = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      try {
        await launch(p, server.resolvedUrls!.local[0], errors, true);
        p.setDefaultTimeout(15000);
        await observe(p);
        await p.evaluate(async ([path, state, rules]) => {
          const { BrowserStore } = await import(path) as typeof import('../src/games/belt-foundry/net/store');
          const { match, tick } = JSON.parse(state);
          await new BrowserStore().commit(match, {
            slot: { match, title: 'Build queue', mode: 'solo', names: ['Builder'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
            checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules }, journal: [],
          });
        }, ['/src/games/belt-foundry/net/store.ts', JSON.stringify(state), RULES]);
        const key = (k: string) => tap(p, k);
        await key('slots');
        await key('slot:0');
        await p.locator('canvas[data-surface=map]').waitFor();
        await p.waitForFunction(() => !!window.watchBelt?.ship);
        if (await action(p, 'resume').isVisible()) await key('resume');
        if (mode === 'colony' && await action(p, 'close').isVisible()) await key('close');

        await key('switchShip:' + ship.id);
        await key('construction');
        const row = (id: number) => action(p, 'module:' + id);
        await row(first.id).waitFor();
        assert.match(await row(first.id).innerText(), /#1/);
        assert.match(await row(second.id).innerText(), /#2[\s\S]*(Missing|Bring)/);
        await row(second.id).scrollIntoViewIfNeeded();
        await shot(p, name + '-queue');
        await key('module:' + second.id);
        await action(p, 'priority:high').waitFor();
        await key('priority:high');
        await p.waitForFunction(id => window.watchBelt.ship?.ghosts[id].build?.rank === 1, second.id);
        await shot(p, name + '-priority');
        await key('construction');
        await row(second.id).waitFor();
        assert.match(await row(second.id).innerText(), /#1.*High/);
        assert.match(await row(first.id).innerText(), /#2/);
        for (const [width, height] of [[568, 320], [844, 390]]) {
          await p.setViewportSize({ width, height });
          await row(second.id).scrollIntoViewIfNeeded();
          await p.waitForTimeout(200);
          const layout = await row(second.id).evaluate(el => ({
            fits: el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1,
            first: el.parentElement?.querySelector('[data-do^="module:"]') === el,
          }));
          assert(layout.first && layout.fits, JSON.stringify({ width, height, ...layout }));
          await shot(p, name + '-reordered-' + width);
        }
        await p.setViewportSize({ width: 390, height: 844 });
        await p.getByText('Turn your phone sideways').waitFor();
        await shot(p, name + '-portrait');
        console.log(name, 'Construction, second room, High in three taps, rank and shortage updated', errors);
      } catch (e) {
        await shot(p, name + '-failure');
        console.log(name, errors);
        throw e;
      } finally { await p.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
