/** Bots and power above the grid of the ship builder: in a match and in the blueprint workshop, with real
 * touch, on two phone sizes and turned upright. They follow every change at once, cover nothing on the grid
 * and never decide what can be saved or applied. --webkit runs it in WebKit. BELT_SHOTS keeps pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { above, action, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, mode, shot, site, solo } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

assert.equal(mode, 'dev');
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];

async function play(p: Page, name: string, match: boolean, first: string[]) {
  const f = await fingers(p);
  const strip = action(p, 'capacity');
  const says = () => p.locator('.capacity b').allInnerTexts();
  const short = () => p.locator('.capacity .line').evaluateAll((all) => all.map((e) => e.classList.contains('short')));
  const [bots, work, push] = first.map(Number);
  const text = (posts: number, more: number, mark = '') => [`${mark}${posts} of 7`, `${mark}${work + more}–${push + more} of 90/s`];
  assert.deepEqual(await says(), text(bots, 0));

  // A drill in the hand counts already, and is gone again when it is not dropped on the grid.
  await reveal(p, 'category:Mining');
  await f.down(await middle(action(p, 'part:drill')));
  const goal = await above(p, 'drill', 0, 0);
  await f.slide(goal);
  assert.deepEqual(await says(), text(bots + 1, 15, '→ '));
  assert.match((await strip.getAttribute('aria-label'))!, /^Bots and power with Drill\. 10 bots at most, 7 can stand at posts · /);
  await shot(p, name + '-held');
  await f.lose();
  assert.deepEqual(await says(), text(bots, 0));

  // Placed, turned, undone, brought back and removed.
  await tap(p, 'part:drill');
  assert.deepEqual(await says(), text(bots + 1, 15, '→ '));
  await tap(p, 'place');
  assert.deepEqual(await says(), text(bots + 1, 15));
  await tap(p, 'rotate');
  assert.deepEqual(await says(), text(bots + 1, 15));
  await tap(p, 'undo');
  await tap(p, 'undo');
  assert.deepEqual(await says(), text(bots, 0));
  await tap(p, 'redo');
  assert.deepEqual(await says(), text(bots + 1, 15));
  await tap(p, 'undo');
  assert.deepEqual(await short(), [false, false]);

  // More fabricators than bots, in the blueprint also more than power. It says so, with a sign as well as a
  // colour, and stops nobody.
  const fabs = match ? 5 : 8;
  await reveal(p, 'category:Industry');
  for (let i = 0; i < fabs; i++) {
    await tap(p, 'part:fab1');
    await tap(p, 'place');
  }
  assert.deepEqual(await says(), text(bots + fabs, 12 * fabs));
  assert.deepEqual(await short(), [true, !match]);
  assert.equal((await pieces(p)).filter((m) => m.type === 'fab1').length, fabs);
  if (await action(p, 'clearTool').isVisible()) await tap(p, 'clearTool');
  await shot(p, name + '-short');
  assert.equal(await action(p, 'apply').isEnabled(), true, 'a short ship can still be used: ' + (await p.locator('.drawing output').innerText()));

  // Everything has its place, also with the longest numbers, and the line lies above the grid.
  const layout = () =>
    p.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const drawing = box(document.querySelector('.drawing')!),
        canvas = box(document.querySelector('.drawing canvas')!),
        button = box(document.querySelector('.capacity button')!);
      const bad: string[] = [];
      if (canvas.top - drawing.top < 24 || Math.abs(canvas.bottom - drawing.bottom) > 1) bad.push('grid ' + [canvas.top, canvas.bottom, drawing.top, drawing.bottom]);
      if (button.height < 44 || button.width < 200) bad.push('too small for a finger');
      let last = drawing.left;
      for (const e of document.querySelectorAll('.capacity .line > *')) {
        const r = box(e);
        if (r.left < last - 1 || r.right > drawing.right + 1 || r.bottom > canvas.top + 1 || r.top < drawing.top - 1) bad.push(e.tagName + ' ' + [r.left, r.right, r.top, r.bottom].map(Math.round));
        if (e.classList.contains('gauge') && r.width < 23) bad.push('bar ' + r.width);
        last = r.right;
      }
      return bad;
    });
  assert.deepEqual(await layout(), []);
  const old = await says();
  await p.locator('.capacity b').evaluateAll((all) => ['→ 24–38 of 26', '→ 442–1,157+ of 1,080/s'].forEach((t, i) => (all[i].textContent = t)));
  assert.deepEqual(await layout(), []);
  await p.locator('.capacity b').evaluateAll((all, old) => old.forEach((t, i) => (all[i].textContent = t)), old);

  // What it is made of. Rates, amounts and the estimate are told apart.
  await tap(p, 'capacity');
  const panel = p.locator('.sheet');
  await panel.locator('.capacity-panel').waitFor();
  const said = (await panel.innerText()).replace(/\s+/g, ' ');
  for (const part of ['10 at most', 'Not every room can work at once.', '(estimate)', 'Not a rule', '90 energy each second', 'This is an amount, not energy each second.', match ? 'Enough power at work.' : 'Not enough power for all rooms'])
    assert(said.includes(part), part + ' in ' + said);
  assert.equal(await panel.locator('.scroll').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), true);
  await shot(p, name + '-panel');
  await tap(p, 'close');

  // Upright there is only the request to turn. Afterwards all is as it was.
  const { width, height } = p.viewportSize()!;
  await p.setViewportSize({ width: height, height: width });
  await p.locator('.turn').waitFor();
  await shot(p, name + '-upright');
  await p.setViewportSize({ width, height });
  await p.locator('.turn').waitFor({ state: 'hidden' });
  assert.deepEqual(await says(), old);
  assert.deepEqual(await layout(), []);

  // And back to where it began.
  await tap(p, 'materials');
  await tap(p, 'resetPlan');
  if (match) await tap(p, 'yes');
  assert.deepEqual(await says(), text(bots, 0));
}
try {
  await Promise.all(
    [
      [844, 390],
      [568, 320],
    ].map(async ([width, height]) => {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      const p = await context.newPage();
      const name = `${width}-${engine.name()}`;
      await launch(p, server.resolvedUrls!.local[0], errors);
      await observe(p);
      await tap(p, 'workshop');
      await tap(p, 'newDesign');
      await play(p, name + '-blueprint', false, ['2', '3', '23']);
      await tap(p, 'leaveGrid');
      await tap(p, 'home');
      await solo(p, 7, 0);
      await tap(p, 'build');
      await play(p, name + '-match', true, ['3', '18', '58']);
      await context.close();
    }),
  );
  assert.deepEqual(errors, []);
  console.log('PASS bots and power in both builders,', engine.name());
} finally {
  await browser.close();
  await server.close();
}
process.exit();
