/** What a new player reads first: that they build a warp drive, how one wins, and how ore leads there.
 * A fresh practice game on three screen sizes. No text may be cut off, and it goes on where it was after a reload.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit, WIDTH=568 only one size. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { action, observe, tap } from './belt-foundry-input';
import { launch, mode, site, shot } from './belt-foundry-play';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
try {
  for (const [width, height] of [
    [956, 440],
    [844, 390],
    [874, 402],
    [568, 320],
  ]) {
    if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    let p = await context.newPage();
    const name = (n: string) => `${width}-goal-${n}-${engine.name()}`;
    const coach = () => p.locator('.coach');
    const marked = () => p.locator('.hud .shown');
    /** The step is all on the screen, without scrolling. */
    const read = async (picture: string) => {
      const { text, cut, box } = await coach().evaluate((e) => {
        const words = e.querySelector('div')!;
        const { x, y, right, bottom } = e.getBoundingClientRect();
        // The browser counts empty space of the font below the last line. Only what is drawn matters.
        const style = getComputedStyle(words);
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const font = pen.measureText('Hgpqyj,');
        const line = parseFloat(style.lineHeight);
        const spare = (font.fontBoundingBoxAscent + font.fontBoundingBoxDescent - line) / 2;
        const empty = Math.max(0, Math.floor(font.fontBoundingBoxDescent - font.actualBoundingBoxDescent)) && Math.ceil(Math.max(0, spare));
        return { text: words.textContent!, cut: words.scrollHeight - words.clientHeight - empty, box: { x, y, right, bottom } };
      });
      await shot(p, name(picture));
      assert(cut <= 0, `${width}: ${cut}px of "${text}" are cut off`);
      assert(box.x >= 0 && box.y >= 0 && box.right <= width && box.bottom <= height, JSON.stringify(box));
      assert.doesNotMatch(text, /market|depot|buy|sell/i);
      return text;
    };
    await launch(p, url, errors);
    await observe(p);
    // The guide says the same, first of all.
    await tap(p, 'help');
    const guide = await p.locator('.window').innerText();
    for (const part of [/build a warp drive/i, /one ship.*Warp Energy Core.*Hyperspace Manifold.*Warp GNC/i, /energy and 2 bots/, /same time.*first company/i, /0\/3/]) assert.match(guide, part);
    await shot(p, name('guide'));
    await p.getByRole('button', { name: 'Close guide' }).tap();

    await tap(p, 'practice');
    await coach().waitFor();
    assert.match(await read('first'), /warp drive.*one ship.*Warp Energy Core.*Hyperspace Manifold.*Warp GNC.*energy and 2 bots.*same time.*first.*wins/i);
    assert.equal(await marked().count(), 0);
    await tap(p, 'nextLesson');
    await marked().waitFor();
    assert.match(await read('race'), /0\/3.*all three at once on one ship win/i);
    assert.equal((await marked().innerText()).trim(), '0/3');

    // The game is closed here and goes on here.
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    await p.close();
    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await tap(p, 'resume');
    await marked().waitFor();
    if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');

    await marked().tap();
    const sheet = await p.locator('.sheet').innerText();
    for (const part of [/race to a warp drive/i, /how to win/i, /one ship/, /all three running at the same time/i, /Warp energy core/i, /Hyperspace manifold/i, /Warp GNC/i, /24\s*Reactor core/i]) assert.match(sheet, part);
    await shot(p, name('tracker'));
    await tap(p, 'close');
    await tap(p, 'nextLesson');
    assert.match(await read('way'), /ore.*fabricators.*bots build/i);
    assert.equal(await marked().count(), 0);
    await tap(p, 'lessonTour');
    const rooms = new Set<string>();
    for (let i = 0; i < 8; i++) {
      assert.equal(await coach().getAttribute('data-step'), 'tour');
      if (!i) assert.match(await read('tour'), /Command/i);
      rooms.add(await coach().locator('b').innerText());
      await tap(p, 'nextLesson');
    }
    assert.equal(rooms.size, 8);
    assert.equal(await coach().getAttribute('data-step'), 'drill');
    await context.close();
    console.log(`✓ ${engine.name()} ${width}x${height}: the goal, the tracker, the way there, and on after closing the game`);
  }
  assert.deepEqual(errors, []);
  console.log('PASS goal', engine.name());
} finally {
  await browser.close();
  await server.close();
}
