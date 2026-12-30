/** Goes through the parts list of the builder like through a file tree, with
 * touches, and looks at the arc of every gun and shield before it is placed.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES, buildableIn } from '../src/games/belt-foundry/shared';
import { folders, pathTo } from '../src/games/belt-foundry/ui/tree';
import { action, grid, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';

assert.equal(mode, 'dev');
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const isOpen = (p: Page, key: string) => action(p, key).getAttribute('aria-expanded');

/** Every button a finger can reach is large enough, inside the list, and no text is cut off. */
async function check(p: Page, name: string) {
  const issues = await p.evaluate(() => {
    const bad: string[] = [];
    const list = document.querySelector<HTMLElement>('.drydock aside')!;
    const side = list.getBoundingClientRect();
    if (list.scrollWidth > list.clientWidth + 1) bad.push('list scrolls sideways');
    for (const e of list.querySelectorAll<HTMLElement>('button')) {
      const r = e.getBoundingClientRect();
      if (r.width < 43.9 || r.height < 43.9) bad.push(e.dataset.do + ' ' + Math.floor(r.width) + '×' + Math.floor(r.height));
      if (r.left < side.left - 1 || r.right > side.right + 1) bad.push(e.dataset.do + ' outside');
      for (const t of [e, ...e.querySelectorAll<HTMLElement>('span,small')]) {
        const b = t.getBoundingClientRect();
        if (b.width && (b.right > r.right + 1 || b.bottom > r.bottom + 1 || t.scrollWidth > t.clientWidth + 2) && getComputedStyle(t).display !== 'inline')
          bad.push(e.dataset.do + ' text cut: ' + t.textContent!.trim().slice(0, 30));
      }
    }
    return [...new Set(bad)];
  });
  if (issues.length) errors.push(name + ': ' + issues.join(', '));
}
try {
  for (const [width, height] of [
    [844, 390],
    [568, 320],
    [667, 375],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const p = await context.newPage();
    const name = (n: string) => `${width}-${n}-${engine.name()}`;
    await launch(p, server.resolvedUrls!.local[0], errors);
    await solo(p, 7, 0);
    await observe(p);
    await tap(p, 'build');
    await action(p, 'category:Combat').waitFor();
    await shot(p, name('closed'));
    // Everything starts closed, and the closed list is one row for each category.
    assert.equal(await p.locator('.tree [data-part]').count(), 0);
    assert.equal(await p.locator('.tree .branch').count(), folders.length);

    await reveal(p, 'category:Combat');
    for (const f of ['family:Cannons', 'family:Beams', 'family:Shields']) {
      assert.equal(await isOpen(p, f), 'false');
      await reveal(p, f);
      assert.equal(await isOpen(p, f), 'true');
    }
    assert.deepEqual(
      await p.locator('.tree [data-part]').evaluateAll((all) => all.map((e) => e.getAttribute('data-part'))),
      ['cannon', 'heavyCannon', 'beam', 'heavyBeam', 'shield', 'heavyShield', 'interceptor'],
    );
    await check(p, name('combat'));
    await shot(p, name('combat'));

    // One closed folder does not touch the others.
    await tap(p, 'family:Beams');
    assert.equal(await isOpen(p, 'family:Beams'), 'false');
    assert.equal(await isOpen(p, 'family:Cannons'), 'true');
    assert.equal(await p.locator('.tree [data-part=beam]').count(), 0);
    await reveal(p, 'family:Beams');

    const before = await pieces(p);
    for (const t of ['cannon', 'heavyCannon', 'beam', 'heavyBeam', 'shield', 'heavyShield'] as const) {
      await tap(p, 'part:' + t);
      await action(p, 'clearTool').waitFor();
      assert.match(await p.locator('.drydock footer').innerText(), new RegExp(MODULES[t].name.slice(0, 8)));
      await shot(p, name(t));
      await tap(p, 'clearTool');
    }
    // Out of the list onto the grid in one go, with a mouse. The touch version is in `exerciseEditor`.
    const from = await middle(action(p, 'part:interceptor'));
    const to = await grid(p, -5, -3);
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await p.mouse.move(to.x, to.y, { steps: 4 });
    await p.mouse.up();
    assert.deepEqual((await pieces(p)).slice(before.length), [{ type: 'interceptor', rot: 0, x: -5, y: -3 }], 'dragged out once');
    await tap(p, 'undo');
    // Narrow screens fold the parts list after placing a room.
    if (await p.locator('.drydock.folded').count()) await tap(p, 'fold');
    await tap(p, 'partInfo:heavyCannon');
    await action(p, 'use:heavyCannon').waitFor();
    await shot(p, name('about'));
    const about = await p.locator('.sheet').innerText();
    for (const text of ['55 cells', '225°', '2 operators', '3 steel a shot']) assert(about.includes(text), text + ' in ' + about);
    await tap(p, 'close');
    assert.deepEqual(await pieces(p), before, 'looking changes nothing');

    // The folders are still open after leaving the builder.
    await tap(p, 'leaveGrid');
    await tap(p, 'build');
    assert.equal(await isOpen(p, 'family:Cannons'), 'true');
    // Every part can be reached through its folders.
    for (const f of folders) await reveal(p, f.key);
    for (const t of buildableIn('warp')) {
      for (const key of pathTo(t)) await reveal(p, key);
      assert(await action(p, 'part:' + t).isVisible(), MODULES[t].name);
    }
    await check(p, name('all open'));
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
