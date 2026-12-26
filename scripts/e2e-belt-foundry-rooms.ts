/** Rooms, doors and floors on the phone: the ship a match starts with, a larger
 * one with armor, damage and a part no bot can walk to, and both in the builder.
 * Storage rooms that are empty, mixed, full and turned, and bots at work in them.
 * The same taps every time, so that two builds can be laid side by side.
 * BELT_SHOTS keeps the pictures. --webkit runs it in WebKit. */
import { chromium, webkit, type BrowserContext, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { action, grid, observe, pieces, tap } from './belt-foundry-input';
import { launch, mode, site, shot, solo } from './belt-foundry-play';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const settle = (p: Page) => p.waitForTimeout(300);
/** Nothing changes any more, so that pictures of two builds show the same moment. */
async function freeze(p: Page) {
  await tap(p, 'menu');
  await tap(p, 'pause');
  await tap(p, 'close');
}
/** Continues the saved match in a new tab. */
async function reopen(context: BrowserContext) {
  const p = await context.newPage();
  await launch(p, url, errors);
  await observe(p);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  return p;
}
/** Takes a piece out of the hall with the bot paths on, and puts it back. */
async function follows(p: Page, name: string) {
  const key = async () => (await p.locator('.drawing .paths-key').innerText()).replace(/\s+/g, ' ');
  assert(!(await p.locator('.drawing .paths-key').isVisible()), 'off until asked for');
  await tap(p, 'paths');
  assert.equal(await key(), 'Bots walk here');
  const from = await grid(p, -5, 0),
    to = await grid(p, -3, 3);
  const before = await pieces(p);
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(to.x, to.y, { steps: 6 });
  await settle(p);
  // Still held, and the ship is in pieces.
  assert.equal(await key(), 'Bots walk here Cut off');
  await shot(p, name);
  await p.mouse.move(from.x, from.y, { steps: 6 });
  await p.mouse.up();
  assert.deepEqual(await pieces(p), before);
  assert.equal(await key(), 'Bots walk here');
  await tap(p, 'paths');
  if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
}
/** Opens the ship's panel and switches the bot paths on, if there are any. */
async function switches(p: Page) {
  await tap(p, 'systems');
  const row = action(p, 'paths');
  if (!(await row.count())) return false;
  assert.equal(await row.getAttribute('aria-pressed'), 'false', 'off until asked for');
  await row.tap();
  assert.equal(await row.getAttribute('aria-pressed'), 'true');
  await settle(p);
  assert.equal((await p.locator('.flight-ui .paths-key').innerText()).replace(/\s+/g, ' '), 'Bots walk here Cut off');
  return true;
}
try {
  for (const [width, height] of [
    [956, 440],
    [568, 320],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const name = (n: string) => `${width}-${n}-${engine.name()}`;
    const large = width > 700;
    let p = await context.newPage();
    await launch(p, url, errors);
    await solo(p, 7, 1);
    await observe(p);
    await tap(p, 'center');
    await p.waitForTimeout(3200);
    await freeze(p);
    await settle(p);
    await shot(p, name('start'));
    await tap(p, 'build');
    await settle(p);
    await shot(p, name('start-builder'));
    if (await action(p, 'paths').count()) await follows(p, name('dragging'));
    await tap(p, 'leaveGrid');
    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();
    await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-rooms')).saveRooms(), '/tests/belt-foundry-ui-rooms.ts');
    await p.close();
    p = await reopen(context);
    await tap(p, 'center');
    await freeze(p);
    await settle(p);
    await shot(p, name('ship'));
    // The damaged reactor, picked by hand where rooms are large enough for a finger.
    if (large) {
      const hurt = await p.evaluate(() => window.watchBelt.room('reactor', true));
      await p.touchscreen.tap(hurt.x, hurt.y);
    } else {
      await tap(p, 'systems');
      await p
        .locator('.sheet')
        .getByRole('button', { name: /Reactor/ })
        .first()
        .tap();
    }
    await p.locator('.sheet h2').filter({ hasText: 'Reactor' }).waitFor();
    await settle(p);
    await shot(p, name('picked'));
    await tap(p, 'close');
    if (large) {
      for (const n of ['near', 'close']) {
        await tap(p, 'in');
        await settle(p);
        await shot(p, name(n));
      }
      await tap(p, 'center');
      for (const n of ['out', 'far']) {
        await tap(p, 'out');
        await settle(p);
        await shot(p, name(n));
      }
      await tap(p, 'center');
    }
    // Bot paths, where this build has them.
    if (await switches(p)) {
      await tap(p, 'close');
      await settle(p);
      await shot(p, name('paths'));
      if (large) {
        await tap(p, 'in');
        await settle(p);
        await shot(p, name('paths-near'));
        await tap(p, 'center');
      }
    } else await tap(p, 'close');
    // Counts in the room are small, or gone from far away. The panel of the room has every number.
    await tap(p, 'systems');
    await p
      .locator('.sheet')
      .getByRole('button', { name: /Storage room/ })
      .first()
      .tap();
    await p.locator('.sheet h2').filter({ hasText: 'Storage room' }).waitFor();
    const { total, kinds } = await p.evaluate(() => {
      const { stacks, size } = Object.values(window.watchBelt.ship!.modules).find((m) => m.storage)!.storage!;
      const held = stacks.filter((s) => !!s);
      const kinds: Record<string, number> = {};
      for (const [good, n] of held) kinds[good] = (kinds[good] ?? 0) + n;
      return { total: `${held.reduce((sum, [, n]) => sum + n, 0)} / ${size * stacks.length} units`, kinds: Object.values(kinds) };
    });
    const said = await p.locator('.sheet').innerText();
    assert(said.includes(total), said);
    for (const n of kinds) assert.match(said, new RegExp(`\\b${n}\\b`));
    await shot(p, name('stock'));
    await tap(p, 'close');
    await tap(p, 'build');
    await settle(p);
    if (await action(p, 'paths').count()) {
      await shot(p, name('builder-paths'));
      // Switched off here, it is off in the live game as well, and stays that way.
      assert.equal(await action(p, 'paths').getAttribute('aria-pressed'), 'true');
      await tap(p, 'paths');
      assert(!(await p.locator('.drawing .paths-key').isVisible()));
      await settle(p);
    }
    await shot(p, name('builder'));
    await tap(p, 'fold');
    await tap(p, 'fitGrid');
    await settle(p);
    await shot(p, name('builder-wide'));
    const paths = await action(p, 'paths').count();
    if (paths) await tap(p, 'paths');
    await p.close();
    p = await reopen(context);
    const key = p.locator('.flight-ui .paths-key');
    if (paths) {
      // The phone remembers the switch.
      assert.match(await key.innerText(), /Bots walk here/);
      await tap(p, 'systems');
      await tap(p, 'paths');
      await tap(p, 'close');
      assert(!(await key.isVisible()));
    }
    await tap(p, 'center');
    if (large) {
      await tap(p, 'in');
      await tap(p, 'in');
    }
    if (await p.locator('.hud').getByText('Paused').count()) {
      await tap(p, 'menu');
      await tap(p, 'resume');
      if (await action(p, 'close').count()) await tap(p, 'close');
    }
    // Two moments out of a running match, as drawn: a bot takes something from a stack, another one puts something down.
    for (const what of ['pickUp', 'putDown'] as const) {
      const { image, goods } = await p.evaluate(async (what) => {
        const map = document.querySelector<HTMLCanvasElement>('canvas[data-surface=map]')!;
        const until = performance.now() + 45000;
        while (performance.now() < until) {
          await new Promise(requestAnimationFrame);
          const { ship, view } = window.watchBelt;
          for (const { act, step } of Object.values(view.bots)) {
            if (step !== 'working' || act?.do !== what || act.at === 'depot' || !('module' in act.at) || view.tick <= act.start + 1) continue;
            const room = ship!.modules[act.at.module];
            const r = map.getBoundingClientRect();
            const [at] = window.watchBelt.rooms.filter((m) => m.id === (act.at as { module: number }).module);
            if (room?.storage && at && at.x > r.left + 90 && at.x < r.right - 90 && at.y > 90 && at.y < r.bottom - 90)
              return { image: map.toDataURL(), goods: act.good };
          }
        }
        throw Error('No bot at a store');
      }, what);
      assert(goods);
      if (process.env.BELT_SHOTS) await writeFile(`${process.env.BELT_SHOTS}/${name(what)}.png`, Buffer.from(image.split(',')[1], 'base64'));
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name());
} finally {
  await browser.close();
  await server.close();
}
