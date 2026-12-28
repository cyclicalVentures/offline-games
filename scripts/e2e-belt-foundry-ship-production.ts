/** Through the game library and a saved two-ship match. Only the initial
 * ship and cargo are fixtures. Every production instruction is a touch. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { along, shipAt } from '../tests/belt-foundry/colony/people-ships';
import { action, choose, enterAmount, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const errors: string[] = [];
const server = await site('dev');
try {
  const browser = await engine.launch(engine === chromium ? { args: ['--renderer-process-limit=1', '--disable-background-networking'] } : {});
  try {
    for (const mode of ['warp', 'colony'] as const) {
      const state = newMatch({ match: 'factory', mode, seed: 7, players: [{ name: 'Builder', human: true }] });
      const ship = shipAt(state, 0, along(['command', 'quarters', 'reactor', 'fab1', 'largeStorage', 'fab1', 'quarters', 'fab2']),
        { iron: 12, carbon: 8, copper: 20, silica: 8 });
      ship.name = 'Copper Kite';
      const name = mode + '-' + engine.name();
      const p = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      try {
        const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
        await launch(p, server.resolvedUrls!.local[0], errors, true);
        p.setDefaultTimeout(15000);
        await observe(p);
        await p.evaluate(async ([path, state, rules]) => {
          const { BrowserStore } = await import(path) as typeof import('../src/games/belt-foundry/net/store');
          const { match, tick } = JSON.parse(state);
          await new BrowserStore().commit(match, {
            slot: { match, title: 'Two ships', mode: 'solo', names: ['Builder'], updated: Date.now(), tick, phase: 'playing', devices: [null], rules },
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
        const work = p.locator('.inventory .ship-work');
        const look = async (stage: string, primary: string) => {
          for (const [w, h, edge] of [[568, 320, 0], [844, 390, 47]]) {
            const area = await viewport(p, cdp, w, h, edge);
            if (w === 844) await p.locator('.listing [data-do="resource:motor"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
            await p.waitForTimeout(180);
            const issues = await flaws(p, area, primary);
            if (await work.evaluate(el => el.scrollWidth > el.clientWidth + 1)) issues.push('work row overflow');
            errors.push(...issues.map(issue => [name, stage, w, issue].join(' ')));
            await shot(p, name + '-' + stage + '-' + w);
          }
        };
        await key('resources');
        await key('resource:motor');
        assert.match(await work.innerText(), /Needs Fabricator II/);
        await choose(p, 'rateShip', String(ship.id));
        await action(p, 'produce:make').waitFor();
        assert.equal(await p.locator('[name=craft]').count(), 1);
        assert.equal(await p.locator('[name=craft]').inputValue(), '4');
        await key('inc:craft');
        assert.equal(await p.locator('[name=craft]').inputValue(), '5');
        await key('dec:craft');
        await enterAmount(p, 'craft', '20');
        await look('make', 'produce:make');
        await key('produce:make');
        await action(p, 'work:pause:1').waitFor();
        await p.waitForFunction(() => window.watchBelt.ship?.production?.[0]?.machines.length === 3);
        assert.match(await work.innerText(), /Make 20/);
        await look('running', 'work:pause:1');
        await key('work:pause:1');
        await action(p, 'work:resume:1').waitFor();
        assert.match(await work.innerText(), /Paused/);
        await key('work:resume:1');
        await action(p, 'work:pause:1').waitFor();
        await key('work:cancel:1');
        await action(p, 'produce:maintain').waitFor();
        assert.equal(await p.locator('[name=craft]').inputValue(), '20');
        await key('produce:maintain');
        await action(p, 'work:cancel:2').waitFor();
        assert.match(await work.innerText(), /Maintain 20/);
        await key('work:cancel:2');
        await action(p, 'produce:make').waitFor();
        assert.equal(await p.evaluate(() => window.watchBelt.ship!.production?.length ?? 0), 0);
        await key('leaveMarket');
        await key('resources');
        await key('resource:exchanger');
        await key('produce:make');
        await action(p, 'work:cancel:3').waitFor();
        assert.match(await work.innerText(), /Short/);
        await shot(p, name + '-shortage');
        await key('work:cancel:3');
        await action(p, 'produce:make').waitFor();
        await key('floor:rates');
        const module = ship.parts.find(m => m.type === 'fab2')!;
        await key('rateRoom:' + module.id);
        await key('fabAuto');
        await p.locator('[data-do=fabAuto][aria-pressed=false]').waitFor();
        await key('fabAuto');
        await p.locator('[data-do=fabAuto][aria-pressed=true]').waitFor();
        console.log(name, 'selected ship, quantity, Make, pause/resume/cancel, Maintain, shortage, inspector passed', errors);
      } catch (e) {
        await shot(p, name + '-failure');
        console.log(name, errors);
        throw e;
      } finally { await p.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
