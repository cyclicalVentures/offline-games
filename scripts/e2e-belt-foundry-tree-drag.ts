/** Raw first taps after list drags. No locator retries or synthetic clicks.
 * Exercise the builder with no vibration support on either engine. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { above, action, grid, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, shot, site, solo } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

const errors: string[] = [];
const server = await site('dev');

async function check(p: Page, name: string) {
  await p.addInitScript(() => Object.defineProperty(navigator, 'vibrate', { value: undefined }));
  await launch(p, server.resolvedUrls!.local[0], errors);
  await observe(p);
  await solo(p);
  await tap(p, 'build');
  assert.equal(await p.evaluate(() => typeof navigator.vibrate), 'undefined');
  await reveal(p, 'category:Structure', 'category:Bots');
  for (let n = 0; n < 3; n++) await tap(p, 'outGrid');
  const hand = await fingers(p);
  const base = await pieces(p);
  const cell = (x: number, y = -6) => grid(p, x, y);
  const history = () => p.evaluate(() => window.watchBelt.history);
  const clear = async () => {
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
  };
  const events = await p.evaluateHandle(() => {
    const log: string[] = [];
    for (const type of ['pointerdown', 'pointerup', 'click'])
      document.addEventListener(type, e => {
        if ((e.target as Element).closest('[data-do=undo]')) log.push(e.type);
      }, true);
    return log;
  });
  async function undo(step: string) {
    const [before] = await history();
    const button = await middle(action(p, 'undo', '.drydock footer'));
    await p.touchscreen.tap(button.x, button.y);
    await p.waitForTimeout(250);
    const after = await history();
    const log = await events.evaluate(list => list.splice(0));
    console.log(name, step, log, 'history', after);
    assert.deepEqual(log, ['pointerdown', 'pointerup', 'click']);
    assert.deepEqual(after, [before - 1, 1]);
  }

  // Releasing a fast drag can start a native fling on the parts list.
  // The very next tap lands on a completely separate control.
  const corridor = action(p, 'part:corridor');
  for (let n = 1; n <= 3; n++) {
    await hand.drag(await middle(corridor), await above(p, 'corridor', 0, -6));
    assert.equal((await pieces(p)).length, base.length + 1);
    await undo('tree drag ' + n);
    assert.deepEqual(await pieces(p), base);
  }

  // This row is clear of the starter ship and its engine exhaust.
  await clear();
  await tap(p, 'part:quarters');
  await hand.paint(await cell(-5), await cell(1));
  assert.equal((await pieces(p)).length, base.length + 4);
  await shot(p, name + '-quarters');
  await undo('quarters');
  await clear();
  await tap(p, 'part:corridor');
  await hand.paint(await cell(-5), await cell(0));
  const painted = await pieces(p);
  assert.equal(painted.length, base.length + 6);
  await clear();
  await tap(p, 'select');
  await hand.drag(await cell(-5));
  await hand.drag(await cell(-4));
  const selected = () => p.locator('.drydock footer .grow').innerText();
  assert.equal(await selected(), '2 selected');
  await hand.drag(await cell(-5), await cell(-5, -9));
  assert.equal((await pieces(p)).slice(base.length).filter(m => m.y === -9).length, 2);
  await shot(p, name + '-moved');
  await undo('selection');
  assert.deepEqual(await pieces(p), painted);
  assert.equal(await selected(), '2 selected');
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
      await check(p, engine.name());
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
