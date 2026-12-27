/** Real beam hits and private host views while editing a broken draft. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import type { GameMode } from '../src/games/belt-foundry/shared';
import { launch, shot, site } from './belt-foundry-play';
import { tap } from './belt-foundry-input';

const server = await site('dev');
const errors: string[] = [];

async function play(p: Page, mode: GameMode, seat: number, name: string) {
  await launch(p, server.resolvedUrls!.local[0], errors);
  await p.evaluate(async ({ path, mode, seat }) => {
    window.fight = await (await import(path)).mount(mode, seat);
  }, { path: '/tests/belt-foundry/alert-phone.ts', mode, seat });
  await p.addStyleTag({ content: '.bf .console { --safe-top: 12px; --leftPad: 40px; --rightPad: 40px; }' });
  const warning = p.locator('.attack-warning:not(:empty)');
  const go = warning.locator('button');
  const editor = p.locator('.workshop');
  const verify = async () => {
    assert.equal(await warning.count(), 1);
    assert.match(await warning.innerText(), /Romik & Co/);
    assert(await go.evaluate(b => {
      const r = b.getBoundingClientRect();
      return r.y >= 12 && r.right <= innerWidth - 39 && r.height >= 36 &&
        b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }));
  };
  const pieces = () => p.evaluate(() => window.fight.pieces());
  const id = await p.evaluate(() => window.fight.selected());
  await tap(p, 'build');
  await p.evaluate(() => window.fight.selectCommand());
  await tap(p, 'erase');
  const draft = await pieces();
  assert(!draft.some(m => m.type === 'command'));
  assert(await editor.locator('[data-do=apply]').isDisabled());
  await p.evaluate(() => window.fight.fire());
  await verify();
  assert(await editor.isVisible());
  assert.match(await go.innerText(), /Go to ship/i);
  assert.equal(await p.locator('.toast').textContent(), '');
  assert(await editor.locator('header').evaluate(e => e.getBoundingClientRect().top >= 55));
  await shot(p, name + '-editor');
  const original = await go.elementHandle();
  await tap(p, 'materials');
  await p.evaluate(() => window.fight.fire());
  assert(await original!.evaluate(b => b.isConnected));
  await verify();
  await shot(p, name + '-materials');
  await go.tap();
  assert(await editor.isHidden());
  assert.equal(await p.evaluate(() => window.fight.selected()), id);
  assert.equal(await p.locator('.sheet').count(), 0);
  await tap(p, 'resources');
  await verify();
  await tap(p, 'floor:market');
  await verify();
  await shot(p, name + '-market');
  await go.tap();
  await tap(p, 'menu');
  await tap(p, 'alerts');
  assert.match(await p.locator('.sheet').innerText(), /attacked by/i);
  await go.tap();
  await tap(p, 'build');
  assert.deepEqual(await pieces(), draft);
  assert(await editor.locator('[data-do=apply]').isDisabled());
  await tap(p, 'resetPlan');
  await p.locator('.ask').waitFor();
  await verify();
  await go.tap();
  assert.equal(await p.locator('.ask').count(), 0);
  await tap(p, 'build');
  assert.deepEqual(await pieces(), draft);
  if (seat) await go.tap(); // loss on the map, after saving an unfinished draft
  await p.evaluate(() => window.fight.sink());
  await verify();
  assert.match(await warning.innerText(), /ship lost/i);
  assert.match(await go.innerText(), /show map/i);
  if (!seat) {
    assert(await editor.isVisible());
    assert(await editor.locator('[data-do=apply]').isDisabled());
    assert.deepEqual(await pieces(), draft);
    await tap(p, 'designs');
    assert.match(await p.locator('.sheet').innerText(), /Romik & Co/);
    await shot(p, name + '-loss');
  }
  await go.tap();
  const saved = await p.evaluate(() => window.fight.saved());
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].pieces, draft.map(({ type, x, y, rot }) => ({ type, x, y, rot })));
  assert.deepEqual(await p.evaluate(() => window.fight.sent()), []);
  console.log(name, mode, seat ? 'guest' : 'host', 'PASS');
}

try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      for (const [mode, seat, width, height] of [['warp', 0, 568, 320], ['colony', 1, 844, 390]] as const) {
        const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
        const name = engine.name() + '-' + width;
        try {
          await play(page, mode, seat, name);
        } catch (e) {
          await shot(page, name + '-attack-failure');
          console.error(errors);
          throw e;
        } finally {
          await page.close();
        }
      }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
