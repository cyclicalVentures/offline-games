/** The quasar in a real match, by touch, on a phone and on a small phone:
 * - from the beginning the whole belt shows it and how far its bolts go, with words;
 * - a finger over that place, the order itself, the flight orders and a rock there each say it in one line;
 * - bolts end at the shield, the ship or the rock, and a pause holds them still;
 * - the alert about a hit leads to the ship.
 * COST=1 also measures what a picture costs with and without it. --webkit runs it in WebKit, WIDTH=568 or 844 on one
 * phone. BELT_SHOTS keeps the pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { CELL } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site, solo } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';

const LINE = 'Quasar bolts reach here · No working shield';
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const settle = (p: Page) => p.waitForTimeout(300);

async function start(p: Page) {
  await launch(p, url, errors);
  // WebKit without a graphics card draws a few pictures a second.
  p.setDefaultTimeout(40000);
}
/** Pauses in the very step in which a bolt has just struck this, and puts the pause card away. Says where that was. */
async function strike(p: Page, on: string, ship: string) {
  const at = await p.evaluate(
    ([on, name]) =>
      new Promise<{ x: number; y: number } | null>((found) => {
        const { watchBelt } = window;
        const begin = watchBelt.view.tick;
        const look = () => {
          const { view } = watchBelt;
          const own = Object.values(view.ships).find((s) => s.name === name)!;
          const hit = Object.values(view.bolts ?? {}).find(
            ({ end }) => end?.on === on && view.tick - end.tick <= 1 && (on === 'rock' || Math.hypot(end.x - own.x, end.y - own.y) < own.radius + 12000),
          );
          if (!hit && view.tick - begin < 1500) return void setTimeout(look, 15);
          if (hit) document.querySelector<HTMLElement>('.bf [data-do="pause"]')!.click();
          found(hit?.end ?? null);
        };
        look();
      }),
    [on, ship] as const,
  );
  assert(at, 'no bolt struck a ' + on);
  await tap(p, 'hide');
  await p.locator('.holding .hold').waitFor({ state: 'hidden' });
  return at;
}
async function onward(p: Page) {
  await tap(p, 'hold');
  await tap(p, 'resume');
  await p.locator('.holding .hold').waitFor({ state: 'hidden' });
}
const close = async (p: Page) => {
  if (await action(p, 'close').count()) await tap(p, 'close');
};
const says = (p: Page) => p.locator('.bf .toast').innerText();

