/** Four Fathoms through the library. Pause the real animation to inspect
 * travel, timing and the landing frame independently of browser load. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls!.local[0];
const dir = process.env.FOUR_SHOTS;
if (dir) await mkdir(dir, { recursive: true });
const errors: string[] = [];

async function open(p: Page, role = 'local') {
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(url);
  await p.getByTestId('open-four').tap();
  await p.locator('input[name=name]').fill('Harper');
  await p.locator('[data-role=' + role + ']').tap();
  await p.locator('.four-board').waitFor();
  await p.evaluate(() => document.fonts.ready.then(() => true));
}

async function drop(p: Page, col: number) {
  return p.locator('[data-col="' + col + '"]').evaluate(button => {
    (button as HTMLButtonElement).click();
    const disc = document.querySelector<HTMLElement>('.four-cell[data-latest]')!;
    const board = document.querySelector('.four-board')!;
    const motions = board.getAnimations({ subtree: true });
    if (motions.length !== 1 || motions[0].effect?.getComputedTiming().endTime === undefined) throw Error('Expected one disc in flight, got ' + motions.length);
    const [flight] = motions;
    flight.pause();
    const ms = Number(flight.effect!.getComputedTiming().endTime);
    flight.currentTime = 0;
    const start = disc.getBoundingClientRect();
    flight.currentTime = ms * 0.35;
    const middle = disc.getBoundingClientRect();
    flight.currentTime = ms * 0.9999;
    const end = disc.getBoundingClientRect();
    flight.currentTime = ms * 0.55;
    const cells = [...disc.closest('button')!.querySelectorAll('.four-cell')];
    return { ms, from: start.top, mid: middle.top, to: end.top, height: end.height,
      dx: Math.max(Math.abs(start.left - end.left), Math.abs(middle.left - end.left)),
      row: cells.indexOf(disc), top: board.getBoundingClientRect().top };
  });
}
const count = (p: Page) => p.locator('.four-board').evaluate(el => el.getAnimations({ subtree: true }).length);

/** Exercise the real renderer and game with controlled room notifications.
 * Keep the submit promise unresolved until the disc is already in flight. */
async function roomUpdates(p: Page) {
  await p.route('**/src/net/wifi-room.ts*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export async function openWifiRoom(role, name, game, options, changed) {
      const players = [{ name, slot: 0 }, { name: 'Rowan', slot: 1 }];
      game.start(players);
      game.apply(0, Uint8Array.of(16));
      game.apply(1, Uint8Array.of(17));
      const room = {
        started: true, players, seat: 0, status: '', catchingUp: false,
        submit(slot, data) {
          return new Promise(resolve => {
            window.commit = () => { game.apply(slot, data); changed(); };
            window.ack = () => resolve(true);
          });
        },
        async close() {}
      };
      window.reconnect = () => {
        room.catchingUp = true;
        room.status = 'Reconnecting';
        changed();
        game.apply(1, Uint8Array.of(18));
        room.status = '';
        room.catchingUp = false;
        changed();
      };
      return room;
    }`,
  }));
  await open(p, 'host');
  assert.equal(await count(p), 0, 'restored game');
  await p.locator('[data-col="3"]').tap();
  assert.equal(await count(p), 0, 'pending submit');
  const same = await p.evaluate(async () => {
    const room = window as Window & { commit?: () => void; ack?: () => void };
    room.commit!();
    const board = document.querySelector('.four-board')!;
    const flight = board.getAnimations({ subtree: true })[0];
    flight.pause();
    room.ack!();
    await Promise.resolve();
    return board.isConnected && flight === board.getAnimations({ subtree: true })[0];
  });
  assert(same, 'acknowledgement preserved the committed drop');
  await p.evaluate(() => (window as Window & { reconnect?: () => void }).reconnect!());
  assert.equal(await count(p), 0, 'catch-up');
  assert.equal(await p.locator('.four-cell:not([data-seat="0"])').count(), 4);
  assert(await p.locator('[data-col="4"]').isEnabled());
}

async function play(p: Page, engine: string) {
  await open(p);
  const snap = async (name: string) => {
    if (dir) await p.screenshot({ path: dir + '/' + engine + '-' + name + '.png' });
  };
  let last = Infinity;
  for (let row = 5; row >= 0; row--) {
    const path = await drop(p, 3);
    if (row === 5 || row === 0) console.log(engine, path);
    if (row === 5) await snap('fall');
    assert.equal(path.row, row);
    assert(path.dx < 0.5 && path.from + path.height <= path.top + 1);
    assert(path.ms < last && path.ms < 480 && path.ms > 160);
    assert(path.mid > path.from && (path.mid - path.from) / (path.to - path.from) < 0.32);
    last = path.ms;
    if (row === 5) {
      await p.locator('.four-board').evaluate(el => { el.getAnimations({ subtree: true })[0].play(); });
      await p.waitForFunction(() => !document.querySelector('.four-board')!.getAnimations({ subtree: true }).length);
      await snap('landed');
    }
  }
  assert(await p.locator('[data-col="3"]').isDisabled());
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.locator('[data-col="2"]').tap();
  assert.equal(await count(p), 0);
  assert.equal(await p.locator('.four-cell[data-seat="1"]').count(), 4);
  await p.locator('[data-col="1"]').tap();
  await p.locator('[data-col="4"]').tap();
  await p.locator('[data-col="1"]').tap();
  await p.locator('[data-col="5"]').tap();
  assert.equal(await p.locator('.four-win').count(), 4);
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.locator('[data-again]').tap();
  assert.equal(await count(p), 0);
  assert.equal(await p.locator('[data-latest]').count(), 0);
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const viewport = engine === chromium ? { width: 390, height: 844 } : { width: 844, height: 390 };
      const p = await browser.newPage({ viewport, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      await play(p, engine.name());
      await roomUpdates(await browser.newPage({ viewport, isMobile: true, hasTouch: true, serviceWorkers: 'block' }));
      console.log(engine.name(), 'win, rematch, reduced motion, submit, acknowledgement and reconnect passed');
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
