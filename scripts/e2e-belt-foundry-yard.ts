/** Build a second ship offline using the part list's own shortage links.
 * No imported model, injected session or observation of private game state. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { film } from './belt-foundry-film';
import { action, tap } from './belt-foundry-input';
import { site, launch, mode, shot, solo } from './belt-foundry-play';

assert.notEqual(mode, 'contract', 'This run requires a real host.');
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const p = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 956, height: 440 } });
const errors: string[] = [];
const key = (name: string) => tap(p, name);
const snap = (name: string) => shot(p, 'installed-' + engine.name() + '-yard-' + name);
const sheet = p.locator('.sheet');
const shortage = sheet.locator('[data-do^="short:"]');
const units = (kind: string) =>
  action(p, 'cargoItem:' + kind)
    .locator('span')
    .first();
try {
  await launch(p, server.resolvedUrls!.local[0], errors);
  if (mode === 'production') await p.context().setOffline(true);
  await solo(p);
  await key('transfer');
  await key('approach');
  await key('newShip');
  await key('materials');
  await shortage.first().waitFor();
  await snap('missing');
  const initial = await sheet.locator('.materials').innerText();
  console.log(initial);
  const orders = new Map<string, number>();
  while (await shortage.count()) {
    const [, good, n] = (await shortage.first().getAttribute('data-do'))!.split(':');
    assert(!orders.has(good), 'The first order should cover the shortage');
    const item = shortage.first();
    await item.tap();
    assert.equal(await p.locator('[name=qty]').inputValue(), n);
    await p
      .locator('.estimate')
      .filter({ hasText: 'Estimated fill ' + n + '/' + n })
      .waitFor({ timeout: 45000 });
    await key('review');
    await key('submit');
    await p
      .locator('.toast')
      .filter({ hasText: 'Filled ' + n + ' ·' })
      .waitFor();
    orders.set(good, +n);
    // It comes back to the panel it was opened from.
    await key('leaveMarket');
    await sheet.locator('.materials').waitFor();
  }
  assert(orders.size > 0);
  console.log('Bought through the draft', Object.fromEntries(orders));
  await snap('owned');
  await key('close');
  await key('leaveGrid');
  await key('transfer');
  await key('direction:receive');
  const totals = new Map<string, number>();
  for (const [g, n] of orders) {
    await key('cargoItem:' + g);
    totals.set(g, Number.parseInt(await units(g).innerText()) + n);
    await key('maximum');
    assert.equal(await p.locator('[name=amount]').inputValue(), String(n));
    await action(p, 'sendTransfer').and(p.locator(':enabled')).waitFor({ timeout: 150000 });
    await key('sendTransfer');
    await action(p, 'cargoItem:' + g)
      .locator('span')
      .last()
      .filter({ hasText: /^0 ·/ })
      .waitFor();
  }
  await snap('hauling');
  if (mode === 'production') await film(p, 'transfer', 7, 180);
  for (const [g, n] of totals)
    await units(g)
      .filter({ hasText: n + ' · 0' })
      .waitFor({ timeout: 120000 });
  await key('close');
  if (await action(p, 'stop').isVisible()) await key('stop');
  await key('newShip');
  await key('materials');
  await sheet.locator('.materials').waitFor();
  const rows = await sheet.locator('.materials tbody tr').evaluateAll((rows) =>
    rows.map((row) =>
      Array.from(row.querySelectorAll('td'))
        .slice(1)
        .map((x) => Number(x.innerText)),
    ),
  );
  assert(
    rows.length > 0 &&
      rows.every(
        ([need, available, owned, missing]) => need <= available && available <= owned && missing === 0,
      ),
  );
  await snap('available');
  await key('close');
  await key('apply');
  await snap('place');
  await key('confirm');
  const selected = action(p, 'ships').filter({ hasText: 'Courier' });
  const obstruction = p.locator('.toast').filter({ hasText: /in the way/ });
  await selected.or(obstruction).first().waitFor();
  if (await obstruction.isVisible()) {
    await snap('obstructed');
    console.log(await obstruction.innerText());
    assert(process.argv.includes('--retry-placement'), 'Expected a clear initial position');
    const r = await p.locator('[data-surface=map]').boundingBox();
    assert(r);
    await p.touchscreen.tap(r.x + r.width / 2 - r.height * 0.24, r.y + r.height / 2);
    await snap('manual');
    await key('confirm');
  }
  await selected.waitFor();
  await key('construction');
  await snap('building');
  await key('close');
  await key('out');
  await key('out');
  await key('out');
  await snap('both');
  if (mode === 'production') await film(p, 'build', 13, 180);
  await p.locator('.orders [data-do="build"]').waitFor({ timeout: 150000 });
  await key('center');
  await snap('commissioned');
  await key('systems');
  await key('bots');
  await sheet
    .locator('h2')
    .filter({ hasText: /10 bots/i })
    .waitFor();
  await snap('crew');
  await key('close');
  await key('transfer');
  await p.locator('[name=peer]').selectOption({ index: 1 });
  await key('direction:receive');
  await key('cargoItem:wafer');
  await p.locator('[name=amount]').fill('2');
  await key('sendTransfer');
  await units('wafer')
    .filter({ hasText: /^2 · 0$/ })
    .waitFor({ timeout: 45000 });
  await snap('received');
  await key('close');
  await key('center');
  await key('out');
  await key('out');
  await key('move');
  await p.touchscreen.tap(745, 160);
  await key('confirm');
  await key('ships');
  await sheet.getByRole('button', { name: /Courier · Moving/i }).waitFor({ timeout: 20000 });
  assert.match(await sheet.innerText(), /Prospector · Holding/i);
  await snap('independent');
  assert.deepEqual(errors, []);
  console.log(
    'PASS',
    engine.name(),
    'Offline depot purchases, construction, ten bots, two wafers, only Courier moving.',
  );
} catch (e) {
  await snap('failure');
  console.error((await p.locator('body').innerText()).slice(-700), errors);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