try {
  for (const [width, height] of [
    [844, 390],
    [568, 320],
  ]) {
    if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const name = (n: string) => `quasar-${width}-${engine.name()}-${n}`;
    let p = await context.newPage();
    await start(p);
    await observe(p);
    await solo(p, 7, 0);
    await p.waitForFunction(() => window.watchBelt.view.tick > 3);
    const quasar = await p.evaluate(() => window.watchBelt.view.map.quasar!);
    assert(quasar, 'this map has a quasar');

    // Nobody has been near it.
    assert.deepEqual(await p.evaluate(() => window.watchBelt.view.bolts ?? {}), {});
    await tap(p, 'fit');
    await settle(p);
    await shot(p, name('belt'));

    // Where a finger would send the ship.
    const spot = { x: quasar.x + 60 * CELL, y: quasar.y + 90 * CELL };
    const aim = await p.evaluate((at) => window.watchBelt.place(at), spot);
    await tap(p, 'move');
    const words = p.locator('.bf .orders .instruction');
    assert.match(await words.innerText(), /^Tap where to go/);
    const hand = await fingers(p);
    await hand.down({ x: aim.x + 3, y: aim.y });
    await hand.slide(aim, 2);
    await p.waitForFunction(() => /^Quasar/.test(document.querySelector('.bf .orders .instruction')!.textContent!));
    assert.equal(await words.innerText(), LINE);
    await shot(p, name('aim'));
    await hand.up();
    await p.waitForFunction(() => /Quasar/.test(document.querySelector('.bf .toast')!.textContent!));
    assert.equal(await says(p), LINE);
    await shot(p, name('sent'));
    assert(!(await p.locator('dialog[open]').count()), 'no dialog in the way');
    await tap(p, 'route');
    assert((await p.locator('.sheet').innerText()).includes(LINE));
    await shot(p, name('orders'));
    await tap(p, 'pop');
    await p.waitForFunction((line) => !document.querySelector('.sheet')!.textContent!.includes(line), LINE);
    await close(p);

    await tap(p, 'menu');
    await tap(p, 'exit');
    await action(p, 'slots').waitFor();

    // Beside it, with a shield and without.
    await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-quasar')).saveQuasar(), '/tests/belt-foundry-ui-quasar.ts');
    await p.close();
    p = await context.newPage();
    await start(p);
    await observe(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await tap(p, 'resume');
    await p.locator('canvas[data-surface=map]').waitFor();
    await p.waitForFunction(() => !!window.watchBelt?.ship);
    if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
    const ids = await p.evaluate(() => Object.fromEntries(Object.entries(window.watchBelt.view.ships).map(([id, s]) => [s.name, +id])));
    const look = (ship: string, px: number) => p.evaluate(([id, px]) => window.watchBelt.lookAt(id, px), [ids[ship], px] as const);
    const face = () => p.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas[data-surface=map]')!.toDataURL());

    await look('Runner', 13);
    await strike(p, 'ship', 'Runner');
    await shot(p, name('ship'));
    // A pause holds everything.
    const still = await face();
    await p.waitForTimeout(700);
    assert.equal(await face(), still, 'the paused picture moved');
    await p.evaluate((at) => window.watchBelt.lookAtPlace(at, 1.2), quasar);
    await settle(p);
    await shot(p, name('around'));
    await onward(p);
    await settle(p);
    assert.notEqual(await face(), await (await p.waitForTimeout(700), face()), 'the picture goes on');

    await look('Miner', 13);
    await strike(p, 'shield', 'Miner');
    await shot(p, name('shield'));
    await p.evaluate((at) => window.watchBelt.lookAtPlace(at, 4), quasar);
    await settle(p);
    await shot(p, name('close'));
    await tap(p, 'fit');
    await settle(p);
    await shot(p, name('belt-bolts'));
    await onward(p);

    // A rock there, and a ship without a shield.
    await p.evaluate((at) => window.watchBelt.lookAtPlace(at, 1.4), quasar);
    const rock = await p.evaluate(({ x, y }) => {
      const { watchBelt } = window;
      const [near] = Object.values(watchBelt.view.rocks)
        .filter((r) => Math.hypot(r.x - x, r.y - y) < 140000)
        .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y));
      return watchBelt.place(near);
    }, quasar);
    await p.touchscreen.tap(rock.x, rock.y);
    await p.locator('.sheet').waitFor();
    assert((await p.locator('.sheet').innerText()).includes(LINE), await p.locator('.sheet').innerText());
    await shot(p, name('rock'));
    await close(p);

    // It gets told, and the alert leads there.
    await tap(p, 'ships');
    await tap(p, 'choose:' + ids.Miner);
    // The same place for a ship with a shield.
    await p.evaluate((at) => window.watchBelt.lookAtPlace(at, 1.4), quasar);
    await tap(p, 'move');
    const there = await p.evaluate(({ x, y }) => window.watchBelt.place({ x, y: y - 40000 }), quasar);
    await p.touchscreen.tap(there.x, there.y);
    await p.waitForFunction(() => /Quasar/.test(document.querySelector('.bf .toast')!.textContent!));
    assert.equal(await says(p), 'Quasar bolts reach here');
    await shot(p, name('shielded-sent'));
    await tap(p, 'stop');
    // A small phone has the alerts in the menu.
    if (!(await action(p, 'alerts').count())) await tap(p, 'menu');
    await tap(p, 'alerts');
    const alert = p.locator('.sheet button', { hasText: 'Runner hit by a quasar bolt' }).first();
    await alert.waitFor();
    await shot(p, name('alerts'));
    await alert.tap();
    await p.waitForFunction((id) => window.watchBelt.view.ships[id] === window.watchBelt.ship, ids.Runner);
    await settle(p);
    await shot(p, name('alert-ship'));
    await close(p);

    if (process.env.COST) {
      const views = [
        ['near a ship', () => look('Miner', 13)],
        ['the whole ring', () => p.evaluate((at) => window.watchBelt.lookAtPlace(at, 1.2), quasar)],
        ['on the quasar', () => p.evaluate((at) => window.watchBelt.lookAtPlace(at, 13), quasar)],
        ['the whole belt', () => tap(p, 'fit')],
      ] as const;
      for (const [what, go] of views) {
        // With the picture held still, so that both draw the same.
        await go();
        await strike(p, 'rock', 'Miner');
        const cost = await p.evaluate(
          async ([bolts, belt]) => {
            const { Bolts } = (await import(bolts)) as typeof import('../src/games/belt-foundry/ui/bolts');
            const { Belt } = (await import(belt)) as typeof import('../src/games/belt-foundry/ui/belt');
            const [draw, ground] = [Bolts.prototype.draw, Reflect.get(Belt.prototype, 'quasar')];
            const { watchBelt } = window;
            return {
              bolts: Object.keys(watchBelt.view.bolts ?? {}).length,
              ...watchBelt.compare((on) => {
                Bolts.prototype.draw = on ? draw : () => {};
                Reflect.set(Belt.prototype, 'quasar', on ? ground : () => []);
              }),
            };
          },
          ['/src/games/belt-foundry/ui/bolts.ts', '/src/games/belt-foundry/ui/belt.ts'] as const,
        );
        await onward(p);
        const { framesPerSecond, renderP95ms, ticksPerSecond } = await p.evaluate(() => window.watchBelt.profile(4000));
        console.log(engine.name(), width, what, JSON.stringify({ ...cost, framesPerSecond, renderP95ms, ticksPerSecond }));
      }
    }
    await context.close();
    console.log(`PASS ${engine.name()} ${width}x${height}`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
