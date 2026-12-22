/** Exercise edge-to-edge Fleet screens and the first turn through the actual map controls. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Locator, type Page } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4173/';
const engines = [webkit, chromium];
const click = (p: Page, name: string) =>
  p
    .locator('[data-action="' + name + '"]')
    .first()
    .click();
async function bounds(l: Locator) {
  const box = await l.boundingBox();
  assert.ok(box, 'Expected a visible control: ' + l);
  return box;
}
async function edges(p: Page, first: string, last: string, height: number) {
  const top = await bounds(p.locator(first)),
    bottom = await bounds(p.locator(last));
  assert.ok(Math.abs(top.y) <= 1, 'Gap above ' + first);
  assert.ok(Math.abs(bottom.y + bottom.height - height) <= 1, 'Gap below ' + last);
}
async function waitForLayout(p: Page) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}
async function visibleHeight(p: Page, height: number, top = 0) {
  await p.evaluate(({height, top}) => {
    const vv = window.visualViewport!;
    Object.defineProperties(vv, { height: {configurable:true, value:height}, offsetTop:{configurable:true, value:top} });
    vv.dispatchEvent(new Event('resize'));
  }, {height, top});
  await waitForLayout(p);
}
async function insideScreen(control: Locator, height: number, inset: number) {
  const box = await bounds(control);
  assert.ok(box.y >= 0 && box.y + box.height <= height - inset + 1, 'Control clipped: ' + control + ' ' + JSON.stringify(box));
}
async function exposed(l: Locator) {
  const point = await l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let i = 1; i < 9; i++)
      for (let j = 1; j < 9; j++) {
        const x = r.x + (r.width * i) / 10,
          y = r.y + (r.height * j) / 10;
        if (el.contains(document.elementFromPoint(x, y))) return { x, y };
      }
    return null;
  });
  assert.ok(point, 'An overlay covered ' + l);
  return point;
}
async function dragTo(p: Page, selector: string, site: number) {
  const from = await exposed(p.locator(selector));
  const to = await p.locator('.fl-site[data-id="' + site + '"]').evaluate((el) => {
    const m = (el as SVGGraphicsElement).getScreenCTM()!;
    return { x: m.e, y: m.f };
  });
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(to.x, to.y, { steps: 14 });
  await p.mouse.up();
}

for (const engine of engines) {
  const browser = await engine.launch();
  try {
    for (const installed of engine === webkit ? [true, false] : [false]) {
      const viewport = installed ? { width: 393, height: 852 } : { width: 320, height: 568 };
      const context = await browser.newContext({
        viewport,
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const p = await context.newPage();
      const errors: string[] = [];
      p.on('pageerror', (error) => errors.push(error.message));
      if (installed)
        await p.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
      await p.goto(url);
      await p.getByTestId('fleet-local').waitFor();
      const top = installed ? 54 : 0,
        bottom = installed ? 34 : 0;
      // Desktop WebKit does not supply native iPhone safe-area values.
      await p.addStyleTag({
        content: '#app.fl-app{--fl-safe-top:' + top + 'px;--fl-safe-bottom:' + bottom + 'px;}',
      });
      await waitForLayout(p);
      await edges(p, '.fl-cover-illustration', '.fl-cover-bill', viewport.height);
      assert.ok((await bounds(p.locator('.fl-cover h1'))).y >= top - 2);
      const update = p.locator('.fl-cover app-update');
      await exposed(update.locator('button'));
      const footer = await bounds(p.getByTestId('fleet-version'));
      assert.ok(footer.y + footer.height <= viewport.height - bottom + 1, 'Build number must clear the home indicator');
      await click(p, 'guide');
      const guide = p.getByRole('dialog', { name: 'How to play' });
      assert.equal(await guide.locator('h3').innerText(), 'How do I win?');
      assert.match(await guide.innerText(), /round 4 you can attack rivals/);
      for (let i = 1; i <= 11; i++) {
        assert.equal(await guide.locator('.fl-guide-index').innerText(), 'Page ' + i + ' of 11');
        const button = guide.locator('.fl-guide-controls .fl-secondary');
        const guideBottom = await bounds(button);
        assert.ok(guideBottom.y + guideBottom.height <= viewport.height - bottom + 1, 'Guide page ' + i + ' must fit');
        await button.click();
      }
      await click(p, 'new-local');
      if (installed) await visibleHeight(p, 766);
      await insideScreen(p.getByTestId('fleet-choose-captain'), installed ? 766 : viewport.height, bottom);
      await p.locator('[data-action="count"][data-id="4"]').click();
      const length = installed ? 'long' : 'short';
      await p.locator('[data-action="length"][data-id="' + length + '"]').click();
      await click(p, 'choose-captain');
      if (installed) {
        await p.locator('[data-captain-name]').focus();
        await visibleHeight(p, 425, 18);
        const next = p.locator('[data-action="captain-next"]');
        await next.scrollIntoViewIfNeeded();
        await insideScreen(next, 443, 0);
        await p.locator('[data-captain-name]').blur();
        await visibleHeight(p, viewport.height);
      }
      for (let i = 0; i < 4; i++) await click(p, 'captain-next');
      await click(p, 'open-orders');
      await click(p, 'menu');
      await click(p, 'guide');
      assert.match(await guide.innerText(), installed ? /round 5 you can attack rivals/ : /round 3 you can attack rivals/);
      for (let page = 1; page < 11; page++) await click(p, 'guide-next');
      assert.match(await guide.innerText(), installed ? /score 90 points/ : /score 50 points/);
      await click(p, 'close-sheet');
      await waitForLayout(p);
      await edges(p, '.fl-top', '.fl-rail', viewport.height);
      const ready = await bounds(p.getByTestId('fleet-ready'));
      assert.ok(ready.y + ready.height <= viewport.height - bottom + 1);
      assert.ok((await bounds(p.locator('.fl-scores'))).y >= top - 1);
      await click(p, 'accounts');
      const accounts = p.getByRole('dialog', {name:'Bots and income'});
      assert.match(await accounts.innerText(), /Flagship\s+4 bots/);
      assert.match(await accounts.innerText(), /2 bots\s+\+20 titanium per round/);
      assert.match(await accounts.innerText(), /Energy\s*\+20/);
      await click(p, 'close-sheet');
      await click(p, 'orders');
      assert.match(await p.getByRole('dialog', {name:'Your orders'}).innerText(), /Hold at/);
      await click(p, 'close-sheet');
      await dragTo(p, '.fl-token[data-action="map-ship"][data-id="0"]', 2);
      const flag = await exposed(p.locator('.fl-capture-marker'));
      await p.mouse.click(flag.x, flag.y);
      await dragTo(p, '[data-action="dock"][data-id="0"]', 3);
      assert.match((await p.locator('.fl-energy').getAttribute('aria-label')) ?? '', /42 of 60/);
      await click(p, 'home');
      await click(p, 'build');
      await click(p, 'skip-tutorial');
      await p.locator('[data-action="pick-build"][data-item="patrol"]').click();
      assert.ok(await p.locator('[data-action="build"]').isDisabled());
      assert.match(await p.locator('.fl-build-queue').innerText(), /Bot/);
      await click(p, 'cancel-build');
      await click(p, 'build');
      await click(p, 'orders');
      const orders = p.getByRole('dialog', {name:'Your orders'});
      assert.match(await orders.innerText(), /Build Patrol boat/i);
      assert.match(await orders.innerText(), /Capture/);
      await click(p, 'close-sheet');
      await click(p, 'cancel-build');
      await click(p, 'back-to-ship');
      await click(p, 'refit');
      await click(p, 'refit-browse');
      const level = await bounds(p.locator('.fl-level-keys button').first());
      assert.ok(level.width >= 44 && level.height >= 28);
      if (!installed)
        for (const height of [690, 732, 800]) {
          await p.setViewportSize({ width: 393, height });
          await waitForLayout(p);
          await edges(p, '.fl-top', '.fl-rail', height);
        }
      await click(p, 'back-to-ship');
      await p.locator('.fl-room[data-id="crane"]').click();
      await click(p, 'refit');
      const fit = p.locator('[data-action="fit"]');
      assert.equal(await fit.isDisabled(), true);
      assert.match(await fit.innerText(), /Locked/);
      await click(p, 'back-to-ship');
      await dragTo(p, '[data-action="dock"][data-id="0"]', 2);
      await p.locator('.fl-panel-vessel [data-action="capture"]').click();
      await click(p, 'flagship');
      await click(p, 'refit');
      assert.equal(await fit.isEnabled(), true);
      assert.match(await fit.innerText(), /Upgrade/);
      await fit.click();
      assert.match(await fit.innerText(), /Cancel/);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        engine.name(),
        installed ? 'installed' : 'browser',
        'cover, controls and opening orders passed.',
      );
    }
  } finally {
    await browser.close();
  }
}
