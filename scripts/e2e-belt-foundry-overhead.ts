/** Matched player camera taps through the real library. No state injection. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { tap, drag, pinch, reveal } from './belt-foundry-input';
import { site, launch, mode, shot, solo } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';
assert.notEqual(mode, 'contract');
assert(process.env.BELT_SHOTS);
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site();
const browser = await engine.launch();
const errors: string[] = [];
try {
  const p = await browser.newPage({
    viewport: { width: 956, height: 440 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: mode === 'production' ? 'allow' : 'block',
  });
  const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
  const key = (k: string) => tap(p, k);
  const snap = async (k: string) => {
    await p.waitForTimeout(200);
    await shot(p, engine.name() + '-' + k);
  };
  const pan = async (x: number, y: number) => {
    if (cdp) await drag(cdp, { x: 370, y: 185 }, { x: 370 + x, y: 185 + y });
    else {
      await p.mouse.move(370, 185);
      await p.mouse.down();
      await p.mouse.move(370 + x, 185 + y, { steps: 10 });
      await p.mouse.up();
    }
  };
  const iron = async () => {
    await key('find');
    await p
      .locator('[data-do^="site:"]')
      .filter({ hasText: /Iron ore/ })
      .first()
      .tap();
  };
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  if (mode === 'production') await p.context().setOffline(true);
  await solo(p, 7, 1);
  await viewport(p, cdp, 956, 440, 62, 0);
  await p.waitForTimeout(3000);
  await key('menu');
  await key('pause');
  await key('close');
  await key('center');
  await snap('hull');
  await iron();
  await key('close');
  await snap('far');
  await key('in');
  await key('in');
  await snap('middle');
  await pan(198, -48);
  await snap('near');
  await key('in');
  await key('in');
  await snap('detail');
  await key('fit');
  for (let i = 0; i < 7; i++) await key('in');
  await snap('depot');
  await key('menu');
  await key('resume');
  await iron();
  await key('mine');
  await p
    .locator('.orders .systems')
    .filter({ hasText: /Mining/i })
    .waitFor({ timeout: 100000 });
  await snap('mining');
  await p.waitForTimeout(5500);
  await snap('cut');
  await p.waitForTimeout(7000);
  await snap('carved');
  await key('cargo');
  await snap('cargo');
  await key('close');
  await key('build');
  await reveal(p, 'category:Storage');
  await snap('builder');
  await key('leaveGrid');
  await viewport(p, cdp, 568, 320, 24, 0);
  await iron();
  await key('close');
  if (cdp) await pinch(cdp, { x: 280, y: 125 });
  await snap('narrow');
  assert.deepEqual(errors, []);
  console.log('PASS overhead launcher, ore, mining, cargo, builder and mobile', engine.name(), mode);
} finally {
  await browser.close();
  await server.close();
}
