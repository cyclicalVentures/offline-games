/** Resume a synthetic saved build in the real launcher. No review places an order. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { shipAt } from '../tests/belt-foundry/colony/people-ships';
import { CELL, PROSPECTOR, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';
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
      const [first] = ship.ghosts;
      const donor = shipAt(state, 0, PROSPECTOR.modules, { steel: 20, copper: 8 });
      donor.y += 20 * CELL;
      donor.name = 'Prospector';
      for (const h of [donor, ship]) assert(perform(state, 0, { type: 'setCollect', ship: h.id, on: false }).ok);
      assert(perform(state, 0, { type: 'setSharing', ship: donor.id, on: false }).ok);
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
        const plan = 'g' + first.id;
        const reveal = async (ref: string) => {
          const details = p.locator('.need-inputs[data-key="needs-' + ship.id + '-' + ref + '"]:visible');
          await details.waitFor();
          if (!(await details.evaluate(e => e.hasAttribute('open')))) await details.locator('summary').tap();
        };
        const before = await p.evaluate(() => window.watchBelt.view.me.cash);
        await key('module:' + first.id);
        await reveal(plan);
        const quote = (kind: string) => 'need' + kind + ':steel:' + plan;
        await action(p, quote('Stock')).waitFor();
        await action(p, quote('Make')).scrollIntoViewIfNeeded();
        await shot(p, name + '-blocked');
        assert.match(await p.locator('.panels').innerText(), /Share spare materials is off/);
        await key(quote('Stock'));
        assert.match(await action(p, 'sendTransfer').innerText(), /Receive 8 Steel/i);
        await shot(p, name + '-receive');
        await key(mode === 'warp' ? 'close' : 'leaveMarket');
        await reveal(plan);
        await key(quote('Make'));
        await action(p, 'produce:make').waitFor();
        assert.equal(await p.locator('[name=craft]').first().inputValue(), '8');
        await key('leaveMarket');
        await reveal(plan);
        await key(quote('Buy'));
        await action(p, 'submit').waitFor();
        await shot(p, name + '-review');
        await key('leaveMarket');
        await reveal(plan);
        assert.equal(await p.evaluate(() => Object.keys(window.watchBelt.view.me.transfers).length), 0);
        assert.equal(await p.evaluate(() => window.watchBelt.view.me.cash), before);
        assert.equal(await p.evaluate(() => window.watchBelt.ship!.production?.length ?? 0), 0);
        await key('close');
        await key('resources');
        await key('resource:wire');
        await key('produce:maintain');
        await action(p, 'work:cancel:1').waitFor();
        await reveal('p1');
        await action(p, 'needBuy:copper:p1').scrollIntoViewIfNeeded();
        await shot(p, name + '-short-wire');
        await key('needBuy:copper:p1');
        await action(p, 'submit').waitFor();
        await key('leaveMarket');
        await action(p, 'work:cancel:1').waitFor();
        await reveal('p1');
        await key('needMine:copper:p1');
        await action(p, 'mine').waitFor();
        await shot(p, name + '-review-mine');
        await key('close');
        await action(p, 'work:cancel:1').waitFor();
        assert.equal(await p.evaluate(() => window.watchBelt.ship?.production?.[0].kind), 'maintain');
        assert.equal(await p.evaluate(() => Object.keys(window.watchBelt.ship!.ghosts).length), 2);
        assert.equal(await p.evaluate(() => window.watchBelt.view.me.cash), before);
        console.log(name, 'Reviewed exact stock quantity, Make, Buy and Mine. Maintain and two sites preserved.', errors);
      } catch (e) {
        await shot(p, name + '-failure');
        console.log(name, errors, await p.locator('body').innerText().then(t => t.slice(-670)));
        throw e;
      } finally { await p.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
