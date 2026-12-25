/** Real save/restore, invalid local drafts, physical refits and a staged second hull. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { site, launch, mode, solo, shot } from './belt-foundry-play';
import { action, drag, exerciseEditor, grid, observe, pieces, tap, reveal } from './belt-foundry-input';
assert.equal(mode, 'dev', 'Draft geometry inspection needs the real Vite session');
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const context = await browser.newContext({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 956, height: 440 },
  serviceWorkers: 'block',
});
let p!: Page;
const key = (k: string) => tap(p, k);
const boot = async () => {
  p = await context.newPage();
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  p.on('dialog', (dialog) => dialog.accept());
};
const sweep = async (ax: number, ay: number, bx: number, by: number) => {
  const a = await grid(p, ax, ay),
    b = await grid(p, bx, by);
  if (engine === chromium) {
    const cdp = await context.newCDPSession(p);
    await drag(cdp, a, b);
    await cdp.detach();
  } else {
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 10 });
    await p.mouse.up();
  }
};
const state = () => p.evaluate(() => window.watchBelt.ship!);
const snap = (scene: string) => shot(p, engine.name() + '-edit-' + scene);
try {
  await boot();
  await solo(p);
  const original = await state();
  await key('build');
  if (engine === chromium) await exerciseEditor(p, await context.newCDPSession(p));
  const baseline = await pieces(p);
  await sweep(-2, 1, -4, 1);
  await key('rotate');
  const invalid = await pieces(p);
  assert(await action(p, 'apply').isDisabled());
  assert.match(await p.locator('.drawing output').innerText(), /overlap/i);
  await snap('invalid');
  await key('leaveGrid');
  await key('menu');
  await key('exit');
  await action(p, 'slots').waitFor();
  await p.close();
  await boot();
  await key('slots');
  await key('slot:0');
  await key('resume');
  await p.locator('.sheet').waitFor({ state: 'hidden' });
  assert.deepEqual((await state()).cargo.stock, original.cargo.stock);
  await key('build');
  assert.deepEqual(await pieces(p), invalid);
  assert(await action(p, 'apply').isDisabled());
  await key('materials');
  await key('resetPlan');
  assert.deepEqual(await pieces(p), baseline);
  // Rotating a square reactor is a free refit that must keep ID and location.
  await sweep(-4, 1, -4, 1);
  await key('rotate');
  const edited = await pieces(p);
  const reactor = edited.find((m) => m.type === 'reactor')!;
  assert.equal(reactor.rot, 1);
  await key('apply');
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  await p.waitForFunction((id) => window.watchBelt.ship?.modules[id].rot === 1, reactor.id!);
  assert.deepEqual((await state()).cargo.stock, original.cargo.stock);
  await key('build');
  for (const k of ['fab3', 'fab1']) {
    if (k === 'fab3') await reveal(p, 'category:Industry');
    await key('partInfo:' + k);
    for (const col of ['Needed', 'Available', 'Owned', 'Missing'])
      await p.getByRole('columnheader', { name: col }).waitFor();
    await key('use:' + k);
    await key('place');
  }
  await snap('mixed');
  await key('apply');
  await p.waitForFunction(() => Object.keys(window.watchBelt.ship!.ghosts).length === 1);
  const staged = await state();
  assert.equal(Object.values(staged.ghosts)[0].type, 'fab3');
  assert(Object.values(staged.modules).some((m) => m.type === 'fab1'));
  await key('construction');
  await snap('awaiting');
  await key('build');
  const pending = (await pieces(p)).find((m) => m.type === 'fab3')!;
  assert.equal(pending.id, +Object.keys(staged.ghosts)[0]);
  await sweep(-4, 1, -4, 1);
  await key('rotate');
  await key('apply');
  await p.waitForFunction((id) => window.watchBelt.ship?.modules[id].rot === 2, reactor.id!);
  assert.deepEqual((await state()).ghosts, staged.ghosts);
  await key('construction');
  await key('cancelRefit');
  await p.waitForFunction(() => !Object.keys(window.watchBelt.ship!.ghosts).length);
  await key('newShip');
  await key('apply');
  await snap('position');
  await key('confirm');
  await p.waitForFunction(() => Object.values(window.watchBelt.view.ships).filter((s) => s.own).length === 2);
  await key('ships');
  await p
    .getByRole('button', { name: /Courier/ })
    .first()
    .tap();
  await snap('courier');
  await key('transfer');
  const select = p.locator('select[name=peer]');
  assert.equal(await select.locator('option').count(), 2);
  await select.selectOption({ index: 1 });
  await snap('between-ships');
  await key('close');
  await p.waitForFunction(
    () => Object.values(window.watchBelt.view.bots).some((b) => b.task === 'build' && b.carrying),
    undefined,
    { timeout: 30000 },
  );
  await snap('carrying');
  assert.deepEqual(errors, []);
  console.log(
    'PASS',
    engine.name(),
    'invalid rotated draft restored, free move kept ID, mixed instant and pending rooms, second hull and construction bot',
  );
} catch (e) {
  if (p && !p.isClosed()) {
    await snap('failure');
    console.error(errors, (await p.locator('body').innerText()).slice(-580));
  }
  throw e;
} finally {
  await browser.close();
  await server.close();
}
