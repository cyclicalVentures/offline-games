/** Exercise the real setup screen, one browser and one page at a time. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { home, openBelt, tap } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';

const server = await site('dev');
const errors: string[] = [];
try {
  for (const [engine, width, height] of [[chromium, 1280, 800], [chromium, 568, 320], [webkit, 844, 390]] as const) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: width < 1000, serviceWorkers: 'block' });
      p.setDefaultTimeout(30000);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.addInitScript('globalThis.__name = f => f');
      await home(p, server.resolvedUrls!.local[0], 'Ada');
      await openBelt(p, 'solo');
      const panel = p.locator('.rival-levels');
      const expand = async () => {
        if (!(await panel.evaluate((el) => el.hasAttribute('open')))) await panel.locator('summary').tap();
        await panel.locator('button').first().waitFor();
      };
      const selected = () => panel.locator('button[aria-pressed=true]').allTextContents();
      await tap(p, 'rivals:4');
      await expand();
      assert.deepEqual(await selected(), Array(4).fill('Standard'));
      await tap(p, 'difficulty:0:relaxed');
      await tap(p, 'difficulty:3:relaxed');
      const mixed = ['Relaxed', 'Standard', 'Standard', 'Relaxed'];
      assert.deepEqual(await selected(), mixed);
      assert.equal(await panel.locator('summary strong').innerText(), 'Mixed');
      await p.evaluate(() => document.fonts.ready.then(() => true));
      const sizes = await panel.locator('button').evaluateAll((buttons) =>
        buttons.map((b) => ({ width: b.clientWidth, text: b.scrollWidth, height: (b as HTMLElement).offsetHeight })));
      if (sizes.length !== 8 || sizes.some((b) => b.width < b.text || b.height < 44))
        errors.push(engine.name() + ' ' + width + ' ' + JSON.stringify(sizes));
      if (await panel.evaluate((el) => el.clientWidth < el.scrollWidth)) errors.push('Panel overflow at ' + width);
      await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await shot(p, 'rivals-' + engine.name() + '-' + width);
      await tap(p, 'rivals:0');
      assert.equal(await panel.count(), 0);
      await tap(p, 'rivals:4');
      await tap(p, 'mode:colony');
      await expand();
      assert.deepEqual(await selected(), Array(4).fill('Standard'));
      await tap(p, 'difficulty:1:relaxed');
      await tap(p, 'back');
      await p.locator('.bf .home').waitFor();
      await p.locator('.lib-back').tap();
      await p.locator('.lib-lobby').waitFor();
      await p.reload();
      await openBelt(p, 'host');
      await tap(p, 'rivals:4');
      await expand();
      assert.deepEqual(await selected(), mixed);
      await tap(p, 'mode:colony');
      await expand();
      assert.deepEqual(await selected(), ['Standard', 'Relaxed', 'Standard', 'Standard']);
      console.log(engine.name(), width, height, 'passed');
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
