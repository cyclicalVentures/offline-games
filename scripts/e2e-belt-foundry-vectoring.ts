/** Run serially. --webkit selects WebKit, --desktop selects the wide viewport. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright-core';
import { launch, shot, site, solo } from './belt-foundry-play';
import { grid, observe, pieces, reveal, tap } from './belt-foundry-input';
import { STARTER } from '../src/games/belt-foundry/shared';
import { SHUTTLE } from '../src/games/belt-foundry/shared/colony-practice';
import { tripShip } from '../tests/belt-foundry/colony/trip-ships';
import { emptyTrip } from '../src/games/belt-foundry/core/empty-trip';
import { tripText } from '../src/games/belt-foundry/ui/trip-meter';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const desktop = process.argv.includes('--desktop');
const [width, height] = desktop ? [1366, 768] : [667, 375];
const server = await site();
const browser = await engine.launch();
const label = engine.name() + '-' + width;
const errors: string[] = [];
try {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: desktop ? 1 : 2, isMobile: !desktop, hasTouch: true, serviceWorkers: 'block' });
  await p.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Object.defineProperty(Worker.prototype, 'postMessage', { value(...args: Parameters<typeof send>) {
      if (Array.isArray(args[0]) && args[0][0]?.type) performance.mark('layout-sent');
      send.apply(this, args);
    } });
  });
  await launch(p, server.resolvedUrls!.local[0], errors);
  await solo(p);
  await observe(p);
  const sent = () => p.evaluate(() => performance.getEntriesByName('layout-sent').length);
  const ready = async () => {
    await p.waitForFunction(() => /^\d+:\d\d\.\d$/.test(document.querySelector('.trip-time b')?.textContent ?? ''), undefined, { timeout: 15000 });
    return p.locator('.trip-time b').innerText();
  };
  const start = Date.now();
  await tap(p, 'build');
  const first = await ready();
  const opened = Date.now() - start;
  const draft = await pieces(p);
  assert.equal(first, tripText(emptyTrip(draft)));
  assert.equal(await sent(), 1);
  assert.match(await p.locator('.trip-time').innerText(), /1,000-cell trip \(empty\)/);
  const meter = (await p.locator('.trip-time').boundingBox())!;
  const board = (await p.locator('.drawing canvas').boundingBox())!;
  assert(meter.y + meter.height <= board.y + 1 && meter.x >= 0 && meter.x + meter.width <= width + 1);
  await shot(p, label + '-trip');
  assert(!draft.some(m => m.type === 'reactionWheel'));
  await reveal(p, 'category:Command');
  await tap(p, 'partInfo:reactionWheel');
  await p.locator('[data-do="use:reactionWheel"]').waitFor();
  const sheet = await p.locator('.sheet').innerText();
  for (const detail of ['Reaction wheel', '2 × 2 cells', '1200', '8 energy/s', '225'])
    assert(sheet.replaceAll(',', '').includes(detail), detail + ' in ' + sheet);
  await shot(p, label + '-wheel');
  await tap(p, 'close');
  await reveal(p, 'category:Propulsion');
  for (const [engine, power, ramp, push, tilt] of [
    ['thruster', 20, 0.2, 130, 25], ['mediumThruster', 85, 0.8, 600, 15], ['largeThruster', 200, 1.6, 1560, 10],
  ] as const) {
    await tap(p, 'partInfo:' + engine);
    await p.locator('[data-do="use:' + engine + '"]').waitFor();
    const card = (await p.locator('.sheet').innerText()).replaceAll(',', '');
    for (const detail of [power + ' energy/s at full push', 'Time to full thrust', ramp + ' s', push + ' push', '±' + tilt + '°'])
      assert(card.includes(detail), detail + ' in ' + card);
    await shot(p, label + '-' + engine);
    await tap(p, 'close');
  }
  await reveal(p, 'category:Structure');
  await tap(p, 'part:corridor');
  await p.waitForTimeout(400);
  assert.equal(await sent(), 1, 'a preview is not an edit');
  const at = await grid(p, -5, -3);
  await p.touchscreen.tap(at.x, at.y);
  await tap(p, 'clearTool');
  const edited = await pieces(p);
  assert.equal(edited.length, draft.length + 1);
  const second = await ready();
  assert.equal(second, tripText(emptyTrip(edited)));
  assert.equal(await sent(), 2);
  await tap(p, 'undo');
  assert.equal(await ready(), first);
  await tap(p, 'redo');
  assert.equal(await ready(), second);
  await p.waitForTimeout(420);
  assert.equal(await sent(), 2, 'undo and redo should hit the rules/layout cache');
  const rendered = await p.evaluate(async path => {
    const api = await import(path);
    return { ...api.angles(), png: api.sample() };
  }, '/tests/belt-foundry/browser/vectoring.ts');
  const { png, ...angles } = rendered;
  assert.equal(angles.cases, 288);
  assert(angles.maxError < 0.001, String(angles.maxError));
  if (process.env.BELT_SHOTS) await writeFile(process.env.BELT_SHOTS + '/' + label + '-nozzles.png', Buffer.from(png.split(',')[1], 'base64'));
  console.log(JSON.stringify({ label, first, second, opened, meter, board, angles }));
  const worker = p.workers().find(w => w.url().includes('empty-trip-worker'))!;
  assert(worker);
  await worker.evaluate('globalThis.__name = f => f');
  const profiles = { starter: STARTER.modules, shuttle: SHUTTLE.modules, express: tripShip('express'), liner: tripShip('liner') };
  const measurements = await worker.evaluate(async ({ path, profiles }) => {
    const { emptyTrip } = await import(path);
    const rows = [];
    for (const [name, modules] of Object.entries(profiles)) {
      const ms = [];
      let result;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        result = emptyTrip(modules, start + 6000);
        ms.push(Math.round(performance.now() - start));
      }
      rows.push({ name, parts: modules.length, result, ms });
    }
    return rows;
  }, { path: '/src/games/belt-foundry/core/empty-trip.ts', profiles });
  console.log(JSON.stringify({ label, measurements }));
  for (const row of measurements) assert(row.result.ticks > 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
