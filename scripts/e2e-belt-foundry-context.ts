/** A fresh launcher session, no fixture or host edits. Rotate while a live offer is expanded. */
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
      const size = (width: number, height: number, inset: number) => viewport(p, cdp, width, height, inset);
      let area = await size(874, 402, 62);
      const check = async (name: string, primary = '') => {
        await p.waitForTimeout(200);
        await shot(p, engine.name() + '-' + name);
        const issues = await flaws(p, area, primary);
        console.log(engine.name(), name, issues);
        errors.push(...issues.map(issue => engine.name() + ' ' + name + ' ' + issue));
      };
      await key('solo');
      await key('mode:colony');
      await key('rivals:0');
      await p.locator('[name=seed]').fill('7');
      await key('start');
      await p.locator('canvas[data-surface=map]').waitFor();
      await key('close');
      await key('resources');
      await key('floor:colony');
      await key('offer:wafer:bids');
      assert.match(await p.locator('.trade-top .funds').innerText(), /^Cash 1,000 cr$/);
      const selected = action(p, 'pick:transferShip');
      const id = await selected.getAttribute('data-value');
      assert(id);
      for (const [w, h, notch] of [[402, 874, 62], [360, 800, 24]]) {
        area = await size(w, h, notch);
        const offer = p.locator('.town-line.expanded');
        await offer.waitFor();
        const offerTop = (await offer.boundingBox())!.y;
        await key('floor:rates');
        const back = p.locator('.turn-back');
        await back.waitFor();
        await check('guard-' + w);
        await back.tap();
        await offer.waitFor();
        await check('returned-' + w);
        assert.equal(await selected.getAttribute('data-value'), id);
        assert.match(await offer.innerText(), /wafer/i);
        assert(Math.abs((await offer.boundingBox())!.y - offerTop) < 2);
        await key('floor:rates');
        await back.waitFor();
        area = w === 402 ? await size(874, 402, notch) : await size(568, 320, 0);
        await p.locator('.trading-floor [data-do="floor:rates"].active').waitFor();
        await check('rates-' + w, 'leaveMarket');
        await key('floor:colony');
        if (!await offer.count()) await key('offer:wafer:bids');
      }
      await key('leaveMarket');
      await key('menu');
      await key('concede');
      await key('yes');
      await key('seeMap');
      await check('final-small', 'result');
      assert.equal(await p.locator('.orders [data-do]:visible').count(), 1);
      await key('result');
      await key('seeMap');
      area = await size(874, 402, 62);
      await check('final-wide', 'result');
      await key('result');
      await p.locator('.outcome').waitFor();
      assert.equal(await p.locator('.bf select').count(), 0);
    } catch (e) {
      await shot(p, engine.name() + '-error');
      console.log((await p.locator('.bf').innerText()).slice(0, 400));
      throw e;
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
