/** Audit live sessions by default. --production checks a signed build.
 * --contract is explicitly limited to control layout against the typed spy. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { widths, viewport } from './belt-foundry-viewport';
import { site, launch, mode, shot, solo } from './belt-foundry-play';
import { tap, action, reveal } from './belt-foundry-input';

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
  const issues = await p.evaluate(
    ({ area, primary }) => {
      const bad = new Set<string>();
      const root = document.querySelector<HTMLElement>('.bf')!;
      const labels = [...root.querySelectorAll('[title],[aria-label],[alt],[placeholder]')].flatMap((el) =>
        ['title', 'aria-label', 'alt', 'placeholder'].map((k) => el.getAttribute(k)),
      );
      if (/refit/i.test([root.innerText, document.title, ...labels].join(' ')))
        bad.add('obsolete editing label');
      const theme = getComputedStyle(root);
      const sizes = ['heading', 'section', 'body', 'meta', 'control'].map((k) =>
        theme.getPropertyValue('--size-' + k).trim(),
      );
      sizes.push('16px');
      for (const node of root.querySelectorAll<HTMLElement>('.console *')) {
        if (
          !node.getClientRects().length ||
          ![...node.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
        )
          continue;
        const size = getComputedStyle(node).fontSize;
        if (!sizes.includes(size)) bad.add('off-scale ' + node.tagName + ' ' + size);
      }
      if (
        document.documentElement.scrollWidth > innerWidth + 1 ||
        document.documentElement.scrollHeight > innerHeight + 1
      )
        bad.add('document overflow');
      for (const e of root.querySelectorAll<HTMLElement>('button,input,a,[role=option]')) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || e.closest('[inert]') || getComputedStyle(e).visibility === 'hidden')
          continue;
        const id = e.dataset.do ?? e.getAttribute('name') ?? e.tagName;
        if (r.width < 43.9 || r.height < 43.9)
          bad.add(id + ' ' + Math.floor(r.width) + '×' + Math.floor(r.height));
        if (r.left < area.left - 1 || r.right > innerWidth - area.right + 1)
          bad.add(id + ' outside x ' + Math.floor(r.left) + '…' + Math.ceil(r.right));
        if (
          !e.closest('.scroll,.tree,.tools,.listing,.detail') &&
          (r.top < area.top - 1 || r.bottom > innerHeight - area.bottom + 1)
        )
          bad.add(id + ' outside y');
        if (
          id === primary &&
          !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
          bad.add(id + ' obscured');
      }
      for (const e of root.querySelectorAll<HTMLElement>(
        '.hud,.orders,.sheet,.drydock,.trading-floor,.sheet>.scroll,.coach',
      )) {
        if (e.scrollWidth > e.clientWidth + 1)
          bad.add(e.className + ' clipped ' + (e.scrollWidth - e.clientWidth) + 'px');
      }
      const tools = root.querySelector<HTMLElement>('.tools');
      if (tools && tools.scrollHeight > tools.clientHeight + 1) bad.add('camera controls clipped');
      return [...bad];
    },
    { area, primary },
  );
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
            else await audit(p, area, name, 'find', w === 844);
          }
          await tap(p, 'skip');
          await action(p, 'solo').waitFor();
          await viewport(p, cdp, 956, 440, 62, 0);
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
          await key('menu');
          await key('pause');
          await action(p, 'resume').waitFor();
          await key('close');
          await key('cargo');
          await key('close');
          assert.equal(await action(p, 'menu').innerText(), 'Paused');
          await check('paused', 'menu', w === 844);
          await key('menu');
          await key('resume');
          await action(p, 'resume').waitFor({ state: 'hidden' });
          await key('systems');
          await check('systems', 'close');
          await p
            .getByRole('button', { name: /Storage room/ })
            .first()
            .tap();
          await check('storage', 'close');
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
          await check('position', 'confirm');
          await key('cancel');
          await key('leaveGrid');
          await key('exchange');
          await key('good:steel');
          await check('depth', 'side:buy');
          await key('side:buy');
          await check('ticket', 'review');
          await key('leaveMarket');
          console.log('Checked', prefix);
        }
        if (standalone) {
          await tap(p, 'exchange');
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
