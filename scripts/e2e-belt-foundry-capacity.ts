/** Bots, power and thrust to weight above the grid of the ship builder: in a match and in the blueprint workshop, with real
 * touch, on two phone sizes and turned upright. They follow every change at once, cover nothing on the grid
 * and are only advice: they never decide what can be saved or applied. --webkit runs it in WebKit. BELT_SHOTS keeps pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import type { Piece } from '../src/games/belt-foundry/ui/plan';
import { capacityOf, cargoIn, thrustOf } from '../src/games/belt-foundry/ui/capacity';
import { above, action, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, mode, shot, site, solo } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

assert.equal(mode, 'dev');
const server = await site();
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];

async function play(p: Page, name: string, match: boolean) {
  const f = await fingers(p);
  const strip = action(p, 'capacity');
  const says = () => p.locator('.capacity b').allInnerTexts();
  const low = () => p.locator('.capacity .line').evaluateAll((all) => all.map((e) => e.classList.contains('low')));
  /** What it should say about these rooms. The numbers themselves are tested in tests/belt-foundry/capacity.test.ts. */
  const cargo = match ? await p.evaluate(() => [Object.values(window.watchBelt.ship!.modules), window.watchBelt.ship!.handling.mass] as const) : null;
  const units = cargo ? cargoIn(...cargo) : 0;
  const large = p.viewportSize()!.width > 700;
  const about = (list: Piece[]) => {
    const { bots, output, advised } = capacityOf(list);
    const word = large ? ' advised' : '';
    return [`${bots} · ${advised.bots}${word}`, `${output}/s · ${advised.power}${word}`, (large ? 'Thrust/weight ' : '') + thrustOf(list, units).ahead.toFixed(1)];
  };
  const base = await pieces(p);
  const first = await says();
  assert.deepEqual(first, about(base));
  assert.deepEqual(first.slice(0, 2).map((t) => t.replace(' advised', '')), match ? ['10 · 8', '90/s · 43'] : ['10 · 3', '90/s · 23']);
  assert.deepEqual(await low(), [false, false, false]);

  // A drill in the hand counts already, and is gone again when it is not dropped on the grid.
  await reveal(p, 'category:Mining');
  await f.down(await middle(action(p, 'part:drill')));
  await f.slide(await above(p, 'drill', 0, 0));
  const held = await says();
  // More bots advised, and heavier.
  assert.notEqual(held[0], first[0]);
  assert.notEqual(held[2], first[2]);
  assert.match((await strip.getAttribute('aria-label'))!, /^Bots, power and thrust with Drill I\. 10 bots · about \d+ advised\. Makes 90\/s · about \d+\/s advised\. Thrust to weight \d+\.\d ahead\.$/);
  await shot(p, name + '-held');
  await f.lose();
  assert.deepEqual(await says(), first);

  // Placed, turned, undone, brought back and removed. It follows at once.
  const right = async () => assert.deepEqual(await says(), about(await pieces(p)));
  await tap(p, 'part:drill');
  assert.notDeepEqual(await says(), first);
  await tap(p, 'place');
  await right();
  assert.notDeepEqual(await says(), first);
  await tap(p, 'rotate');
  await right();
  await tap(p, 'erase');
  assert.deepEqual(await says(), first);
  await tap(p, 'undo');
  await right();
  await tap(p, 'undo');
  await tap(p, 'undo');
  assert.deepEqual(await says(), first);
  await tap(p, 'redo');
  await right();
  await tap(p, 'undo');
  await reveal(p, 'category:Bots');
  await tap(p, 'part:quarters');
  await tap(p, 'place');
  assert.match((await says())[0], /^20 · /);
  await tap(p, 'undo');
  assert.deepEqual(await says(), first);

  // Fewer bots and less power than advised. It says so, with a sign as well as a colour,
  // and stops nobody.
  const fabs = match ? 5 : 8;
  await reveal(p, 'category:Industry');
  for (let i = 0; i < fabs; i++) {
    await tap(p, 'part:fab1');
    await tap(p, 'place');
  }
  await right();
  assert.deepEqual(await low(), [true, true, false]);
  assert.equal((await pieces(p)).filter((m) => m.type === 'fab1').length, fabs);
  if (await action(p, 'clearTool').isVisible()) await tap(p, 'clearTool');
  await shot(p, name + '-low');
  assert.equal(await action(p, 'apply').isEnabled(), true, 'only advice: ' + (await p.locator('.drawing output').innerText()));

  // Everything has its place, also with the longest numbers, and the line lies above the grid.
  const layout = () =>
    p.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const drawing = box(document.querySelector('.drawing')!),
        canvas = box(document.querySelector('.drawing canvas')!),
        button = box(document.querySelector('.capacity button')!);
      const bad: string[] = [];
      if (canvas.top - drawing.top < 24 || Math.abs(canvas.bottom - drawing.bottom) > 1) bad.push('grid ' + [canvas.top, canvas.bottom, drawing.top, drawing.bottom]);
      if (button.height < 24 || button.width < 300 || button.bottom > canvas.top + 0.5) bad.push('line ' + [button.width, button.height, button.bottom, canvas.top]);
      let last = drawing.left;
      for (const e of document.querySelectorAll('.capacity .line > *')) {
        const r = box(e);
        if (r.left < last - 1 || r.right > drawing.right + 1 || r.bottom > canvas.top + 1 || r.top < drawing.top - 1) bad.push(e.tagName + ' ' + [r.left, r.right, r.top, r.bottom].map(Math.round));
        if (e.classList.contains('gauge') && r.width < 17) bad.push('bar ' + r.width);
        last = r.right;
        if (e.tagName !== 'B') continue;
        // The words themselves, which can stick out of their box.
        const text = document.createRange();
        text.selectNodeContents(e);
        const end = text.getBoundingClientRect().right;
        const next = (e.nextElementSibling ?? e.closest('.line')!.nextElementSibling)?.getBoundingClientRect().left ?? drawing.right;
        if (end > next - 2) bad.push('text ' + [e.textContent, Math.round(end), Math.round(next)]);
      }
      return bad;
    });
  assert.deepEqual(await layout(), []);
  const old = await says();
  const long = (texts: string[]) => p.locator('.capacity b').evaluateAll((all, texts) => texts.forEach((t, i) => (all[i][i < 2 ? 'firstChild' : 'lastChild']!.textContent = t)), texts);
  await long(['140 · 152', '1.1k/s · 1.2k', '10.5']);
  assert.deepEqual(await layout(), []);
  await long(old.map((t) => t.replace(/ advised|Thrust\/weight /, '')));
  assert.deepEqual(await says(), old);

  // What it is made of. Rates, amounts and the estimate are told apart.
  // It opens from the line, and from a row in Parts that is high enough for any finger.
  await tap(p, 'capacity');
  await p.locator('.capacity-panel').waitFor();
  await tap(p, 'close');
  await tap(p, 'materials');
  const row = p.locator('.sheet [data-do=capacity]');
  assert((await row.boundingBox())!.height >= 44);
  await row.tap();
  const panel = p.locator('.sheet');
  await panel.locator('.capacity-panel').waitFor();
  const said = (await panel.innerText()).replace(/\s+/g, ' ');
  for (const part of ['10 live here, about', 'With fewer bots the ship still works', 'Makes 90 energy each second', 'Flying up to', 'You can build with less.', 'Thrust to weight', 'to each side', 'There is no number it has to reach.', ...(match ? ['with what is aboard now'] : ['without cargo'])])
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
  await tap(p, 'resetPlan', '.panels');
  if (match) await tap(p, 'yes');
  assert.deepEqual(await says(), first);
  assert.deepEqual(await pieces(p), base);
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
      await play(p, name + '-blueprint', false);
      await tap(p, 'leaveGrid');
      await tap(p, 'home');
      await solo(p, 7, 0);
      await tap(p, 'build');
      await play(p, name + '-match', true);
      await context.close();
    }),
  );
  assert.deepEqual(errors, []);
  console.log('PASS bots, power and thrust in both builders,', engine.name());
} finally {
  await browser.close();
  await server.close();
}
process.exit();
