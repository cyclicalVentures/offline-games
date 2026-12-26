/** Build a second ship offline using the part list's own shortage links.
 * No imported model, injected session or observation of private game state. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { film } from './belt-foundry-film';
import { action, choose, tap } from './belt-foundry-input';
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
/** Buys what the first button on the list of parts offers, at the depot. */
async function buy() {
  const [, good, n] = (await shortage.first().getAttribute('data-do'))!.split(':');
  await shortage.first().tap();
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
  // It comes back to the panel it was opened from.
  await key('leaveMarket');
  await sheet.locator('h2').filter({ hasText: /parts|Construction/ }).waitFor();
  return [good, +n] as const;
}
const core = sheet.locator('[data-part=core]');
/** Needed, available, owned and missing of each part, for every table on the sheet. */
const tables = () =>
  sheet.locator('.materials').evaluateAll((list) =>
    list.map((t) =>
      Object.fromEntries(
        [...t.querySelectorAll('tbody tr')].map((r) => {
          const [name, ...cells] = [...r.children].map((c) => c.textContent!);
          return [name.toLowerCase(), cells.map(Number)];
        }),
      ),
    ),
  );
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
  // Not in reach, so this does not go on to a place for it. It says what the core lacks, and what the whole ship takes.
  await key('apply');
  await core.filter({ hasText: 'Not yet' }).waitFor();
  await shortage.first().waitFor();
  await snap('missing');
  const needs = await tables();
  assert.equal(needs.length, 2);
  console.log('Core', needs[0], 'Whole ship', needs[1]);
  const cost = (t: number) => Object.fromEntries(Object.entries(needs[t]).map(([good, [n]]) => [good, n]));
  assert(cost(0).steel < cost(1).steel);
  // Only what the core lacks. Everything else can wait.
  const bought = new Map<string, number>();
  for (const [good, [, , , missing]] of Object.entries(needs[0])) {
    if (!missing) continue;
    const [what, n] = await buy();
    assert.deepEqual([what, n], [good, missing]);
    bought.set(good, n);
  }
  assert(bought.size > 0);
  console.log('Bought through the draft', Object.fromEntries(bought));
  await snap('owned');
  // The depot is close, so its goods are in reach of bots as well.
  await core.filter({ hasText: /Ready/ }).waitFor({ timeout: 150000 });
  const now = await tables();
  for (const [good, [need, available, owned, missing]] of Object.entries(now[0]))
    assert(need <= available && available <= owned && missing === 0, good);
  const later = Object.values(now[1]).reduce((sum, [, , , missing]) => sum + missing, 0);
  // The steel of the beginning is enough for the whole small ship, so mostly nothing is left to buy.
  await snap('available');
  await key('close');
  await key('leaveGrid');
  if (await action(p, 'stop').isVisible()) await key('stop');
  await key('newShip');
  await key('apply');
  if (later) await p.locator('.orders').filter({ hasText: later + ' parts can come later' }).waitFor();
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
  await core.filter({ hasText: /\d+ rooms to go/ }).waitFor();
  await sheet.filter({ hasText: 'All its parts are set aside' }).waitFor();
  await snap('building');
  await key('close');
  // They are spoken for. Another ship needs its own.
  await key('newShip');
  await p.locator('.drawing output').filter({ hasText: /To place it, bots still need/ }).waitFor();
  await key('leaveGrid');
  await key('out');
  await key('out');
  await key('out');
  await snap('both');
  // The core is done, and the ship is there. What is still missing for the rest is bought now.
  await p.locator('.systems').filter({ hasNotText: 'Foundation' }).waitFor({ timeout: 150000 });
  await key('construction');
  assert.equal(await core.count(), 0);
  const rest = new Map<string, number>();
  while (await shortage.count()) rest.set(...(await buy()));
  assert.equal([...rest.values()].reduce((a, b) => a + b, 0), later);
  await snap('rest');
  await key('close');
  // The depot is within reach here, so bots go and get it.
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
  await choose(p, 'peer', 1);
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
