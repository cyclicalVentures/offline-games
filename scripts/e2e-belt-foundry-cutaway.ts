/** Matched cutaway views through the library, in both the archived and current builds.
 * Only player actions. Identical seed, centering, zoom taps, cutouts and DPR.
 * BELT_DIST=<static tree> BELT_SHOTS=<output> tsx scripts/e2e-belt-foundry-cutaway.ts --production */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { tap, reveal } from './belt-foundry-input';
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
  const key = (k: string) => tap(p, k);
  const snap = async (k: string) => {
    await p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    await shot(p, engine.name() + '-' + k);
  };
  await launch(p, server.resolvedUrls!.local[0], errors, true);
  if (mode === 'production') await p.context().setOffline(true);
  await snap('title');
  if (process.argv.includes('--fonts')) {
    await p.setViewportSize({ width: 568, height: 320 });
    await snap('narrow-title');
    assert(
      await p
        .locator('.bf .home [data-do="slots"]')
        .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    );
    await p.setViewportSize({ width: 956, height: 440 });
    await key('help');
    while (await p.getByRole('button', { name: 'Next', exact: true }).isVisible())
      await p.getByRole('button', { name: 'Next', exact: true }).tap();
    const licenses = await p.locator('.bf a[target="_blank"]').evaluateAll((links) =>
      Promise.all(
        links.map(async (link) => {
          const url = new URL((link as HTMLAnchorElement).href);
          if (url.origin !== location.origin) throw Error('Non-local font license');
          const response = await fetch(url);
          return await response.text();
        }),
      ),
    );
    assert.equal(licenses.length, 2);
    assert.match(licenses[0], /Saira Project Authors/);
    assert.match(licenses[1], /IBM Corp/);
    assert(licenses.every((text) => text.includes('SIL OPEN FONT LICENSE Version 1.1')));
    await p.getByRole('button', { name: 'Done', exact: true }).tap();
  }
  await solo(p, 7, 1);
  const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
  const resize = async (w: number, h: number, l: number, r: number) => {
    await viewport(p, cdp, w, h, l, r);
    await key('center');
  };
  await resize(956, 440, 62, 0);
  await p.waitForTimeout(3200);
  await key('menu');
  await key('pause');
  await key('close');
  await snap('normal');
  await key('in');
  await snap('close');
  await key('in');
  await snap('interior');
  await key('center');
  for (let i = 0; i < 2; i++) await key('out');
  await snap('distant');
  await key('center');
  await key('systems');
  await key('bots');
  await snap('crew');
  await key('close');
  await key('cargo');
  await snap('cargo');
  await key('close');
  await key('menu');
  await key('resume');
  await key('build');
  await reveal(p, 'category:Industry');
  await snap('builder');
  await key('partInfo:fab1');
  await snap('requirements');
  await key('use:fab1');
  await key('place');
  await snap('refit');
  await key('apply');
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  await key('center');
  await p.waitForTimeout(2200);
  await snap('factory');
  await key('systems');
  await p
    .getByRole('button', { name: /Fabricator I/ })
    .first()
    .tap();
  await p.locator('select[name=recipe]').selectOption('steel');
  await snap('fabricator');
  await key('close');
  await key('newShip');
  await snap('courier-draft');
  await key('leaveGrid');
  await resize(956, 440, 0, 62);
  await snap('starboard');
  await resize(568, 320, 0, 0);
  await snap('narrow');
  await key('build');
  await reveal(p, 'category:Combat', 'family:Cannons');
  await snap('narrow-builder');
  await key('partInfo:cannon');
  await snap('narrow-facts');
  if (process.argv.includes('--fonts')) {
    const loads = await p.evaluate(async () => {
      const fonts = await Promise.all(
        ['600 16px Saira', '600 14px "IBM Plex Mono"'].map((s) => document.fonts.load(s)),
      );
      return fonts.map((fs) => fs.map((f) => f.status));
    });
    assert.deepEqual(loads, [['loaded'], ['loaded']]);
    assert.match(
      await p.locator('.drydock header').evaluate((el) => getComputedStyle(el).fontFamily),
      /^Saira/,
    );
    assert.match(
      await p
        .locator('.materials td')
        .nth(1)
        .evaluate((el) => getComputedStyle(el).fontFamily),
      /IBM Plex Mono/,
    );
    await key('close');
    await viewport(p, cdp, 568, 320, 32, 0);
    await key('fitGrid');
    await snap('narrow-inset');
    await key('leaveGrid');
    await key('center');
    await snap('narrow-inset-flight');
  }
  assert.deepEqual(errors, []);
  console.log('PASS matched launcher sequence', engine.name(), mode);
} finally {
  await browser.close();
  await server.close();
}
