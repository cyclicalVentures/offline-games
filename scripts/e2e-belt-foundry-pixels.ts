/** Drawing invariants only. Player routes have separate launcher tests. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { site } from './belt-foundry-play';

const server = await site('dev');
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage();
      await p.goto(server.resolvedUrls!.local[0]);
      const result = await p.evaluate(async (path) => {
        const test = (await import(path)) as typeof import('../tests/belt-foundry-pixels');
        return test.pixelChecks();
      }, '/tests/belt-foundry-pixels.ts');
      console.log(engine.name(), result);
      assert.deepEqual(result.failures, []);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
