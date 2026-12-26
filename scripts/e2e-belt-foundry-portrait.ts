/** An upright phone gets one request to turn it, over every screen of Belt Foundry, and turning it
 * back loses nothing. Both engines, two phone sizes, with and without safe areas.
 * The keyboard is imitated: an automated browser has none. BELT_SHOTS keeps pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { above, action, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, mode, site, shot } from './belt-foundry-play';
import { fingers, wait } from './belt-foundry-touch';
import { viewport } from './belt-foundry-viewport';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];

async function play(p: Page, name: string, [width, height, edge]: number[]) {
  const cdp = p.context().browser()!.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
  const turn = async (upright: boolean) => {
    await (upright ? viewport(p, cdp, height, width, edge) : viewport(p, cdp, width, height, edge));
    await p.locator('.turn').waitFor({ state: upright ? 'visible' : 'hidden' });
    await wait(250);
  };
  const sign = p.locator('.bf .turn');
  /** Covered from corner to corner, nothing behind it can be tapped or reached with a keyboard. */
  async function covered(scene: string) {
    assert.match(await sign.innerText(), /Turn your phone sideways/);
    const gaps = await p.evaluate(() => {
      const bad: string[] = [];
      const turn = document.querySelector('.bf .turn')!;
      for (let i = 0; i <= 10; i++)
        for (let k = 0; k <= 20; k++) {
          const [x, y] = [((innerWidth - 1) * i) / 10, ((innerHeight - 1) * k) / 20];
          if (!turn.contains(document.elementFromPoint(x, y))) bad.push(x + ',' + y);
        }
      for (const e of document.querySelectorAll<HTMLElement>('.stage :is(button,a,input,canvas)')) {
        e.focus();
        if (document.activeElement === e) bad.push('focus on ' + (e.dataset.do ?? e.tagName));
      }
      const r = turn.querySelector('h2')!.getBoundingClientRect();
      if (r.left < 8 || r.right > innerWidth - 8) bad.push('text cut');
      if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) bad.push('page scrolls');
      return bad;
    });
    assert.deepEqual(gaps, [], scene);
    await p.touchscreen.tap(height / 2, width / 2);
    await p.touchscreen.tap(60, width - 60);
    await shot(p, name + '-' + scene);
  }
  /** Upright and back twice. What `look` sees must not change. */
  async function twice(scene: string, look: () => Promise<unknown>) {
    const before = await look();
    for (const round of [1, 2]) {
      await turn(true);
      if (round === 1) await covered(scene);
      await turn(false);
      assert.deepEqual(await look(), before, scene + ' after turning back ' + round);
    }
    await shot(p, name + '-' + scene + '-back');
  }
  const screen = () => p.locator('.stage').innerText();
  /** The other phone of a match is gone. The card that says so has the whole screen to share with the
   * request to turn: both can be read, and every button can be tapped. */
  async function missing() {
    const id = 'cd'.repeat(32);
    await p.evaluate(
      async ([path, id]) => {
        localStorage.setItem('offline-games.phone.' + id, JSON.stringify({ id, name: 'Benedikta', seen: Date.now() }));
        const { keepTogether } = (await import(path)) as typeof import('../src/lobby/room');
        keepTogether(true, () => [{ id, name: 'Benedikta' }], new AbortController().signal);
      },
      ['/src/lobby/room.ts', id],
    );
    const card = p.locator('.mend-card');
    await card.waitFor();
    const problems = () =>
      p.evaluate(() => {
        const bad: string[] = [];
        const box = (q: string) => document.querySelector(q)!.getBoundingClientRect();
        const card = box('.mend-card');
        if (card.top < 0 || card.bottom > innerHeight || card.left < 0 || card.right > innerWidth) bad.push('the card leaves the screen');
        for (const b of document.querySelectorAll<HTMLElement>('.mend-card button')) {
          const r = b.getBoundingClientRect();
          if (r.height < 44 || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) bad.push(b.innerText + ' is covered');
        }
        if (innerHeight > innerWidth)
          for (const q of ['.turn svg', '.turn h2']) if (box(q).top < 0 || box(q).bottom > card.top) bad.push(q + ' is behind the card');
        return bad;
      });
    await shot(p, name + '-missing-sideways');
    assert.deepEqual(await problems(), []);
    await turn(true);
    assert(await sign.isVisible());
    await shot(p, name + '-missing');
    assert.deepEqual(await problems(), []);
    await card.getByRole('button', { name: 'Use a code' }).tap();
    const code = p.locator('dialog.ll-pair[open]');
    await code.locator('canvas').waitFor();
    await shot(p, name + '-missing-code');
    await code.getByRole('button', { name: 'Cancel' }).tap();
    await card.getByRole('button', { name: 'Not now' }).tap();
    await card.waitFor({ state: 'hidden' });
    await turn(false);
  }

  await turn(false);
  await twice('menu', screen);
  await tap(p, 'solo');
  await p.locator('[name=seed]').fill('7');
  await p.locator('[name=seed]').focus();
  await twice('setup', async () => [await screen(), await p.locator('[name=seed]').inputValue()]);
  // A keyboard that takes most of the height is not a turned phone.
  await p.locator('[name=seed]').focus();
  await p.setViewportSize({ width, height: 150 });
  await wait(120);
  assert(await sign.isHidden());
  await p.setViewportSize({ width, height });
  await tap(p, 'rivals:0');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await observe(p);

  // The match runs on, the camera, the panel and the canvas stay.
  const f = await fingers(p);
  // The smallest phones have no buttons to zoom.
  if (await action(p, 'out').isVisible()) await tap(p, 'out');
  await f.drag({ x: width * 0.6, y: height * 0.4 }, { x: width * 0.5, y: height * 0.5 });
  await tap(p, 'route');
  const world = () =>
    p.evaluate(() => {
      const map = document.querySelector<HTMLCanvasElement>('canvas[data-surface=map]')!;
      // The canvas may have fewer points on a busy computer, but always the right shape.
      const shape = Math.round((map.width / map.height / (map.clientWidth / map.clientHeight)) * 20) / 20;
      return [window.watchBelt.camera, window.watchBelt.cellSize, map.clientWidth, map.clientHeight, shape, document.querySelector('.sheet h2')?.textContent];
    });
  const tick = () => p.evaluate(() => window.watchBelt.view.tick);
  const start = await tick();
  await twice('match', world);
  assert((await tick()) > start, 'turning the phone does not pause the match');
  assert.equal(await p.evaluate(() => window.watchBelt.paused), false);
  await tap(p, 'close');
  await missing();
  await tap(p, 'pause');
  await action(p, 'resume').waitFor();
  // The tick that was already on its way.
  await wait(400);
  const held = await tick();
  await p.evaluate(() => (document.querySelector('.bf .turn [data-turn-status]')!.textContent = 'Paused'));
  await twice('paused', world);
  assert.equal(await tick(), held, 'or resume it');
  await p.evaluate(() => (document.querySelector('.bf .turn [data-turn-status]')!.textContent = ''));
  await tap(p, 'resume');
  await action(p, 'resume').waitFor({ state: 'hidden' });

  // The draft, its history and the view of the builder.
  await tap(p, 'build');
  await reveal(p, 'category:Structure');
  await f.drag(await middle(action(p, 'part:corridor')), await above(p, 'corridor', -6, 0));
  await tap(p, 'outGrid');
  const added = await pieces(p);
  await twice('builder', () =>
    p.evaluate(() => [window.watchBelt.pieces, window.watchBelt.history, window.watchBelt.grid(0, 0), document.querySelectorAll('.tree [data-part]').length]),
  );
  await tap(p, 'undo');
  assert.equal((await pieces(p)).length, added.length - 1, 'undo still works');
  // A finger that holds a part while the phone is turned lets go of it.
  const base = await pieces(p);
  await f.down(await middle(action(p, 'part:corridor')));
  await f.slide(await above(p, 'corridor', -6, 0));
  await turn(true);
  await f.up();
  await turn(false);
  assert.deepEqual(await pieces(p), base);
  await tap(p, 'leaveGrid');

  await tap(p, 'resources');
  await tap(p, 'resource:steel');
  await twice('resources', async () => (await p.locator('.inventory .detail').innerText()).replace(/\d+/g, ''));
  await tap(p, 'floor:market');
  await tap(p, 'good:steel');
  await tap(p, 'side:buy');
  await p.locator('[name=qty]').fill('12');
  await p.locator('[name=qty]').focus();
  await twice('market', async () => [await p.locator('[name=qty]').inputValue(), await p.locator('.detail h3').innerText()]);
  await tap(p, 'leaveMarket');
  await tap(p, 'menu');
  await tap(p, 'exit');

  // The builder without a match, with a part in it that is not saved, and the window for the name.
  await tap(p, 'workshop');
  await tap(p, 'newDesign');
  await reveal(p, 'category:Structure');
  await f.drag(await middle(action(p, 'part:corridor')), await above(p, 'corridor', -6, 0));
  await twice('workshop', () => p.evaluate(() => [window.watchBelt.pieces, window.watchBelt.history, window.watchBelt.grid(0, 0)]));
  assert.deepEqual(await p.evaluate(() => window.watchBelt.history), [1, 0]);
  await tap(p, 'designs');
  await p.locator('[name=designName]').fill('Half a na');
  await p.locator('[name=designName]').focus();
  await twice('blueprint-name', () => p.locator('[name=designName]').inputValue());
  await tap(p, 'saveDesign');
  await tap(p, 'leaveGrid');
  await twice('blueprints', screen);
  await tap(p, 'home');

  // The pairing dialog lies above the request and stays usable, also with a keyboard on the screen.
  await tap(p, 'host');
  await tap(p, 'pair');
  const dialog = p.locator('dialog.ll-pair[open]');
  await dialog.first().waitFor();
  await turn(true);
  await dialog.getByRole('button', { name: 'Paste code' }).tap();
  const field = p.locator('#incoming-code');
  await field.fill('half a code');
  await field.focus();
  await shot(p, name + '-pairing');
  await p.setViewportSize({ width: height, height: Math.floor(height * 0.8) });
  await wait(120);
  assert(await sign.isVisible(), 'a keyboard on an upright phone is no turned phone either');
  assert.equal(await field.inputValue(), 'half a code');
  await p.setViewportSize({ width: height, height: width });
  await p.locator('#close-reader').tap();
  await dialog.getByRole('button', { name: 'Cancel' }).tap();
  await turn(false);
  await tap(p, 'back');
  await action(p, 'solo').waitFor();

  // The game picker and its lobby have no such request.
  await viewport(p, cdp, height, width, edge);
  await p.goto(url);
  await p.locator('.lib-lobby summary').tap();
  await p.locator('[data-lobby=host]').tap();
  await dialog.locator('canvas').waitFor();
  await shot(p, name + '-picker-pairing');
  await dialog.getByRole('button', { name: 'Cancel' }).tap();
  assert.equal(await p.locator('.turn').count(), 0);
  await shot(p, name + '-picker');
  await p.getByTestId('open-belt-foundry').tap();
  await sign.waitFor();
  await covered('opened-upright');
  await turn(false);
  await action(p, 'solo').waitFor();
}

const errors: string[] = [];
try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      for (const size of [
        [844, 390, 47],
        [844, 390, 0],
        [568, 320, 0],
      ]) {
        if (process.env.WIDTH && +process.env.WIDTH !== size[0]) continue;
        const name = ['turn', engine.name(), size[0], size[2]].join('-');
        const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        const p = await context.newPage();
        try {
          await launch(p, url, errors);
          await play(p, name, size);
        } catch (e) {
          await shot(p, name + '-failure');
          throw Error(name + ': ' + (e as Error).message, { cause: e });
        }
        console.log('Checked', name);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS turning the phone');
} finally {
  await server.close();
}
