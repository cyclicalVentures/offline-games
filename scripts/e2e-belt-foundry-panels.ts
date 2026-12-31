/** Opens every panel of Belt Foundry on a filled sample match and checks what stands first.
 *
 * `see` has to be in sight without scrolling, `order` is the order from top to bottom. Then every button
 * that was moved is used, and the order it sends is read. Both engines, three phone sizes.
 * No panel shares the map with the list of what the player owns, and that list is there again afterwards.
 * BEFORE=1 only takes the pictures, for older versions. BELT_SHOTS keeps pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import type { Command, ModuleType } from '../src/games/belt-foundry/shared';
import { enterAmount, action, observe, reveal, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';

const old = !!process.env.BEFORE;
const server = await site('contract');
const url = server.resolvedUrls!.local[0];
const doing = (k: string) => `[data-do="${k}"]`;

interface Panel {
  name: string;
  open: () => Promise<unknown>;
  see?: string[];
  order?: string[];
  /** Not in a side panel. */
  root?: string;
}

async function play(p: Page, name: string, use: boolean, small: boolean) {
  const key = (k: string) => tap(p, k);
  await key('solo');
  await key('start');
  await p.locator('canvas[data-surface=map]').waitFor();
  const ids = await p.evaluate(async (path) => {
    const { furnish } = await import(path);
    return furnish(window.watchBelt.view) as Partial<Record<ModuleType, number>>;
  }, '/tests/belt-foundry-ui-panels.ts');
  // The static session does not emit another view after furnish. Refresh the
  // toolbar before a filtered run starts directly on a construction panel.
  if (process.env.PANEL) {
    await key('systems');
    await key('close');
  }
  const near = (on: boolean) =>
    p.evaluate((on) => {
      const s = window.watchBelt.ship!;
      s.near = { ships: on ? [3] : [], station: on ? 0 : null };
    }, on);
  const room = (type: ModuleType) => async () => {
    await key('systems');
    await key('module:' + ids[type]);
  };
  const market = async () => {
    if (old) return key('exchange');
    await key('resources');
    await key('floor:market');
  };
  const recipe = old ? 'select[name=recipe]' : '[data-options=recipe]';
  const tuning = ['.advanced', doing('priority:high'), doing('power')];
  const panels: Panel[] = [
    { name: 'fabricator', open: room('fab1'), see: ['.reason', recipe], order: ['.reason', '.readings', recipe, 'text=/^Loaded$/', 'text=/^Output$/', '.advanced', '[name=limit]', doing('limit'), doing('priority:high'), doing('power')] },
    { name: 'fabricator-idle', open: room('fab2'), see: ['.reason', recipe], order: ['.reason', recipe, ...tuning] },
    { name: 'fabricator-enough', open: room('fab3'), see: ['.reason', recipe], order: ['.reason', recipe, '.advanced', '[name=limit]'] },
    { name: 'drill', open: room('drill'), see: ['.readings'], order: ['.readings', 'text=Cutting rock', ...tuning] },
    { name: 'reactor', open: room('reactor'), see: ['.readings', '.does'], order: ['.readings', ...tuning] },
    { name: 'gun', open: room('cannon'), see: ['.reason', '.readings', '.does'], order: ['.reason', '.readings', 'text=/^Loaded$/', '.stats', ...tuning] },
    { name: 'gun-off', open: room('beam'), see: ['.reason', doing('power')], order: ['.reason', doing('power'), '.readings', '.advanced', doing('priority:high')] },
    { name: 'gun-heavy', open: room('heavyCannon'), see: ['.reason'], order: ['.reason', '.readings', ...tuning] },
    { name: 'storage', open: room('storage'), see: ['text=/units/'], order: ['text=/units/', 'text=/^Steel$/', '.advanced', doing('filter'), doing('priority:high')] },
    { name: 'shield', open: room('shield'), order: ['.readings', ...tuning] },
    { name: 'interceptor', open: room('interceptor'), order: ['.readings', 'text=/^Loaded$/', ...tuning] },
    { name: 'thruster', open: room('thruster'), order: ['.readings', ...tuning] },
    { name: 'command', open: room('command'), order: ['.readings', ...tuning] },
    { name: 'quarters', open: room('quarters'), order: ['text=/^Inside$/', '.advanced'] },
    { name: 'airlock', open: room('airlock'), order: ['text=/^Inside$/', '.advanced'] },
    { name: 'plan', open: async () => (await key('construction'), await key('module:90')), see: ['text=Waiting for parts', 'text=Still needed'], order: ['text=Waiting for parts', 'text=Still needed', 'text=/On site/', doing('construction')] },
    { name: 'systems', open: () => key('systems'), see: ['text=/posts staffed/', doing('module:' + ids.fab1), doing('construction')], order: ['text=/posts staffed/', doing('module:' + ids.fab1), doing('module:' + ids.command), doing('rename')] },
    { name: 'construction', open: () => key('construction'), see: ['.materials', doing('build'), doing('cancelRefit')], order: ['.materials', '[data-do^=short]', 'text=/^Available is/'] },
    { name: 'bots', open: async () => (await key('systems'), await key('bots')), see: ['text=/staffed/'] },
    { name: 'cargo', open: () => key('cargo'), see: ['text=/stacks/', 'text=/^Steel$/', doing('transfer')], order: ['text=/stacks/', 'text=/^Steel$/', doing('cancelTransfer:1'), doing('module:' + ids.storage), doing('jettison')] },
    { name: 'transfer-far', open: async () => (await near(false), await key('transfer')), see: ['text=/Out of range/', doing('approach'), doing('sendTransfer')] },
    { name: 'transfer-near', open: async () => (await near(true), await key('transfer'), await key('direction:receive')), see: [doing('direction:receive'), doing('sendTransfer')], order: [doing('direction:send'), '[name=amount]', doing('cargoItem:steel'), doing('cancelTransfer:1')] },
    { name: 'jettison', open: async () => (await key('cargo'), await key('jettison')), see: [old ? 'select' : '[data-options=discardKind]', '[name=discard]', doing('releaseCargo')] },
    { name: 'filter', open: async () => (await room('storage')(), await p.locator('.sheet .advanced summary').tap(), await key('filter')), see: [doing('all'), doing('allow:iron'), doing('setFilter')] },
    { name: 'waypoints', open: () => key('route'), see: ['text=/Move/', doing('move'), doing('stop')], order: ['.row', doing('pop'), doing('stance:attack')] },
    { name: 'resources', open: () => key('resources'), see: [doing('resource:iron'), doing('floor:market')], root: '.trading-floor' },
    { name: 'good', open: async () => (await key('resources'), await key('resource:steel')), see: ['.where', '.formula', doing('exchange:steel')], order: ['.where', '.formula', '.rooms-with', '.ore-cost'], root: '.inventory .detail' },
    { name: 'ore', open: async () => (await key('resources'), await key('resource:iron')), see: ['.where', doing('site:2')], order: ['.where', doing('site:2'), 'text=/^Used to make$/'], root: '.inventory .detail' },
    { name: 'rock', open: async () => (await key('resources'), await key('resource:iron'), await key('site:2')), see: ['text=/away/', doing('mine')] },
    { name: 'depot-far', open: async () => (await near(false), await key('resources'), await key('depot')), see: ['text=/away/', doing('exchange'), doing('approach')] },
    { name: 'depot-near', open: async () => (await near(true), await key('resources'), await key('depot')), see: ['text=/Within bot range/', doing('exchange'), doing('transfer:depot')] },
    { name: 'ships', open: () => key('ships'), see: [doing('choose:3'), doing('newShip')] },
    { name: 'rename', open: async () => (await key('systems'), await key('rename')), see: ['[name=name]', doing('nameShip')] },
    { name: 'race', open: () => key('race'), see: ['.meter'] },
    { name: 'alerts', open: async () => ((await action(p, 'alerts').first().isVisible()) || (await key('menu')), await key('alerts')), see: [doing('notice:3'), doing('notice:2')] },
    { name: 'hold', open: () => key('pause'), see: ['h2', doing('resume')], root: '.hold' },
    { name: 'menu', open: () => key('menu'), see: [doing('pause'), doing('exit')] },
    {
      name: 'target',
      open: async () => {
        await key('fit');
        const at = await p.evaluate(() => window.watchBelt.world(window.watchBelt.view.ships[7]));
        await p.touchscreen.tap(at.x, at.y);
      },
      see: ['text=/Choose a visible module/', doing('aim:1'), doing('attack')],
      order: ['text=/Choose a visible module/', doing('aim:1')],
    },
    { name: 'account', open: async () => (await market(), await key('portfolio')), see: ['text=/cr free ·/'], order: ['text=/cr free ·/', 'text=/2,000 stored/', doing('market:orders')] },
    { name: 'market', open: async () => (await market(), await key('good:steel')), see: [doing('side:buy'), doing('side:sell')], root: '.trading-floor' },
    { name: 'ticket', open: async () => (await market(), await key('good:steel'), await key('side:buy')), see: ['[name=qty]', '[name=budget]', doing('submit')], root: '.trading-floor' },
    { name: 'builder-blueprints', open: async () => (await key('construction'), await key('build'), await key('designs')), see: ['[name=designName]', doing('saveNew')] },
    { name: 'builder-parts', open: async () => (await key('construction'), await key('build'), await key('materials')), see: ['.stats', '.materials thead'], order: ['.stats', '.materials', '[data-do^=short]', 'text=/^Available is/', doing('resetPlan')] },
    { name: 'builder-capacity', open: async () => (await key('construction'), await key('build'), await key('capacity')), see: ['.capacity-panel .gauge', 'text=/live here, about/'], order: ['text=/live here, about/', 'text=/energy each second, about/', 'text=/when everything is full/', 'text=/You can build with less/'] },
    { name: 'builder-part', open: async () => (await key('construction'), await key('build'), await reveal(p, 'category:Industry'), await key('partInfo:fab1')), see: ['.does', '.stats', doing('use:fab1')], order: ['.does', '.stats', '.materials'] },
  ];
  const wrong: string[] = [];
  const list = () => p.locator('.stores').isVisible();
  for (const { name: scene, open, see = [], order = [], root = '.sheet' } of panels) {
    if (process.env.PANEL && !scene.startsWith(process.env.PANEL)) continue;
    try {
      await open();
      await p.locator(root).first().waitFor();
    } catch (e) {
      // Older versions reach some panels in another way.
      if (!old) throw e;
      console.log(name, scene, 'not opened');
    }
    await shot(p, name + '-' + scene);
    if (!old && scene === 'plan') {
      const text = await p.locator('.sheet').innerText();
      const missing = text.split('On site')[0];
      assert.match(missing, /Motor/);
      assert.doesNotMatch(missing, /Steel/);
      assert.match(text, /On the way/);
    }
    if (!old) {
      if (root === '.sheet' && (await p.locator('.trading-floor').isHidden()) && (await list())) wrong.push(scene + ' leaves the list of goods on the map');
      const spots = async (what: string) => {
        const el = p.locator(root).first().locator(what).first();
        if (!(await el.count())) return undefined;
        return el.evaluate((e) => {
          const r = e.getBoundingClientRect();
          let [top, bottom] = [0, innerHeight];
          for (let q = e.parentElement; q; q = q.parentElement)
            if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowY)) {
              const b = q.getBoundingClientRect();
              [top, bottom] = [Math.max(top, b.top), Math.min(bottom, b.bottom)];
            }
          return { top: r.top, seen: r.top >= top - 1 && r.bottom <= bottom + 1 };
        });
      };
      for (const what of see) {
        const at = await spots(what);
        if (!at) wrong.push(scene + ' has no ' + what);
        // The smallest phones may need a little scrolling for the second thing, never for the first.
        else if (!at.seen && !(small && what !== see[0])) wrong.push(scene + ' hides ' + what);
      }
      if (order.includes('.advanced')) {
        const more = p.locator('.sheet .advanced');
        assert.equal(await more.getAttribute('open'), null);
        await more.locator('summary').tap();
      }
      let last = -Infinity;
      for (const what of order) {
        const at = await spots(what);
        if (!at) wrong.push(scene + ' has no ' + what);
        else if (at.top < last) wrong.push(scene + ' shows ' + what + ' too early');
        else last = at.top;
      }
    }
    if (scene === 'hold') await key('resume');
    for (let i = 0; i < 4; i++)
      for (const back of ['close', 'leaveMarket', 'leaveGrid']) if (await action(p, back).isVisible()) await key(back);
    if (!old && !(await list())) wrong.push('no list of goods after ' + scene);
  }
  assert.deepEqual(wrong, [], name);
  if (old || !use) return;

  // Everything that moved still does the same.
  const sent = async (type: Command['type'], act: () => Promise<unknown>) => {
    const count = await p.evaluate(() => (window as unknown as { intentLog: Command[] }).intentLog.length);
    await act();
    const c = await p.waitForFunction((n) => (window as unknown as { intentLog: Command[] }).intentLog[n], count);
    const command = (await c.jsonValue()) as Command;
    assert.equal(command.type, type);
    return command as Command & Record<string, unknown>;
  };
  await near(true);
  await room('fab1')();
  await p.locator('.sheet .advanced summary').tap();
  assert.equal((await sent('setPriority', () => key('priority:high'))).priority, 'high');
  assert.equal((await sent('setActive', () => key('power'))).on, false);
  await enterAmount(p, 'limit', '35');
  assert.equal((await sent('setRecipe', () => key('limit'))).limit, 35);
  assert.equal((await sent('setRecipe', () => key('unlimited'))).limit, null);
  await key('close');
  await room('beam')();
  assert.equal((await sent('setActive', () => key('power'))).on, true);
  await key('close');
  await room('storage')();
  await p.locator('.sheet .advanced summary').tap();
  await key('filter');
  await key('none');
  await key('allow:iron');
  assert.deepEqual((await sent('setStorage', () => key('setFilter'))).allow, ['iron']);
  await key('close');
  await key('transfer');
  // The depot of this match is full, so it goes the other way.
  await key('direction:receive');
  await key('cargoItem:wire');
  await enterAmount(p, 'amount', '3');
  const pickup = await sent('pickup', () => key('sendTransfer'));
  assert.deepEqual([pickup.station, pickup.good, pickup.qty], [0, 'wire', 3]);
  if (await action(p, 'close').isVisible()) await key('close');
  await key('systems');
  await key('rename');
  await p.locator('[name=name]').fill('Mole');
  assert.equal((await sent('rename', () => key('nameShip'))).name, 'Mole');
  if (await action(p, 'close').isVisible()) await key('close');
  await key('route');
  await sent('setStance', () => key('stance:hold'));
  await sent('stop', () => key('stop'));
}

const errors: string[] = [];
try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      for (const [width, height] of [
        [956, 440],
        [844, 390],
        [568, 320],
      ]) {
        if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
        const name = engine.name() + '-' + width;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        const p = await context.newPage();
        try {
          await launch(p, url, errors);
          await observe(p);
          await play(p, name, width === 844, width === 568);
        } catch (e) {
          await shot(p, name + '-failure');
          throw Error(name + ': ' + (e as Error).message, { cause: e });
        }
        console.log('Checked', name);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS every panel');
} finally {
  await server.close();
}
