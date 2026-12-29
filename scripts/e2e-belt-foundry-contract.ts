/** Only this test server replaces the net entry with a typed session spy. */
import { enterAmount, observe, size, exerciseEditor, reveal } from './belt-foundry-input';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import type { Command } from '../src/games/belt-foundry/shared';

import { site } from './belt-foundry-play';
const server = await site('contract');
const browser = await chromium.launch();
try {
  const p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  p.setDefaultTimeout(5000);
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const key = (k: string) => p.locator(`[data-do="${k}"]:not([inert] *):visible`).first().tap();
  const log = () => p.evaluate(() => (window as Window & { intentLog?: Command[] }).intentLog!);
  await p.goto(server.resolvedUrls!.local[0]);
  await p.getByTestId('open-belt-foundry').click();
  await observe(p);
  await key('solo');
  await key('rivals:1');
  await key('start');
  const at = (name: string) => p.locator('[data-do="' + name + '"]:visible').first();
  const snap = async (name: string) => {
    const folder = process.env.BELT_SHOTS;
    if (folder) await p.screenshot({ path: folder + '/' + name + '.png' });
  };
  const widths = [
    [956, 440],
    [568, 320],
    [667, 375],
    [1280, 800],
  ];
  for (const [width, height] of widths) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(230);
    assert((await size(p)) >= Math.min(74, width / 17, height / 10), 'normal zoom ' + width);
    await snap('contract-' + width);
    if (width === 568) {
      const cdp = await p.context().newCDPSession(p);
      const start = await size(p);
      await key('fit');
      assert((await size(p)) < start / 2);
      await key('center');
      assert.equal(await size(p), start);
      await key('build');
      await exerciseEditor(p, cdp);
      await key('leaveGrid');
    }
  }
  await p.setViewportSize({ width: 956, height: 440 });
  await key('move');
  assert.deepEqual(await log(), []);
  await p.touchscreen.tap(600, 200);
  await key('resources');
  await key('resource:iron');
  await key('site:2');
  await key('mine');
  await key('collect');
  await key('systems');
  await p
    .getByRole('button', { name: /storage room/i })
    .first()
    .tap();
  await snap('contract-storage');
  await p.locator('.sheet .advanced summary').tap();
  await key('filter');
  await key('none');
  await key('allow:iron');
  await key('setFilter');
  await p.locator('.sheet .advanced summary').tap();
  await key('priority:high');
  await key('close');
  await key('build');
  await reveal(p, 'category:Industry');
  await key('partInfo:fab1');
  await snap('contract-facts');
  await key('use:fab1');
  await snap('contract-grid');
  await key('place');
  await key('undo');
  await key('redo');
  await key('apply');
  await key('newShip');
  await key('apply');
  await snap('contract-launch');
  await key('confirm');
  await key('resources');
  await key('floor:market');
  await key('good:steel');
  await snap('contract-market');
  await key('side:buy');
  await enterAmount(p, 'qty', '8');
  await enterAmount(p, 'budget', '32');
  await snap('contract-review');
  await key('submit');
  const commands = await log();
  assert.deepEqual(
    commands.map((c) => c.type),
    ['move', 'mine', 'setCollect', 'setStorage', 'setPriority', 'refit', 'buildShip', 'placeOrder'],
  );
  const add = commands.find((c) => c.type === 'refit')!;
  assert.deepEqual(
    add.modules.filter((m) => m.id === null).map((m) => m.type),
    ['fab1'],
  );
  assert.deepEqual(commands.at(-1), {
    type: 'placeOrder',
    kind: 'market',
    side: 'buy',
    good: 'steel',
    station: 0, qty: 8,
    limit: null,
    stop: null,
    maxSpend: 3200,
  });
  assert.equal(await at('submit').isEnabled(), true);
  assert.deepEqual(errors, []);
  console.log('PASS. Launcher session spy recorded', commands.map((c) => c.type).join(', '));
} finally {
  await browser.close();
  await server.close();
}
