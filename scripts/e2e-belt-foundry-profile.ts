/** Live launcher diagnostics, including simulation and layout work on the browser thread.
 * Count frames with at least one canvas submission. This does not time the GPU. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { site, launch, mode, solo } from './belt-foundry-play';
import { observe, tap } from './belt-foundry-input';
import { MAX_RIVALS } from '../src/games/belt-foundry/shared';
assert.equal(mode, 'dev');
const server = await site();
try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: Number(process.env.DPR || 2),
        viewport: { width: 956, height: 440 },
        serviceWorkers: 'block',
      });
      const errors: string[] = [];
      await launch(page, server.resolvedUrls!.local[0], errors);
      await observe(page);
      await solo(page, 7, MAX_RIVALS);
      await page.waitForFunction(() => window.watchBelt.view.tick > 12);
      for (const key of ['center', 'in', 'fit']) {
        await tap(page, key);
        const result = await page.evaluate(() => window.watchBelt.profile(5000));
        console.log(engine.name(), key, JSON.stringify(result));
        assert.equal(result.corps, 1 + MAX_RIVALS);
        assert(result.ticksPerSecond > 0 && result.framesPerSecond > 0);
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
