/** Belt Foundry has to cover the whole screen down to the last row, and only its own colours may show.
 *
 * An app on the home screen of an iPhone can get a page that is shorter than the screen by the height of
 * the status bar. No browser here does that, so it is imitated: `100dvh`, `innerHeight`, the visible part
 * and the box that fixed elements are placed in are all 59 points short, while the screen and `100vh`
 * are not. That is what the reports describe. Only a real iPhone can show that it is all there is to it.
 * BEFORE=1 prints what is wrong instead of failing, to look at older versions. BELT_SHOTS keeps pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, observe, tap } from './belt-foundry-input';
import { launch, mode, shot, site } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

assert.equal(mode, 'dev');
const GAP = 59;
const PICKER = [8, 46, 54];
const old = !!process.env.BEFORE;
const server = await site();
const url = server.resolvedUrls!.local[0];
const found: string[] = [];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Makes the page 59 points shorter than the screen, in every way a page can find out. */
async function shorten(p: Page) {
  await p.route(/\.css(\?|$)/, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll('100dvh', `calc(100vh - ${GAP}px)`) });
  });
  await p.addInitScript((gap) => {
    const real = Object.getOwnPropertyDescriptor(window, 'innerHeight')!.get!;
    Object.defineProperty(window, 'innerHeight', { get: () => real.call(window) - gap });
    const visible = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height')!.get!;
    Object.defineProperty(visualViewport, 'height', { get: () => visible.call(visualViewport) - gap, configurable: true });
    const add = () => {
      const style = document.createElement('style');
      // A moved box holds the fixed elements inside it.
      style.textContent = `body { transform: translate(0); height: calc(100vh - ${gap}px); margin: 0 }`;
      document.head.append(style);
    };
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add);
  }, GAP);
}

async function check(p: Page, lens: Page, name: string, [w, h]: number[], insets: { left: number; right: number; bottom: number }, full = true) {
  await wait(120);
  const png = (await p.screenshot()).toString('base64');
  await shot(p, name);
  // How much of the last rows, and of the corners, has the colour of the game picker.
  const share = await lens.evaluate(
    async ([png, gap, color]) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
      const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      c.drawImage(image, 0, 0);
      const scale = image.width / innerWidth;
      const count = (x: number, y: number, w: number, h: number) => {
        const { data } = c.getImageData(x, y, w, h);
        let n = 0;
        for (let i = 0; i < data.length; i += 4) n += +color.every((v, k) => Math.abs(data[i + k] - v) <= 5);
        return n / (w * h);
      };
      const strip = Math.round(gap * scale);
      const corner = Math.round(24 * scale);
      const [W, H] = [image.width, image.height];
      return [count(0, H - strip, W, strip), count(0, H - 1, W, 1), ...[0, W - corner].flatMap((x) => [0, H - corner].map((y) => count(x, y, corner, corner)))].map((n) => Math.round(n * 1000) / 1000);
    },
    [png, GAP, PICKER] as const,
  );
  const seen = await p.evaluate(
    ([w, h, left, right, bottom]) => {
      const r = document.querySelector('.bf')!.getBoundingClientRect();
      const out: string[] = [];
      for (const e of document.querySelectorAll<HTMLElement>('.bf :is(button,a,input)')) {
        const b = e.getBoundingClientRect();
        if (!b.width || !b.height || e.closest('[inert]') || e.closest('.scroll,.tree,.listing,.detail,.menu-bg')) continue;
        if (b.left < left - 1 || b.right > w - right + 1 || b.bottom > h - bottom + 1 || b.top < -1) out.push(e.dataset.do ?? e.tagName);
      }
      scrollTo(0, 80);
      const scrolled = scrollY;
      scrollTo(0, 0);
      return { from: Math.round(r.top), to: Math.round(r.bottom), wide: Math.round(r.width), out, scrolled };
    },
    [w, h, insets.left, insets.right, insets.bottom],
  );
  const wrong: string[] = [];
  if (share.some((n) => n > 0.01)) wrong.push('colour of the game picker in ' + Math.round(share[0] * 100) + '% of the last ' + GAP + ' rows, corners ' + share.slice(2));
  if (full && (seen.from > 0 || seen.to < h || seen.wide < w)) wrong.push('the game ends at ' + seen.to + ' of ' + h);
  if (!full && seen.to !== h - GAP) wrong.push('the game ends at ' + seen.to + ' instead of ' + (h - GAP));
  if (seen.out.length) wrong.push('outside the safe part: ' + seen.out);
  if (seen.scrolled) wrong.push('the page scrolls');
  if (old) console.log(name, wrong.join('; ') || 'fine');
  else assert.deepEqual(wrong, [], name);
  found.push(name);
}
const around = (p: Page) =>
  p.evaluate(() => [
    getComputedStyle(document.documentElement).backgroundColor,
    getComputedStyle(document.body).backgroundColor,
    document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content,
    document.documentElement.className,
  ]);

