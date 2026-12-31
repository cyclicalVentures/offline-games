/** A fabricator that stopped at its limit says so: a mint sign on the room from near and far, its own words with the
 * count in the panel and in the list of rooms, apart from missing goods and a switch. A limit can be typed while
 * batches start and end. It goes on by itself below the limit, and a saved match shows the same.
 * --webkit runs it in WebKit, WIDTH=568, 844 or 956 on one phone. BELT_SHOTS keeps the pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { choices, enterAmount, action, choose, observe, tap } from './belt-foundry-input';
import { freeze, launch, shot, site, solo, unfreeze } from './belt-foundry-play';
import { looks } from '../src/games/belt-foundry/ui/workshops';

const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const signs = (p: Page) => p.evaluate(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1').map((r) => r.signs.map((s) => (typeof s.mark === 'string' ? s.mark : s.mark.good) + (s.note ? ' ' + s.note : ''))));
/** How much of the ring of the sign is mint, from 0 to 1, at the place in the room where a sign belongs. */
const ring = (p: Page, nth: number, px: number) =>
  p.evaluate(
    ([nth, px, at]) => {
      const room = window.watchBelt.rooms.filter((r) => r.type === 'fab1')[nth];
      const el = document.querySelector<HTMLCanvasElement>('.bf canvas[data-surface=map]')!;
      const box = el.getBoundingClientRect(),
        k = el.width / box.width;
      const r = Math.max(12, Math.min(25, 5.5 + px * 0.62)) * 0.55 * k;
      const size = Math.ceil(2 * r + 6 * k);
      // The small fabricator has its signs a little above its middle and to the right.
      const [x, y] = [room.x + (at.x - 1) * px, room.y + (at.y - 1) * px];
      const [left, top] = [Math.round((x - box.left) * k - size / 2), Math.round((y - box.top) * k - size / 2)];
      const { data } = el.getContext('2d')!.getImageData(left, top, size, size);
      const mint = (x: number, y: number) => {
        const i = (Math.round(y) * size + Math.round(x)) * 4;
        return data[i + 1] > 200 && data[i] < 170 && data[i + 2] > 130 && data[i + 2] < 235 && data[i + 1] - data[i] > 60;
      };
      let best = 0;
      for (let cy = r; cy < size - r; cy++)
        for (let cx = r; cx < size - r; cx++) {
          let n = 0;
          for (let a = 0; a < 24; a++) n += +mint(cx + r * Math.cos((a * Math.PI) / 12), cy + r * Math.sin((a * Math.PI) / 12));
          best = Math.max(best, n / 24);
        }
      return best;
    },
    [nth, px, looks.fab1.sign] as const,
  );
