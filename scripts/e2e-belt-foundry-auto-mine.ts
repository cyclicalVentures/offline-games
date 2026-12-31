/** A new solo match on a small phone, with taps only. From an asteroid on the map to Auto mine, real ore aboard,
 * a manual Move that stops it, Resume all, and the same list after the game was closed and opened again. */
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import type { OwnShipView } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { colonyGame, launch, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const colony = process.argv.includes('--colony');
const name = colony ? 'colony' : 'warp';
const errors: string[] = [];
const server = await site('dev', colony ? [colonyGame()] : []);
const browser = await chromium.launch();
const good = (what: string) => console.log('  ✓', what);
const own = (p: Page) => p.evaluate(() => {
  const v = window.watchBelt.view, id = Number(Object.keys(v.ships).find((k) => { const s = v.ships[+k]; return s.own && Object.values(s.modules).some((m) => m.type === 'drill'); }));
  const s = v.ships[id] as OwnShipView;
  return { id, x: s.x, y: s.y, tick: v.tick, route: s.route.map((w) => ({ kind: w.kind, target: w.target })), stock: s.cargo.stock,
    jobs: (s.automation?.jobs ?? []).map((j) => ({ plan: j.plan, active: j.active, paused: j.paused, status: j.status })) };
});
/** Looks at something until it is so, and says what it was when it never came. */
const until = async (p: Page, what: string, ready: (s: Awaited<ReturnType<typeof own>>) => boolean, seconds = 40) => {
  for (let i = 0; i < seconds * 4; i++) {
    const s = await own(p);
    if (ready(s)) return s;
    await p.waitForTimeout(250);
  }
  assert.fail(what + ': ' + JSON.stringify(await own(p)));
};
try {
  const p = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const cdp = await p.context().newCDPSession(p);
  await launch(p, server.resolvedUrls!.local[0], errors);
  const size = (w: number, h: number, edge: number) => viewport(p, cdp, w, h, edge);
  let area = await size(568, 320, 0);
  const look = async (stage: string, primary = '') => {
    await p.waitForTimeout(250);
    await shot(p, name + '-' + stage);
    const issues = await flaws(p, area, primary);
    errors.push(...issues.map((issue) => name + ' ' + stage + ' ' + issue));
  };
  await tap(p, 'solo');
  await tap(p, 'rivals:0');
  await p.locator('[name=seed]').fill('7');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await observe(p);
  await p.waitForFunction(() => { try { return !!window.watchBelt.ship; } catch { return false; } });
  if (await action(p, 'close').count()) await tap(p, 'close');

  // The opening order is under way. Tap its rock on the map.
  const first = await until(p, 'opening order', (s) => s.route[0]?.kind === 'mine');
  const rock = first.route[0].target!;
  const at = await p.evaluate((id) => {
    const r = window.watchBelt.view.rocks[id];
    window.watchBelt.lookAtPlace({ x: r.x, y: r.y }, 4);
    return window.watchBelt.place({ x: r.x, y: r.y });
  }, rock);
  await p.touchscreen.tap(at.x, at.y);
  await action(p, 'automation:mine:' + rock).waitFor();
  await look('asteroid', 'automation:mine:' + rock);
  await tap(p, 'automation:mine:' + rock);
  await p.locator('.auto-ores').waitFor();
  const picked = () => p.locator('.auto-ores [aria-pressed=true]').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
  assert.deepEqual(await picked(), ['Iron ore, priority 1', 'Carbon, priority 2']);
  // Carbon first now, then iron.
  await tap(p, 'autoOre:iron');
  await tap(p, 'autoOre:iron');
  assert.deepEqual(await picked(), ['Iron ore, priority 2', 'Carbon, priority 1']);
  await look('ores', 'auto:submit');
  await tap(p, 'auto:submit');
  const listed = await until(p, 'two jobs', (s) => s.jobs.length === 2, 10);
  assert.deepEqual(listed.jobs.map((j) => j.plan), ['carbon', 'iron'].map((ore) => ({ kind: 'mine', ore, region: null, to: null })));
  good('an asteroid, its ores, their order and one tap make two jobs');
  await until(p, 'carbon flying', (s) => s.jobs[0].active && s.route[0]?.kind === 'mine', 10);
  await look('list');
  for (const [w, h, edge] of [[844, 390, 47], [360, 800, 24]]) {
    area = await size(w, h, edge);
    await look('list-' + w);
    for (const line of await p.locator('.auto-list .auto-label b').evaluateAll((all) => all.map((b) => b.getClientRects().length + ' ' + b.getBoundingClientRect().height)))
      assert.ok(Number(line.split(' ')[1]) < 26, 'a title breaks at ' + w + ': ' + line);
  }
  area = await size(568, 320, 0);
  // Back leads to the asteroid it came from.
  await tap(p, 'leaveMarket');
  await action(p, 'automation:mine:' + rock).waitFor();
  await tap(p, 'close');
  const mined = await until(p, 'carbon aboard', (s) => (s.stock.carbon ?? 0) >= 10, 70);
  assert.ok((mined.stock.iron ?? 0) < (mined.stock.carbon ?? 0), JSON.stringify(mined.stock));
  good('carbon comes aboard first: ' + JSON.stringify(mined.stock));

  // A manual Move from the map stops all of it.
  await tap(p, 'move');
  const spot = await p.evaluate(() => {
    const s = window.watchBelt.ship!;
    window.watchBelt.lookAtPlace({ x: s.x, y: s.y }, 4);
    return window.watchBelt.place({ x: s.x, y: s.y });
  });
  await p.touchscreen.tap(spot.x - 110, spot.y + 20);
  const moved = await until(p, 'manual move', (s) => s.route[0]?.kind === 'move', 10);
  assert.deepEqual(moved.jobs.map((j) => [j.paused, j.active, j.status]), [[true, false, 'manualRoute'], [true, false, 'manualRoute']]);
  if (await action(p, 'cancel').count()) await tap(p, 'cancel');
  good('a manual Move pauses both');

  // Closed and opened again, it is all still there.
  await tap(p, 'menu');
  await tap(p, 'save');
  await p.waitForTimeout(600);
  await p.goto('about:blank');
  await p.goto(server.resolvedUrls!.local[0]);
  await p.locator('[data-testid=open-belt-foundry], .bf .home').first().waitFor({ timeout: 30_000 });
  if (!await p.locator('.bf .home').count()) await p.getByTestId('open-belt-foundry').tap();
  await tap(p, 'slots');
  await p.locator('.save .row').first().tap();
  await p.locator('canvas[data-surface=map]').waitFor();
  await observe(p);
  // An opened match waits for its player.
  await tap(p, 'resume');
  await p.waitForFunction(() => { try { return !!window.watchBelt.ship; } catch { return false; } });
  const back = await until(p, 'saved jobs', (s) => s.jobs.length === 2, 10);
  assert.deepEqual(back.jobs.map((j) => [j.plan, j.paused]), moved.jobs.map((j) => [j.plan, j.paused]));
  good('both are there after closing and opening');
  await tap(p, 'automation');
  await action(p, 'auto:resumeAll').waitFor();
  await look('paused', 'auto:resumeAll');
  await tap(p, 'auto:resumeAll');
  await until(p, 'resumed', (s) => s.jobs.every((j) => !j.paused), 10);
  assert.equal(await action(p, 'auto:resumeAll').count(), 0);
  const again = await until(p, 'mining again', (s) => s.jobs[0].active && s.route[0]?.kind === 'mine', 60);
  assert.ok(again.tick > back.tick);
  good('Resume all takes both up again and the ship goes back to mining');
  assert.deepEqual(errors, []);
  console.log('PASS auto mine ' + name);
} catch (e) {
  for (const [i, page] of browser.contexts().flatMap((c) => c.pages()).entries()) {
    await shot(page, name + '-failed-' + i);
    console.log(page.url(), await page.locator('[data-do]:visible, [data-testid]:visible').evaluateAll((all) =>
      all.map((b) => (b as HTMLElement).dataset.do ?? (b as HTMLElement).dataset.testid).join(' ')));
  }
  throw e;
} finally {
  await browser.close();
  await server.close();
}
