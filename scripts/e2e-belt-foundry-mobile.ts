/** Audit live sessions by default. --production checks a signed build.
 * --contract is explicitly limited to control layout against the typed spy. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { flaws, widths, viewport } from './belt-foundry-viewport';
import { site, launch, mode, shot, solo } from './belt-foundry-play';
import { tap, action, reveal } from './belt-foundry-input';
import { MODULES } from '../src/games/belt-foundry/shared';

const server = await site();
const standalone = process.argv.includes('--standalone');
const errors: string[] = [];
let inspected = 0;
/** Upright there is the request to turn the phone and nothing to tap. The rest is in the portrait test. */
async function upright(p: Page, name: string) {
  await p.locator('.bf .turn').waitFor();
  assert.equal(await p.locator('.bf button:not([inert] *):visible').count(), 0, name);
  await shot(p, name);
  inspected++;
}
type Insets = Awaited<ReturnType<typeof viewport>>;
async function audit(p: Page, area: Insets, name: string, primary = '', save = false) {
  const issues = await flaws(p, area, primary);
  if (issues.length) {
    errors.push(name + ' ' + issues.join(', '));
    console.error(errors.at(-1));
  }
  if (primary) assert(await action(p, primary).isVisible(), name + ' needs ' + primary);
  if (save || issues.length) await shot(p, name);
  inspected++;
}
try {
  await Promise.all(
    [chromium, webkit].map(async (engine) => {
      if (process.env.ENGINE && process.env.ENGINE !== engine.name()) return;
      const browser = await engine.launch();
      try {
        const p = await browser.newPage({
          isMobile: true,
          hasTouch: true,
          serviceWorkers: mode === 'production' ? 'allow' : 'block',
          viewport: { width: 956, height: 440 },
        });
        const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
        await launch(p, server.resolvedUrls!.local[0], errors, standalone);
        if (standalone) assert.equal(await p.locator('[data-fullscreen]').count(), 0);
        await viewport(p, cdp, 956, 440, 62, 0);
        if (mode !== 'contract') {
          await tap(p, 'practice');
          await action(p, 'nextLesson').waitFor();
          for (const [w, h, edge, other] of widths) {
            if (process.env.WIDTH && Number(process.env.WIDTH) !== w) continue;
            const area = await viewport(p, cdp, w, h, edge, other);
            const name = [mode, engine.name(), w, edge, 'lesson'].join('-');
            if (w < h) await upright(p, name);
            else await audit(p, area, name, 'resources', w === 844);
          }
          await viewport(p, cdp, 956, 440, 62, 0);
          await tap(p, 'skip');
          await action(p, 'solo').waitFor();
        }
        await solo(p);
        for (const [w, h, edge, other] of widths) {
          if (process.env.WIDTH && Number(process.env.WIDTH) !== w) continue;
          const area = await viewport(p, cdp, w, h, edge, other);
          const prefix = [mode, engine.name(), w, edge].join('-');
          if (w < h) {
            await upright(p, prefix + '-upright');
            continue;
          }
          const key = (k: string) => tap(p, k);
          const check = (scene: string, primary = '', save = false) =>
            audit(p, area, prefix + '-' + scene, primary, save);
          await key('center');
          await check('world', 'build', w === 956 || w === 568);
          await key('pause');
          await action(p, 'resume').waitFor();
          await check('pause-card', 'resume', w === 568);
          await key('hide');
          await key('cargo');
          await key('close');
          assert.equal(await action(p, 'hold').innerText(), 'Paused');
          await check('paused', 'hold', w === 844);
          await key('hold');
          await key('resume');
          await action(p, 'resume').waitFor({ state: 'hidden' });
          await key('systems');
          await check('systems', 'close');
          await p
            .getByRole('button', { name: new RegExp(MODULES.smallStorage.name) })
            .first()
            .tap();
          await check('storage', 'close');
          await p.locator('.sheet .advanced summary').tap();
          await key('filter');
          await check('filter', 'setFilter');
          await key('close');
          if (await action(p, 'close').isVisible()) await key('close');
          await key('transfer');
          await check('transfer', 'close');
          await key('close');
          await key('build');
          await check('grid', 'fold');
          await reveal(p, 'category:Industry');
          await key('partInfo:fab1');
          await check('facts', 'use:fab1', w === 568);
          await key('use:fab1');
          await check('fab', 'place');
          await key('leaveGrid');
          await key('newShip');
          await check('yard', 'apply');
          await key('apply');
          if (mode === 'contract') {
            await check('position', 'confirm');
            await key('cancel');
          } else {
            // The first ship does not carry enough for the core of a second one, so this is the list of parts.
            await p.locator('.sheet [data-part=core]').waitFor();
            await check('core', 'close', w === 568 || w === 844);
            await key('close');
          }
          await key('leaveGrid');
          await key('resources');
          await check('inventory', 'leaveMarket', w === 568 || w === 844);
          await key('resource:steel');
          await check('resource', 'exchange:steel', w === 568 || w === 844);
          await key('exchange:steel');
          await check('depth', 'side:buy');
          await key('side:buy');
          await check('ticket', 'submit');
          await key('leaveMarket');
          console.log('Checked', prefix);
        }
        if (standalone) {
          await viewport(p, cdp, 956, 440, 62, 0);
          await tap(p, 'resources');
          await tap(p, 'floor:market');
          await tap(p, 'good:steel');
          await tap(p, 'side:buy');
          await p.locator('[name=qty]').focus();
          await p.evaluate(() => {
            Object.defineProperty(visualViewport!, 'height', { value: 220, configurable: true });
            visualViewport!.dispatchEvent(new Event('resize'));
          });
          await p.locator('.bf.keyboard').waitFor();
          await p.waitForFunction(() => {
            const r = document.activeElement?.getBoundingClientRect();
            return r && r.top >= 0 && r.bottom <= 220;
          });
          await p.evaluate(() => {
            delete (visualViewport as unknown as { height?: number }).height;
            visualViewport!.dispatchEvent(new Event('resize'));
          });
          await p.locator('.bf.keyboard').waitFor({ state: 'hidden' });
        }
      } finally {
        await browser.close();
      }
    }),
  );
  assert.deepEqual(errors, []);
  console.log('PASS', mode, inspected, 'mobile views checked');
} finally {
  await server.close();
}