async function open(p: Page) {
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
}
/** Taps the room on the map, so that its panel opens. */
async function room(p: Page, nth: number) {
  await p.evaluate(() => window.watchBelt.lookAt(undefined, 30));
  const at = await p.evaluate((n) => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[n], nth);
  await p.touchscreen.tap(at.x, at.y);
  await choices(p, 'recipe').waitFor();
}
try {
  for (const [width, height] of [
    [844, 390],
    [568, 320],
    [956, 440],
  ]) {
    if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    let p = await context.newPage();
    const name = (n: string) => `limit-${width}-${engine.name()}-${n}`;
    await launch(p, url, errors);
    await solo(p, 7, 0);
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-limit')).saveWorks(), '/tests/belt-foundry-ui-limit.ts');
    await p.close();
    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await open(p);
    await p.waitForFunction(() => window.watchBelt.rooms.some((r) => r.signs.some((s) => s.mark === 'limit')));
    const [full, lacks, off] = await signs(p);
    assert.deepEqual([full, lacks, off[0]], [['limit 40/40'], ['copper'], 'off']);
    assert(!off.join().includes('limit'));

    // On the map, from close up to so far away that a room is a few points wide.
    await freeze(p);
    for (const px of [54, 30, 18, 12, 7]) {
      await p.evaluate((px) => {
        const { watchBelt } = window;
        watchBelt.lookAtRoom(watchBelt.rooms.filter((r) => r.type === 'fab1')[1].id, px);
        watchBelt.unfocus();
      }, px);
      await p.waitForTimeout(150);
      const [own, other, still] = [await ring(p, 0, px), await ring(p, 1, px), await ring(p, 2, px)];
      await shot(p, name('map-' + px));
      assert(own > 0.7, `${px} points a cell: the ring shows ${own}`);
      // Far away the rooms stand so close that the next sign gets into the picture.
      if (px >= 18) assert(other < 0.6 && still < 0.6, `${px} points a cell: others have a mint ring as well, ${other} and ${still}`);
    }
    await unfreeze(p);

    // In the panel, and in the list of rooms for everybody who does not see the picture.
    await room(p, 0);
    const reason = p.locator('.sheet .reason');
    assert.match((await reason.allInnerTexts()).join('|').replace(/\s+/g, ' '), /^ ?Production limit reached ?This ship has 40 steel, and your limit is 40\. It goes on by itself when there are fewer\.$/);
    await shot(p, name('panel'));
    await tap(p, 'close');
    await tap(p, 'systems');
    const row = p.getByRole('button', { name: /Fabricator I Production limit reached/i });
    assert.equal(await row.count(), 1);
    const box = (await row.boundingBox())!;
    const inside = await row.evaluate((e) => [...e.children].every((c) => (c as HTMLElement).scrollWidth <= (c as HTMLElement).clientWidth + 1));
    assert(inside && box.x + box.width <= width, 'the words fit into the row');
    await row.scrollIntoViewIfNeeded();
    await shot(p, name('list'));
    await tap(p, 'close');

    // A higher limit is typed while batches start and end. The field stays, and so does the in-game keypad.
    await room(p, 0);
    await p.locator('.sheet .advanced summary').tap();
    const field = p.locator('[name=limit]');
    await field.scrollIntoViewIfNeeded();
    await enterAmount(p, 'limit', '46');
    await tap(p, 'limit');
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.length === 0);
    await field.tap();
    await p.keyboard.press('5');
    await p.evaluate(() => {
      const el = document.querySelector('.number-pad[open] :focus')!;
      Object.assign(window, { lost: 0 });
      el.addEventListener('blur', () => Object.assign(window, { lost: 1 }));
    });
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.some((s) => s.note === '46/46'), undefined, { timeout: 40000 });
    assert.equal(await p.evaluate(() => (window as unknown as { lost: number }).lost), 0, 'the field lost the focus when the batch ended');
    await p.keyboard.press('2');
    await p.keyboard.press('Enter');
    assert.equal(await field.inputValue(), '52');
    await tap(p, 'limit');
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.some((s) => s.note === '52/52'), undefined, { timeout: 40000 });
    // Without a limit the word never comes up.
    await tap(p, 'unlimited');
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.length === 0);
    await p.waitForTimeout(1500);
    assert.deepEqual((await signs(p))[0], []);
    assert(!(await p.locator('.sheet').innerText()).includes('limit reached'));
    await field.scrollIntoViewIfNeeded();
    await enterAmount(p, 'limit', '40');
    await tap(p, 'limit');
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.some((s) => s.mark === 'limit'), undefined, { timeout: 40000 });
    await tap(p, 'close');

    // Steel is thrown out. It goes on by itself up to the limit, and stops there again.
    await tap(p, 'cargo');
    await tap(p, 'jettison');
    await choose(p, 'discardKind', 'steel');
    await enterAmount(p, 'discard', '30');
    await shot(p, name('throw-out'));
    await tap(p, 'releaseCargo');
    await tap(p, 'yes');
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.length === 0);
    await p.waitForFunction(() => window.watchBelt.rooms.filter((r) => r.type === 'fab1')[0].signs.some((s) => s.mark === 'limit'), undefined, { timeout: 60000 });
    const now = await signs(p);
    assert.match(now[0][0], /^limit 4\d\/40$/);

    // Closed and opened again.
    if (await action(p, 'close').count()) await tap(p, 'close');
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    await p.close();
    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await open(p);
    assert.deepEqual(await signs(p), now);
    await context.close();
    console.log('PASS limit', engine.name(), width);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
