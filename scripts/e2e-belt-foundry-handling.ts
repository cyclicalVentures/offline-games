import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { observe, tap } from './belt-foundry-input';
import { launch, site, mode, solo } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';
import { film } from './belt-foundry-film';
assert.notEqual(mode, 'contract');
assert(process.env.BELT_FILM);
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site(),
  browser = await engine.launch();
const p = await browser.newPage({
  viewport: { width: 956, height: 440 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
});
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
const key = (k: string) => tap(p, k);
const errors: string[] = [];
try {
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  if (mode === 'production') await p.context().setOffline(true);
  else await observe(p);
  await solo(p);
  await viewport(p, cdp, 956, 440, 62, 0);
  await key('center');
  await film(p, 'startup', 4);
  await key('menu');
  await key('pause');
  await key('close');
  await p.waitForTimeout(550);
  const scene = () =>
    p.locator('canvas[data-surface=map]').evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const paused = await scene();
  await p.waitForTimeout(800);
  assert((await scene()) === paused, 'The paused world must hold exactly still');
  console.log('PASS paused pixel comparison');
  await key('menu');
  await key('resume');
  for (const [i, g] of ['steel', 'wire', 'polymer', 'wafer'].entries()) {
    await key('center');
    if (i === 2) await key('in');
    if (i === 3) await key('out');
    await key('cargo');
    await key('jettison');
    await p.locator('[name=discardKind]').selectOption(g);
    await p.locator('[name=discard]').fill(String(i === 2 ? 2 : 5));
    p.once('dialog', (d) => d.accept());
    await key('releaseCargo');
    await key('collect');
    await film(p, g, 10);
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name(), mode);
} finally {
  await browser.close();
  await server.close();
}
