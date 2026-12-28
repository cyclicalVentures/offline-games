/** Run with node --import tsx scripts/e2e-belt-foundry-regions.ts.
 * Read the actual map text calls. Every game input is a launcher or HUD tap. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { site, shot } from './belt-foundry-play';
import { phones, home, joinLobby, key, openBelt } from './belt-foundry-party';
import { observe, pinch, tap } from './belt-foundry-input';

const server = await site('dev');
const errors: string[] = [];
const seats = await phones(2, errors, ['chromium', 'webkit'], { width: 568, height: 320 });
const [host, guest] = seats.map(({ page }) => page);
const pages = [host, guest];

async function overview(p: Page, mode: string) {
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => window.watchBelt.view.tick > 3 && !window.watchBelt.paused);
  if (await key(p, 'close').isVisible()) await tap(p, 'close');
  await p.evaluate(() => document.fonts.ready.then(() => true));
  const places = await p.evaluate(() => {
    const { map } = window.watchBelt.view;
    const { tile, seen } = map.fog;
    const index = (n: number) => Math.floor((n + map.radius) / tile);
    const places = map.regions!.map(({ name, x, y }) => ({ name, x, y, fog: seen[index(y)][index(x)] === '0' }));
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-surface=map]')!;
    const pen = canvas.getContext('2d')!;
    const write = pen.fillText.bind(pen);
    const printed = new Map<string, { name: string; x: number; y: number; w: number }>();
    pen.fillText = (name, x, y, max) => {
      if (places.some((r) => r.name === name)) {
        printed.set(name, { name, x, y, w: pen.measureText(name).width });
        canvas.dataset.names = JSON.stringify([...printed.values()]);
      }
      write(name, x, y, max);
    };
    return places;
  });
  await tap(p, 'fit');
  const paper = p.locator('canvas[data-surface=map][data-names]');
  await paper.waitFor();
  await p.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const drawn = JSON.parse((await paper.getAttribute('data-names'))!) as { name: string; x: number; y: number; w: number }[];
  const label = mode + (p === host ? '-host' : '-guest');
  await shot(p, 'regions-' + label);
  const fog = places.filter((r) => r.fog).map((r) => r.name);
  console.log(label, 'places', places.length, 'unexplored', fog.length, 'painted', drawn.map((r) => r.name));
  assert(fog.some((name) => drawn.some((r) => r.name === name)));
  assert.deepEqual(drawn.map((r) => r.name).sort(), places.map((r) => r.name).sort());
  for (const [i, a] of drawn.entries()) for (const b of drawn.slice(i + 1)) {
    assert(Math.abs(a.y - b.y) >= 17 || Math.abs(a.x - b.x) > (a.w + b.w) / 2);
  }
  if (await key(p, 'in').isVisible()) {
    await tap(p, 'in');
    await tap(p, 'in');
  } else {
    const session = await p.context().newCDPSession(p);
    const mid = { x: p.viewportSize()!.width / 2, y: p.viewportSize()!.height / 2 };
    await pinch(session, mid);
    await session.detach();
  }
  await p.waitForTimeout(350);
  await shot(p, 'regions-' + label + '-closer');
  return places.map(({ name, x, y }) => ({ name, x, y }));
}

try {
  for (const p of pages) p.setDefaultTimeout(60000);
  await guest.setViewportSize({ width: 956, height: 440 });
  await Promise.all(pages.map(async (p, i) => {
    await home(p, server.resolvedUrls!.local[0], seats[i].name);
    await observe(p);
  }));
  await joinLobby(host, [guest]);
  for (const mode of ['warp', 'colony'] as const) {
    for (const p of pages) {
      const role = p === host ? 'host' : 'guest';
      if (mode === 'warp') await openBelt(p, role);
      else await tap(p, role);
      await key(p, 'ready').waitFor();
    }
    await tap(host, 'mode:' + mode);
    await tap(host, 'rivals:0');
    const seed = host.locator('[name=seed]');
    if (await seed.isVisible()) await seed.fill('7');
    for (const p of pages) await tap(p, 'ready');
    await host.locator('[data-do=start]:enabled').waitFor();
    await tap(host, 'start');
    const [a, b] = await Promise.all(pages.map((p) => overview(p, mode)));
    assert.deepEqual(a, b);
    if (mode === 'warp') for (const p of [guest, host]) {
      await tap(p, 'menu');
      await tap(p, 'exit');
      await key(p, 'slots').waitFor();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await Promise.all(seats.map((s) => s.browser.close()));
  await server.close();
}
