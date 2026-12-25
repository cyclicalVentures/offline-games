/** Only this test server replaces the net entry with a typed session spy. */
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
  await key('solo');
  await key('rivals:1');
  await key('start');
  await key('skip');
  await key('move');
  await p.touchscreen.tap(415, 133);
  await key('find');
  await key('site:a0');
  await key('mine');
  await key('depot');
  await key('approach');
  await key('cargo');
  await key('cargoItem:iron');
  await key('transfer');
  await key('close');
  await key('jobs');
  await key('job:energy');
  await key('priority:8');
  await key('close');
  await key('page:build');
  await key('part:corridor');
  await key('place');
  await key('materials');
  await key('construct');
  await key('page:exchange');
  await key('good:steel');
  await key('side:buy');
  await p.locator('[name=price]').fill('10.05');
  await key('review');
  assert.ok(!(await log()).some((c) => c.type === 'placeOrder'));
  await key('submit');
  await p.getByText('Not enough free credits.').waitFor();
  const commands = await log();
  assert.deepEqual(
    commands.map((c) => c.type),
    ['move', 'mine', 'visitDepot', 'transfer', 'setTaskPriority', 'build', 'placeOrder'],
  );
  assert.deepEqual(commands[3], { type: 'transfer', ship: 1, with: 'depot', load: {}, unload: { iron: 1 } });
  assert.deepEqual(commands[6], {
    type: 'placeOrder',
    good: 'steel',
    qty: 1,
    kind: 'market',
    limit: 1005,
    maxSpend: 1005,
    stop: null,
    side: 'buy',
  });
  await key('page:map');
  await key('fleet');
  await key('ship:2');
  await key('fleet');
  await p.locator('[name="detail.2.name"]').fill('Pioneer');
  await key('rename');
  await key('dock:1');
  await key('fleet');
  await key('follow:1');
  await key('cargo');
  await key('cargoItem:iron');
  await p.locator('[name="detail.2.iron.min"]').fill('3');
  await p.locator('[name="detail.2.iron.max"]').fill('6');
  await key('rule');
  await key('close');
  await key('fleet');
  await key('group:1');
  await key('group:2');
  await key('formation');
  await p.mouse.move(300, 200);
  await p.mouse.down();
  await p.mouse.move(475, 200, { steps: 5 });
  assert.equal(await p.locator('[data-ghost]').count(), 2);
  await p.mouse.up();
  await key('portfolio');
  await key('cancel:1');
  const more = (await log()).slice(7);
  assert.deepEqual(more.slice(0, 4), [
    { type: 'rename', ship: 2, name: 'Pioneer' },
    { type: 'dock', ship: 2, target: 1, queue: false },
    { type: 'follow', ship: 2, target: 1 },
    { type: 'setStockRule', ship: 2, good: 'iron', min: 3, max: 6 },
  ]);
  const group = more[4];
  assert.ok(group.type === 'move' && !group.queue);
  assert.deepEqual(
    group.moves.map((m) => m.ship),
    [1, 2],
  );
  assert.ok(group.moves[0].x < group.moves[1].x);
  assert.deepEqual(more[5], { type: 'cancelOrder', order: 1 });
  await key('close');
  await key('menu');
  await key('pause');
  await key('resume');
  await key('menu');
  await key('exit');
  await p.locator('.bf .home').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Launcher, thirteen typed intents, explicit order confirmation, refusal, pause, resume and exit passed.',
  );
} finally {
  await browser.close();
  await server.close();
}
