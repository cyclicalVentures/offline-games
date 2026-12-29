/** Current launcher, default hulls, touch only. Both ships start without a Core. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { action, tap } from './belt-foundry-input';
import { site, launch, shot } from './belt-foundry-play';
import { viewport, flaws } from './belt-foundry-viewport';

const server = await site('dev');
const errors: string[] = [];
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    const p = await browser.newPage({ viewport: { width: 874, height: 402 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    try {
      const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
      await launch(p, server.resolvedUrls!.local[0], errors);
      const key = (id: string) => tap(p, id);
      await key('solo');
      if (engine === webkit) await key('mode:colony');
      await key('rivals:0');
      await p.locator('[name=seed]').fill('7');
      await key('start');
      await p.locator('canvas[data-surface=map]').waitFor();
      if (await action(p, 'close').isVisible()) await key('close');
      for (const [w, h, cutout] of [[874, 402, 62], [568, 320, 0]]) {
        const ship = w === 874 ? 'Prospector' : 'Courier';
        if (w === 568) await p.locator('.ship-tabs [data-do^="switchShip:"]', { hasText: ship }).tap();
        await viewport(p, cdp, w, h, cutout);
        await key('automation');
        const view = p.locator('.auto-console');
        await view.locator('.auto-unlock').waitFor();
        assert.equal(await view.locator('header strong').innerText(), ship);
        assert.equal(await view.locator('.auto-unlock span').innerText(),
          'Automations are unlocked by adding an Automation Core to your ship');
        assert.equal(await view.locator('button:enabled,input:enabled').count(), 1);
        assert.equal(await view.locator('.auto-body :enabled').count(), 0);
        for (const [width, height, inset] of [[w,h,cutout], w === 874 ? [402,874,62] : [360,800,24]]) {
          const area = await viewport(p, cdp, width, height, inset);
          await p.waitForTimeout(120);
          const label = 'lock-' + engine.name() + '-' + width;
          await shot(p, label);
          const issues = await flaws(p, area, 'leaveMarket');
          assert(!await view.evaluate(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
          assert.deepEqual(issues, []);
          const submit = view.locator('[data-do="auto:submit"]');
          const rect = await submit.boundingBox();
          assert(rect && rect.y + rect.height <= height && rect.y >= 0);
          await p.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
          assert.equal(await view.locator('.auto-list h3').innerText(), 'No jobs yet');
          console.log(label, ship, 'passed');
        }
        await key('leaveMarket');
        await viewport(p, cdp, w, h, cutout);
        await p.locator('.hud .vessel', { hasText: ship }).waitFor();
      }
    } catch (e) {
      await shot(p, 'lock-' + engine.name() + '-error');
      throw e;
    } finally { await browser.close(); }
  }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
