/** Only this test server replaces the net entry with a typed session spy. */
import { observe, size, exerciseEditor } from './belt-foundry-input';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import type { Command } from '../src/games/belt-foundry/shared';

const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  plugins: [
    {
      name: 'belt-session-spy',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/belt-foundry/ui/launcher.ts'))
          return code.replace('../net/index.ts', '../../../../tests/belt-foundry-ui-session.ts');
      },
    },
  ],
});
await server.listen();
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
    [390, 844],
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
  await p.touchscreen.tap(600, 200);
  assert.deepEqual(await log(), []);
  await key('confirm');
  await key('find');
  await key('site:2');
  await key('mine');
  await key('collect');
  await key('systems');
  await p
    .getByRole('button', { name: /Storage room/ })
    .first()
    .tap();
  await snap('contract-storage');
  await key('filter');
  await key('none');
  await key('allow:iron');
  await key('setFilter');
  await key('priority:high');
  await key('close');
  await key('build');
  await key('category:Industry');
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
  await key('exchange');
  await key('good:steel');
  await snap('contract-market');
  await key('side:buy');
  await p.locator('[name=qty]').fill('8');
  await p.locator('[name=budget]').fill('32');
  await key('review');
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
    qty: 8,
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