async function play(p: Page, lens: Page, name: string, [long, short, edge]: number[], app: boolean, errors: string[]) {
  const cdp = p.context().browser()!.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
  await p.goto(url);
  await p.getByTestId('open-four').waitFor();
  const before = await around(p);
  await launch(p, url, errors, app);
  let insets = await viewport(p, cdp, long, short, edge);
  const go = async (upright: boolean) => {
    insets = await viewport(p, cdp, upright ? short : long, upright ? long : short, edge);
    await lens.setViewportSize(upright ? { width: short, height: long } : { width: long, height: short });
    if (!old) await p.locator('.turn').waitFor({ state: upright ? 'visible' : 'hidden' });
  };
  const look = (scene: string, upright = false) =>
    check(p, lens, name + '-' + scene, upright ? [short, long] : [long, short], insets, app);

  await go(false);
  await look('menu');
  await go(true);
  await look('menu-upright', true);
  await go(false);
  if (old) return;
  await look('menu-again');
  await tap(p, 'help');
  await look('help');
  await tap(p, 'home');
  await tap(p, 'solo');
  await look('setup');
  // With a keyboard the game is as high as what is left. Without it, everything is covered again.
  const seed = p.locator('[name=seed]');
  await seed.focus();
  await p.evaluate(() => {
    Object.defineProperty(visualViewport!, 'height', { value: 200, configurable: true });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await p.locator('.bf.keyboard').waitFor();
  assert.equal(await p.evaluate(() => document.querySelector('.bf')!.getBoundingClientRect().height), 200);
  await shot(p, name + '-keyboard');
  await p.evaluate(() => {
    delete (visualViewport as unknown as { height?: number }).height;
    (document.activeElement as HTMLElement).blur();
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await p.locator('.bf.keyboard').waitFor({ state: 'hidden' });
  await look('setup-after-keyboard');
  await seed.fill('7');
  await tap(p, 'rivals:0');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await observe(p);
  await look('match');
  await go(true);
  await look('match-upright', true);
  await go(false);
  await look('match-again');
  await tap(p, 'transfer');
  await tap(p, 'pick:peer');
  await look('list');
  await tap(p, 'unpick');
  await tap(p, 'close');
  await tap(p, 'build');
  await look('builder');
  await tap(p, 'leaveGrid');
  await tap(p, 'resources');
  await look('resources');
  await tap(p, 'floor:market');
  await look('market');
  await tap(p, 'leaveMarket');
  // Coming back from another app.
  await p.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('resize'));
  });
  await look('match-back');
  await tap(p, 'pause');
  await look('paused');
  await tap(p, 'hide');
  await tap(p, 'menu');
  await tap(p, 'exit');
  await tap(p, 'workshop');
  await look('blueprints');
  await tap(p, 'newDesign');
  await look('workshop');
  await tap(p, 'leaveGrid');
  await tap(p, 'home');
  await tap(p, 'slots');
  await action(p, 'slot:0').waitFor();
  await look('saves');
  await tap(p, 'back');
  await tap(p, 'host');
  await tap(p, 'pair');
  const dialog = p.locator('dialog.ll-pair[open]');
  await dialog.locator('canvas').waitFor();
  await look('pairing');
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  assert(await cancel.evaluate((e) => (e.scrollIntoView(), e.getBoundingClientRect().bottom < innerHeight)));
  await cancel.tap();
  await tap(p, 'back');
  // The game picker and another game look as they did before.
  await p.locator('.lib-back').tap();
  await p.getByTestId('open-four').waitFor();
  assert.deepEqual(await around(p), before);
  await p.getByTestId('open-four').tap();
  await p.locator('.lib-back').waitFor();
  assert.deepEqual(await around(p), before);
  await p.goBack();
  await p.getByTestId('open-belt-foundry').tap();
  await action(p, 'solo').waitFor();
  await look('menu-reopened');
  // The numbers a phone would show under Remembered phones.
  await wait(700);
  await p.goto(url + '?phones=1');
  await p.getByText('Screen · UTC').tap();
  const lines = await p.locator('pre').last().innerText();
  assert.match(lines, /now · /);
  assert.match(lines, new RegExp('opened · ' + (app ? 'app' : 'browser') + ' · sideways .*window ' + long + '×' + (short - GAP) + ' .*game 0 to ' + (app ? short : short - GAP)));
  await shot(p, name + '-numbers');
  if (name.includes('956')) console.log(lines.split('\n')[1]);
}

const errors: string[] = [];
try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      for (const app of [true, false])
        for (const size of [
          [956, 440, 62],
          [844, 390, 47],
        ]) {
          if (process.env.WIDTH && +process.env.WIDTH !== size[0]) continue;
          const name = [app ? 'app' : 'tab', engine.name(), size[0]].join('-');
          const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
          const lens = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
          const p = await context.newPage();
          for (const page of [lens, p]) await page.addInitScript('globalThis.__name = f => f');
          await lens.goto('data:text/html,');
          await shorten(p);
          try {
            await play(p, lens, name, size, app, errors);
          } catch (e) {
            await shot(p, name + '-failure');
            throw Error(name + ': ' + (e as Error).message, { cause: e });
          }
          console.log('Checked', name);
          await lens.close();
          await context.close();
        }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log(old ? 'Looked at' : 'PASS', found.length, 'pictures with a page that is', GAP, 'points too short');
} finally {
  await server.close();
}
