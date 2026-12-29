/** Open from the launcher. The recording switch belongs to Debug, and survives reopening. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { launch, shot, site } from './belt-foundry-play';
import { action, tap } from './belt-foundry-input';
import { viewport } from './belt-foundry-viewport';

const server = await site('dev');
const errors: string[] = [];
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
      for (const on of [true, false]) {
        const p = await context.newPage();
        const cdp = engine === chromium ? await context.newCDPSession(p) : undefined;
        const prefix = 'setup-' + engine.name() + (on ? '-on' : '-off');
        await launch(p, server.resolvedUrls!.local[0], errors);
        await tap(p, 'solo');
        for (const [width, height, edge] of [[568, 320, 0], [874, 402, 59]]) {
          await viewport(p, cdp, width, height, edge);
          for (const mode of ['warp', 'colony']) {
            await tap(p, 'mode:' + mode);
            const setup = p.locator('.setup');
            const text = await setup.innerText();
            assert(text.includes(on ? 'Recording on' : 'Recording off'));
            assert.doesNotMatch(text, /Local recording includes|now on by default|Older versions|host device details/i);
            assert.match(text, mode === 'warp' ? /3 warp rooms/ : /Most cash wins/);
            const start = action(p, 'start');
            assert(await start.evaluate(el => {
              const box = el.getBoundingClientRect();
              return box.height >= 44 && box.bottom <= innerHeight && el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
            }));
            await shot(p, prefix + '-' + width + '-' + mode);
          }
        }
        await tap(p, 'back');
        await tap(p, 'debug');
        const pane = p.locator('.bf-debug');
        const toggle = pane.locator('[data-do=record]');
        await toggle.waitFor();
        assert.equal(await toggle.getAttribute('aria-checked'), String(on));
        const text = await pane.locator('.debug-pref').innerText();
        assert.match(text, /visible match IPs or hostnames and host device details/);
        assert.match(text, /Only the host can export or upload manually/);
        if (on) assert.match(text, /on by default/);
        await shot(p, prefix + '-debug');
        await toggle.tap();
        await pane.locator('[data-do=record][aria-checked="' + !on + '"]').waitFor();
        await tap(p, 'close', '.bf-debug');
        await tap(p, 'solo');
        await p.locator('.setup').getByText(on ? 'Recording off' : 'Recording on', { exact: true }).waitFor();
        await p.close();
      }
      console.log('PASS', engine.name(), 'both modes, compact status, complete Debug explanation, persisted Off and re-enabled On');
    } finally { await browser.close(); }
  }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
