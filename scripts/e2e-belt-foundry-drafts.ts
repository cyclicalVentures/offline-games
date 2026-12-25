/** Built game, real solo session. No fixture state, clock overrides or session injection. */
import { chromium, webkit } from 'playwright-core';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { viewport } from './belt-foundry-viewport';
const output = process.env.BELT_SHOTS;
const origin = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
if (output) await mkdir(output, { recursive: true });
async function run(engine: typeof chromium) {
  const browser = await engine.launch();
  const p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  p.setDefaultTimeout(6000);
  const name = engine.name();
  const control = (key: string) => p.locator('[data-do="' + key + '"]:not([inert] *):visible').first();
  const tap = (key: string) => control(key).tap();
  const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
  const shot = async (label: string) => {
    if (output) await p.screenshot({ path: output + '/' + name + '-' + label + '.png' });
  };
  const log = async () => console.log(name, (await p.locator('body').innerText()).slice(-600));
  const ready = async () => {
    await p.locator('[data-surface=map]>svg').first().waitFor();
    await viewport(p, cdp, 844, 390, 47);
    if (await control('skip').isVisible()) await tap('skip');
  };
  const start = async () => {
    await tap('solo');
    await tap('rivals:0');
    await p.locator('[name=seed]').fill('7');
    await tap('start');
    await ready();
  };
  const open = async () => {
    await p.locator('app-update[data-offline-ready=true]').waitFor({ state: 'attached', timeout: 18000 });
    await p.getByTestId('open-belt-foundry').tap();
  };
  const load = async (i = 0) => {
    await tap('slots');
    await tap('slot:' + i);
    await tap('resume');
    await ready();
  };
  const exit = async () => {
    await tap('menu');
    await tap('exit');
    await control('slots').waitFor();
  };
  const cash = () => p.locator('.credits').innerText();
  const bill = async (g: string) =>
    p.locator('[data-good="' + g + '"] b').evaluateAll((ns) => ns.map((n) => Number(n.textContent)));
  const columns = async (label: string) => {
    const labels = p.locator('.bill.headings span');
    assert.deepEqual(await labels.allTextContents(), ['Item', 'Needed', 'Available', 'Owned', 'Missing']);
    assert(
      await labels.evaluateAll((ns) =>
        ns.every((n) => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().width > 0),
      ),
    );
    const footer = p.locator('.confirm-bar button');
    assert(
      await footer.evaluateAll((ns) =>
        ns.every(
          (n) =>
            n.scrollWidth <= n.clientWidth + 1 &&
            n.getBoundingClientRect().bottom <= innerHeight &&
            n.getBoundingClientRect().height >= 44,
        ),
      ),
    );
    await shot(label);
  };
  const plan = () =>
    p
      .locator('[data-stage=plan]')
      .evaluateAll((ns) => ns.map((n) => n.getAttribute('data-module') + ' ' + n.getAttribute('data-cell')));
  try {
    await p.addInitScript('globalThis.__name = f => f');
    await p.goto(origin.resolvedUrls!.local[0]);
    await open();
    await start();
    await tap('page:build');
    await tap('hull');
    await p.locator('[data-do^="port:"]').filter({ hasText: 'Top' }).first().tap();
    await tap('alongside');
    await tap('rotate');
    await tap('place');
    const incomplete = await plan();
    assert.equal(incomplete.length, 1);
    const refused = async (reason: RegExp) => {
      await tap('materials');
      await p.locator('.sheet [role=alert]').filter({ hasText: reason }).first().waitFor();
      const queue = control('construct');
      assert(await queue.isDisabled());
      const box = (await queue.boundingBox())!;
      await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      assert(await queue.isDisabled());
      assert.equal(await cash(), '350');
      assert.equal(await p.locator('[data-stage=queued]').count(), 0);
    };
    await refused(/command cabin/);
    await shot('invalid');
    await tap('close');
    await tap('page:exchange');
    await control('good:iron').waitFor();
    await tap('page:map');
    await tap('page:build');
    assert.deepEqual(await plan(), incomplete);
    await exit();
    await p.reload();
    await load();
    await tap('page:build');
    assert.deepEqual(await plan(), incomplete);
    await p
      .locator('.buildbar')
      .filter({ hasText: /Needs fixes/ })
      .waitFor();
    await tap('blueprints');
    assert.equal(await p.locator('[name=blueprint]').inputValue(), '');
    await p.locator('[name=blueprint]').fill('Loose lock');
    await tap('saveSketch');
    await tap('close');
    await tap('hull');
    p.once('dialog', (d) => d.accept());
    await tap('refit');
    assert.deepEqual(await plan(), []);
    await tap('blueprints');
    await p
      .locator('[data-do^="load:"]')
      .filter({ hasText: /Loose lock/ })
      .tap();
    assert.deepEqual(await plan(), incomplete);
    await refused(/command cabin/);
    await tap('close');
    console.log(
      name,
      'unnamed invalid rotated airlock survived navigation and save/reload, named copy restored, disabled submission',
    );
    await tap('hull');
    await p.locator('[data-do^="port:"]').filter({ hasText: 'Top' }).first().tap();
    p.once('dialog', (d) => d.accept());
    await tap('starter');
    const original = await plan();
    assert(original.length > 5);
    await tap('blueprints');
    await p.locator('[name=blueprint]').fill('Port sister');
    await tap('saveSketch');
    if (await control('close').isVisible()) await tap('close');
    await tap('materials');
    assert((await p.locator('[data-do^="short:"]').count()) >= 5);
    // Traders post in waves. Wait for the actual seed-7 offers before freezing the quote.
    await p
      .locator('.part-row')
      .filter({ has: p.locator('[data-good=motor]'), hasText: /Asks cover 3.3/ })
      .waitFor({ timeout: 15000 });
    await p
      .locator('.part-row')
      .filter({ has: p.locator('[data-good=battery]'), hasText: /Asks cover 2.2/ })
      .waitFor({ timeout: 15000 });
    await shot('unpaid');
    assert.deepEqual(await bill('steel'), [32, 19, 19, 13]);
    await viewport(p, cdp, 568, 320, 0);
    await columns('tiny');
    await viewport(p, cdp, 320, 568, 0);
    await columns('portrait');
    await viewport(p, cdp, 844, 390, 47);
    await tap('reviewParts');
    await shot('shortages');
    assert(await control('confirmParts').isDisabled());
    await tap('materials');
    await tap('close');
    await tap('page:map');
    await tap('page:exchange');
    await tap('page:build');
    assert.deepEqual(await plan(), original);
    console.log(name, original.length, 'planned modules survived map + exchange');
    await exit();
    await p.reload();
    await load();
    await tap('page:build');
    await shot('reopened');
    assert.deepEqual(await plan(), original);
    assert.equal(await cash(), '350');
    await tap('hull');
    assert.match(await p.locator('[data-do^="port:"].active').innerText(), /Top/);
    await tap('close');
    await tap('blueprints');
    assert.equal(await p.locator('[name=blueprint]').inputValue(), 'Port sister');
    await p.getByText('Port sister', { exact: false }).last().waitFor();
    await tap('close');
    console.log(name, 'same port, all cells and turns, blueprint and 350 credits after reload');
    await exit();
    await start();
    await tap('cargo');
    await tap('approach');
    await tap('page:build');
    assert.deepEqual(await plan(), []);
    const capacitors = async (n: number) => {
      await p.locator('[name=group]').selectOption('Core');
      for (let i = 0; i < n; i++) {
        await tap('part:capacitor');
        await tap('place');
      }
    };
    await tap('part:corridor');
    await tap('rotate');
    await tap('place');
    await capacitors(2);
    const refit = await plan();
    assert.equal(refit.length, 3);
    await tap('part:capacitor');
    await tap('rotate');
    const grid = (await p.locator('[data-surface=builder]').boundingBox())!;
    await p.touchscreen.tap(grid.x + 29, grid.y + 30);
    const detached = await plan();
    assert.equal(detached.length, 4);
    await refused(/loose modules/);
    await shot('detached');
    await tap('close');
    await tap('page:map');
    await tap('page:exchange');
    await tap('page:build');
    assert.deepEqual(await plan(), detached);
    await tap('menu');
    await tap('save');
    await p
      .locator('.toast')
      .filter({ hasText: /Saved at/ })
      .waitFor();
    await tap('close');
    await p.reload();
    await load();
    await tap('page:build');
    assert.deepEqual(await plan(), detached);
    await refused(/loose modules/);
    await tap('close');
    await tap('fit');
    const last = (await p.locator('[data-stage=plan]').last().boundingBox())!;
    await p.touchscreen.tap(last.x + last.width / 2, last.y + last.height / 2);
    await tap('erase');
    assert.deepEqual(await plan(), refit);
    console.log(
      name,
      'disconnected 90° module survived map, exchange and forced reload. Removed just the loose part.',
    );
    await tap('materials');
    assert(await control('construct').isEnabled());
    assert.match(refit[0], /,90$/);
    assert.deepEqual(await bill('wire'), [2, 1, 1, 1]);
    await shot('bill');
    await tap('close');
    await exit();
    await load(1);
    await tap('page:build');
    assert.deepEqual(await plan(), original);
    await tap('materials');
    await tap('reviewParts');
    const included = p.locator('[data-do^="include:"][aria-pressed=true]:not([data-do="include:steel"])');
    for (const key of await included.evaluateAll((ns) => ns.map((n) => n.getAttribute('data-do')!)))
      await tap(key);
    await tap('confirmParts');
    await control('materials').filter({ hasText: 'Back to materials' }).waitFor();
    const steelResult = await p.locator('[data-fill=steel]').innerText();
    assert.match(steelResult, /Partial [1-9]\d*\/13/);
    assert(
      await p.locator('[data-fill=steel]').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + 10, r.y + r.height / 2));
      }),
    );
    await shot('partial');
    await tap('materials');
    assert.deepEqual(await plan(), original);
    const filled = Number(steelResult.match(/Partial (\d+)/)![1]);
    assert.deepEqual(await bill('steel'), [32, 19, 19 + filled, 13 - filled]);
    await shot('remote');
    console.log(name, steelResult, 'unchanged geometry, only depot ownership changed');
    if (process.argv.includes('--through-partial')) return;
    await tap('construct');
    await p.getByText('Hull #2 planned').waitFor();
    assert.deepEqual(await plan(), []);
    const switchTo = async (i: number) => {
      await tap('page:map');
      await tap('fleet');
      await tap('ship:' + i);
      await tap('page:build');
    };
    await tap('part:corridor');
    await tap('place');
    const first = await plan();
    assert.equal(first.length, 1);
    await switchTo(2);
    assert.deepEqual(await plan(), []);
    await tap('part:corridor');
    await tap('rotate');
    await tap('place');
    const second = await plan();
    assert.equal(second.length, 1);
    assert.notDeepEqual(first, second);
    await exit();
    await p.reload();
    await load();
    await tap('page:build');
    assert.deepEqual(await plan(), second);
    await switchTo(1);
    assert.deepEqual(await plan(), first);
    await switchTo(2);
    assert.deepEqual(await plan(), second);
    console.log(name, 'two parents isolated, latest parent restored, no resubmitted drawing');
    await exit();
    await load(1);
    await tap('page:build');
    assert.deepEqual(await plan(), refit);
    await tap('materials');
    await tap('close');
    await tap('page:map');
    await tap('cargo');
    await p.getByText('In bot range', { exact: true }).waitFor({ timeout: 60000 });
    await shot('near');
    await tap('close');
    await tap('page:build');
    await tap('materials');
    await p
      .locator('.sheet small')
      .filter({ hasText: /Asks cover 2.2/ })
      .waitFor({ timeout: 10000 });
    await shot('prices');
    await tap('reviewParts');
    await shot('review');
    assert.equal(await cash(), '350');
    assert.equal(await p.locator('[data-do^="include:"]').count(), 2);
    await tap('include:battery');
    await tap('materials');
    assert.equal(await cash(), '350');
    await tap('close');
    await tap('page:map');
    await tap('page:exchange');
    assert.equal(await cash(), '350');
    await tap('good:wire');
    await tap('side:buy');
    await p.locator('[name=qty]').fill('1');
    await p.locator('[name=price]').fill('7');
    await tap('review');
    await tap('submit');
    await p
      .locator('.toast')
      .filter({ hasText: /Filled 1/ })
      .waitFor();
    await tap('page:build');
    assert.deepEqual(await plan(), refit);
    assert.equal(await p.locator('[data-stage=queued]').count(), 0);
    await tap('materials');
    assert.deepEqual(await bill('wire'), [2, 2, 2, 0]);
    await shot('updated');
    await tap('reviewParts');
    assert.equal(await p.locator('[data-do^="include:"]').count(), 1);
    assert.equal(await control('include:wire').count(), 0);
    console.log(name, 'unnamed 90° draft exact after cancel and wire purchase, wire [2,1,1,1] → [2,2,2,0]');
    assert(await control('confirmParts').isEnabled());
    await tap('confirmParts');
    await control('materials').filter({ hasText: 'Back to materials' }).waitFor();
    await shot('receipts');
    const paid = await cash();
    assert.notEqual(paid, '350');
    const fill = (g: string) => p.locator('[data-fill="' + g + '"]');
    assert.match(await fill('battery').innerText(), /Filled 2.2/);
    assert.equal(await fill('wire').count(), 0);
    await tap('materials');
    assert.equal(await control('reviewParts').count(), 0);
    assert.equal(await p.locator('[data-do^="short:"]').count(), 0);
    assert.deepEqual(await plan(), refit);
    await shot('owned');
    await tap('close');
    const cargo = async (g: string, re: RegExp) =>
      control('cargoItem:' + g)
        .filter({ hasText: re })
        .waitFor();
    await tap('page:map');
    await tap('cargo');
    await cargo('battery', /2 · 2 · 0/);
    await cargo('wire', /1 · 1 · 0/);
    await shot('depot');
    await tap('close');
    await tap('page:build');
    await tap('materials');
    await tap('construct');
    const queued = p.locator('[data-stage=queued]');
    await queued.first().waitFor();
    assert.deepEqual(await plan(), []);
    await shot('queued');
    await tap('materials');
    await shot('active');
    await tap('close');
    await exit();
    await p.reload();
    await load();
    await tap('page:build');
    assert.deepEqual(await plan(), []);
    console.log(name, await queued.count(), 'queued after reload');
    await queued.first().waitFor({ state: 'detached', timeout: 100000 });
    assert.equal(await p.locator('[data-stage=installed][data-module=capacitor]').count(), 2);
    await shot('installed');
    await tap('page:map');
    await tap('cargo');
    await cargo('battery', /0 · 0 · 0/);
    await cargo('wire', /0 · 0 · 0/);
    await cargo('steel', /16 · 0 · 0/);
    assert.equal(await cash(), paid);
    await shot('used');
    console.log(name, 'real direct construction used 3 steel, 4 batteries and 2 wire with', paid, 'cr left');
    await tap('close');
    await tap('portfolio');
    await shot('orders');
    assert.equal(await p.locator('.sheet .rule').filter({ hasText: /Buy ·/ }).count(), 2);
  } catch (e) {
    await log();
    await shot('failure');
    throw e;
  } finally {
    await browser.close();
  }
}
try {
  await Promise.all((process.argv.includes('--quick') ? [chromium] : [chromium, webkit]).map(run));
} finally {
  await origin.close();
}
