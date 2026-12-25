/** Production mobile audit. Pass --before on an old build to record comparison metrics. */
import { chromium, webkit, type Page } from 'playwright-core';
import { widths, viewport } from './belt-foundry-viewport';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const standalone = process.argv.includes('--standalone');
const baseline = process.argv.includes('--before');
const output = process.env.BELT_SHOTS;
const issues: string[] = [];
const results: unknown[] = [];
const origin = await preview({
  preview: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  build: { outDir: process.env.BELT_DIST ?? 'dist' },
});
const site = origin.resolvedUrls!.local[0];
const control = (p: Page, key: string) => p.locator('[data-do="' + key + '"]:not([inert] *):visible').first();
async function run(p: Page, browser: string, width: number, height: number, edge: number, opposite = edge) {
  const slug = browser + '-' + width + (standalone ? (edge ? '-left' : '-right') : '');
  const tap = (key: string) => control(p, key).tap();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => issues.push(slug + ' ' + e.message));
  await p.addInitScript('globalThis.__name = f => f');
  if (standalone)
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true });
      const native = matchMedia.bind(window);
      window.matchMedia = (query) => (query === '(display-mode: standalone)' ? native('all') : native(query));
    });
  await p.goto(site);
  await p.locator('app-update[data-offline-ready=true]').waitFor({ state: 'attached', timeout: 18000 });
  await p.getByTestId('open-belt-foundry').tap();
  if (standalone) assert.equal(await p.locator('[data-fullscreen]').count(), 0);
  const cdp = browser === 'chromium' ? await p.context().newCDPSession(p) : undefined;
  await viewport(p, cdp, width, height, edge, opposite);
  await tap('solo');
  if (!baseline) await p.locator('.setup .row').filter({ hasText: 'Rival corporations' }).first().waitFor();
  await tap('rivals:0');
  await p.locator('[name=seed]').fill('7');
  if (standalone) {
    const seed = p.locator('[name=seed]');
    await seed.focus();
    await p.evaluate(() => {
      Object.defineProperty(visualViewport!, 'height', { value: 220, configurable: true });
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    await p.locator('.bf.keyboard').waitFor();
    await p.waitForFunction(() => {
      const el = document.querySelector<HTMLInputElement>('[name=seed]')!;
      const r = el.getBoundingClientRect();
      return (
        document.activeElement === el &&
        r.bottom <= visualViewport!.height &&
        r.top >= 0 &&
        el === document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      );
    });
    if (output)
      await p.screenshot({
        path: output + '/' + slug + '-keyboard.png',
        clip: { x: 0, y: 0, width, height: 220 },
      });
    await p.evaluate(() => {
      Reflect.deleteProperty(visualViewport!, 'height');
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    await seed.blur();
    await p.locator('.bf.keyboard').waitFor({ state: 'detached' });
  }
  await tap('start');
  const map = p.locator('[data-surface=map]');
  await map.locator('svg').first().waitFor();
  let insets = await viewport(p, cdp, width, height, edge, opposite);
  async function shot(name: string, primary = '') {
    const m = await p.evaluate(
      async ({ primary, insets }) => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const bad: string[] = [];
        const root = document.documentElement;
        if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) bad.push('page');
        let min = Infinity,
          n = 0;
        const controls = document.querySelectorAll<HTMLElement>('.bf button,.bf input,.bf select,.bf a');
        for (const el of controls) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.closest('[inert]')) continue;
          const key = el.dataset.do ?? el.tagName;
          n++;
          min = Math.min(min, r.width, r.height);
          if (Math.min(r.width, r.height) < 43.95) bad.push(key + ' small');
          if (
            !el.closest('.tabs,.palette') &&
            (r.left < insets.left - 1 || r.right > innerWidth - insets.right + 1)
          )
            bad.push(key + ' side');
          if (el.scrollWidth > el.clientWidth + 2 && !el.matches('input,select')) bad.push(key + ' overflow');
        }
        const btn = Array.from(controls).find(
          (el) => el.dataset.do === primary && !el.closest('[inert]') && el.offsetWidth > 0,
        );
        const r = btn?.getBoundingClientRect();
        const shown =
          r &&
          btn &&
          r.top >= insets.top &&
          r.bottom <= innerHeight - insets.bottom + 1 &&
          [r.top + 2, r.bottom - 2].every((y) =>
            btn.contains(document.elementFromPoint(r.x + r.width / 2, y)),
          );
        if (primary && !shown) bad.push(primary + ' needs scroll');
        const labels = Array.from(
          document.querySelectorAll<SVGTextElement>(
            '[data-surface=map] > svg text:not([data-ghost] text,[data-waypoint] text)',
          ),
        );
        const obstacles = Array.from(
          document.querySelectorAll(
            '.bf .vertical button,.bf .tip,[data-ghost]>circle,[data-ghost]>path,[data-waypoint]>circle',
          ),
        );
        const overlap = labels
          .filter((l, i) => {
            const a = l.getBoundingClientRect();
            return [...obstacles, ...labels.slice(i + 1)].some((o) => {
              // SVG group boxes include the empty corners of a rotated square.
              // Measure the visible ring and arrow individually.
              let b = o.getBoundingClientRect();
              if (o instanceof SVGCircleElement) {
                const t = o.getScreenCTM()!;
                const r = o.r.baseVal.value * Math.hypot(t.a, t.b);
                const center = new DOMPoint(o.cx.baseVal.value, o.cy.baseVal.value).matrixTransform(t);
                b = new DOMRect(center.x - r, center.y - r, 2 * r, 2 * r);
              }
              return (
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
              );
            });
          })
          .map((el) => el.textContent);
        return {
          min,
          n,
          primary,
          shown,
          bad,
          overlap,
          viewport: [innerWidth, innerHeight],
          scroll: Array.from(
            document.querySelectorAll<HTMLElement>('.sheet>.scroll,.detail>.scroll'),
            (el) => el.scrollHeight - el.clientHeight,
          ),
        };
      },
      { primary, insets },
    );
    results.push({ slug, name, ...m });
    if (m.bad.length || m.overlap.length)
      issues.push(slug + ' ' + name + ' ' + [...m.bad, ...m.overlap].join(', '));
    if (output)
      await p.screenshot({ path: output + '/' + slug + '-' + name + '.png', animations: 'disabled' });
  }
  await shot('map', 'move');
  await tap('skip');
  await tap('move');
  const s = (await map.boundingBox())!;
  const a = { x: s.x + s.width * 0.68, y: s.y + s.height * 0.56 };
  if (!baseline && width === 844) {
    if (cdp) {
      const scale = async () => Number(await map.locator('>svg').getAttribute('data-scale'));
      const was = await scale();
      const pair = (d: number) => [
        { id: 1, x: 360 - d, y: 160 },
        { id: 2, x: 360 + d, y: 162 },
      ];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pair(42) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pair(75) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert((await scale()) > was * 1.5);
      assert.equal(await p.evaluate(() => scrollY), 0);
      assert.equal(await map.locator('[data-ghost]').count(), 0);
    }
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(a.x, 10);
    await p.mouse.up();
    assert.equal(await map.locator('[data-ghost]').count(), 0);
    await tap('queue');
    await p.touchscreen.tap(s.x + s.width * 0.27, a.y);
    await map.locator('[data-ghost="1"]').waitFor();
  }
  await p.mouse.move(a.x, a.y);
  await p.mouse.down();
  await p.mouse.move(a.x + 40, a.y - 42, { steps: 4 });
  await shot('heading', 'browse');
  await p.mouse.up();
  if (!baseline && width === 844) {
    const second = map.locator('[data-ghost="2"]');
    await second.waitFor();
    assert.match((await second.getAttribute('transform'))!, /rotate\((313|-46)/);
    await tap('pop');
    await second.waitFor({ state: 'detached' });
    await tap('clear');
    await map.locator('[data-ghost]').waitFor({ state: 'detached' });
    await tap('browse');
  }
  await tap('alerts');
  await shot('alerts', 'close');
  await tap('close');
  if (!baseline) assert.equal(await control(p, 'jobs').innerText(), 'Bots');
  await tap('jobs');
  if (!baseline) assert.equal(await p.locator('.sheet h2').innerText(), 'Bot priorities');
  await tap('job:energy');
  await shot('job', 'priority:9');
  await tap('priority:9');
  if (!baseline) await p.locator('.ranks [data-do="priority:9"].active').waitFor();
  await tap('close');
  await tap('cargo');
  await tap('cargoItem:steel');
  await shot('transfer', 'transfer');
  await tap('close');
  await tap('page:build');
  await shot('builder', 'materials');
  if (!baseline && width === 844) {
    await tap('overlay');
    assert.match(await p.locator('.sheet').innerText(), /Bot paths/);
    await shot('paths', 'close');
    await tap('close');
    const reactor = (await p.locator('[data-module=reactor]').first().boundingBox())!;
    await p.touchscreen.tap(reactor.x + reactor.width / 2, reactor.y + reactor.height / 2);
    assert.match(await p.locator('.sheet').innerText(), /Bots carry/);
    await shot('reactor', 'close');
    await tap('close');
  }
  await tap('part:corridor');
  await shot('preview', 'place');
  await tap('place');
  await tap('materials');
  await shot('cost', 'construct');
  await tap('close');
  await tap('page:exchange');
  await tap('good:iron');
  await control(p, 'side:buy').filter({ hasText: /6\.5/ }).waitFor();
  await shot('book', 'side:buy');
  await tap('side:buy');
  await shot('ticket', 'review');
  await p.locator('[name=qty]').fill('3');
  await p.locator('[name=price]').fill('7');
  await tap('review');
  await shot('review', 'submit');
  insets = await viewport(p, cdp, height, width, Math.max(edge, opposite));
  await shot('portrait', 'submit');
  insets = await viewport(p, cdp, width, height, edge, opposite);
  await shot('rotated', 'submit');
  await tap('edit');
  await tap('menu');
  await tap('pause');
  await shot('pause', 'resume');
  await tap('resume');
  await tap('page:map');
  await shot('return', 'move');
  console.log(slug, issues.filter((i) => i.startsWith(slug)).join(' | ') || 'clean');
}

try {
  if (output) await mkdir(output, { recursive: true });
  await Promise.all(
    [chromium, webkit].map(async (engine) => {
      const browser = await engine.launch();
      try {
        for (const [w, h, inset, other] of standalone
          ? [
              [956, 440, 62, 0],
              [956, 440, 0, 62],
            ]
          : widths) {
          if (process.argv.includes('--gestures') && w !== 844) continue;
          if (process.argv.includes('--quick') && w !== 568 && w !== 852) continue;
          const p = await browser.newPage({
            viewport: { width: w, height: h },
            isMobile: true,
            hasTouch: true,
            reducedMotion: 'reduce',
          });
          try {
            await run(p, engine.name(), w, h, inset, other);
          } catch (e) {
            console.error(engine.name(), w, (await p.locator('body').innerText()).slice(-250));
            throw e;
          } finally {
            await p.close();
          }
        }
      } finally {
        await browser.close();
      }
    }),
  );
  if (output) await writeFile(output + '/measurements.json', JSON.stringify(results, null, 2));
  console.log(results.length, 'screen checks');
  if (!baseline) assert.deepEqual(issues, []);
} finally {
  await origin.close();
}
