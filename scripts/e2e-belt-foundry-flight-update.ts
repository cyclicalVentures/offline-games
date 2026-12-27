/**
 * An installed game gets an update in the middle of a match, while a ship is on its way over two stops.
 *   --from=<files of the installed version, 0.10.1 or later>   BELT_DIST=<files of the new version>   --webkit
 * The final tap leaves the heading to the autopilot. Use --drag to request due north instead.
 * One phone, one origin, the real service worker. The saved match has to be the same byte for byte after
 * the update, go on from the same tick, and the ship has to pass its stops and come to rest at the last.
 * Works with a signed build and with an unsigned one that is only for testing.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { CELL, TURN, distance, turnBetween } from '../src/games/belt-foundry/shared';
import { REST } from '../src/games/belt-foundry/core/rules';
import type { State } from '../src/games/belt-foundry/core/state';
import { tap } from './belt-foundry-input';
import { fingers, wait } from './belt-foundry-touch';

const drag = process.argv.includes('--drag');
const from = process.argv.find((a) => a.startsWith('--from='))?.slice(7);
assert(from, 'Supply --from=<installed version>');
const roots = [resolve(from), resolve(process.env.BELT_DIST ?? 'dist')];
const [old, next] = await Promise.all(roots.map(async (r) => JSON.parse(await readFile(join(r, 'version.json'), 'utf8')).version as string));
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp', '.wasm': 'application/wasm',
};
let root = roots[0];
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url!, 'http://x').pathname.slice('/offline-games/'.length) || 'index.html';
    const bytes = await readFile(join(root, path));
    const headers = { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' };
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
    if (!range) return void res.writeHead(200, headers).end(bytes);
    const [a, b] = [Number(range[1]), Number(range[2])];
    res.writeHead(206, { ...headers, 'content-range': `bytes ${a}-${b}/${bytes.length}` }).end(bytes.subarray(a, b + 1));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/offline-games/`;
const browser = await engine.launch();
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors: string[] = [];
const version = (p: Page) => p.locator('meta[name=last-light-build]').getAttribute('content');
/** The stored match as it is, read only. */
const saved = async (p: Page) => {
  const text = await p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const open = indexedDB.open('offline-games.belt-foundry');
      open.onerror = () => fail(open.error);
      open.onsuccess = () => done(open.result);
    });
    const all = <T>(name: string) =>
      new Promise<T[]>((done, fail) => {
        const query = db.transaction(name).objectStore(name).getAll();
        query.onerror = () => fail(query.error);
        query.onsuccess = () => done(query.result);
      });
    const [checkpoint] = await all<{ rules: string; state: string }>('checkpoints');
    const newer = await all('journal');
    db.close();
    return { ...checkpoint, newer: newer.length };
  });
  return { rules: text.rules, newer: text.newer, text: text.state, state: JSON.parse(text.state) as State };
};
const open = async () => {
  const p = await context.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript('globalThis.__name = f => f');
  await p.goto(url);
  await p.locator('app-update[data-offline-ready=true]').first().waitFor({ state: 'attached', timeout: 45000 });
  return p;
};
try {
  let p = await open();
  assert.equal(await version(p), old);
  await p.getByTestId('open-belt-foundry').tap();
  await tap(p, 'solo');
  await tap(p, 'rivals:1');
  await p.locator('[name=seed]').fill('7');
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await tap(p, 'center');
  await tap(p, 'out');
  await tap(p, 'out');
  await tap(p, 'move');
  await tap(p, 'queue');
  for (const [x, y] of [[560, 130], [640, 230], [420, 300]]) {
    if (drag && x === 420) await (await fingers(p)).drag({ x, y }, { x, y: y - 80 });
    else await p.touchscreen.tap(x, y);
    await wait(400);
  }
  await wait(7000);
  if (process.env.BELT_SHOTS) await p.screenshot({ path: process.env.BELT_SHOTS + '/flight-update-' + engine.name() + '.png' });
  await tap(p, 'menu');
  await wait(600);
  await tap(p, 'exit');
  await p.locator('.lib-back').click();
  const before = await saved(p);
  const ship = before.state.hulls.find((h) => h.owner === 0)!;
  assert(ship.route.length >= 2, `the ship is on its way: ${ship.route.length} stops left`);
  assert(distance(0, 0, ship.vx, ship.vy) > CELL / 4, 'and moving: ' + JSON.stringify([before.state.tick, ship.x, ship.y, ship.vx, ship.vy, ship.route]));
  assert.equal(before.newer, 0, 'leaving stores one full copy');
  const last = ship.route.at(-1)!;
  assert.equal(!!last.free, !drag, 'only a tap leaves the final heading open');
  if (drag) assert.equal(last.heading, (3 * TURN) / 4, 'upward drag requests due north');
  console.log(`${old}: left at tick ${before.state.tick}, rules ${before.rules}, ${ship.route.length} stops ahead`);

  root = roots[1];
  await p.locator('app-update button').first().click();
  await p.locator('app-update[data-phase=ready]').first().waitFor({ timeout: 45000 }).catch(() => {});
  if ((await version(p)) === old) await p.locator('app-update button').first().click();
  await p.locator(`meta[name=last-light-build][content="${next}"]`).waitFor({ state: 'attached', timeout: 45000 });
  await p.close();
  // From here on without any server, as on a ship.
  await new Promise<void>((done) => (server.close(() => done()), server.closeAllConnections()));
  p = await context.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript('globalThis.__name = f => f');
  await p.goto(url);
  assert.equal(await version(p), next);
  assert.equal((await saved(p)).text, before.text, 'the update does not touch the match');
  console.log(`${next}: installed, the match is the same byte for byte`);

  await p.getByTestId('open-belt-foundry').tap();
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  const stops = ship.route.map(({ x, y }) => ({ x, y }));
  // A tap has a provisional heading until the last approach. Observe the decision
  // in a saved waypoint before arrival, independently of the eventual ship pose.
  let resolved = last.free ? null : last.heading;
  let now = await saved(p);
  for (const end = Date.now() + 100_000; ; await wait(1000)) {
    now = await saved(p);
    const h = now.state.hulls.find((x) => x.id === ship.id)!;
    const target = h.route.at(-1);
    if (target) {
      assert.deepEqual([target.x, target.y], [last.x, last.y]);
      if (resolved !== null) assert(!target.free, 'the chosen heading must remain fixed');
      if (!target.free) {
        assert(target.heading !== null, 'a fixed waypoint must have a heading');
        resolved ??= target.heading;
        assert.equal(target.heading, resolved, 'the chosen heading must remain stable');
      }
    }
    if (!h.route.length && !h.vx && !h.vy && !h.spin) break;
    assert(Date.now() < end, `the ship does not come to rest: ${h.route.length} of ${stops.length} stops left`);
  }
  const h = now.state.hulls.find((x) => x.id === ship.id)!;
  const off = distance(h.x, h.y, last.x, last.y) / CELL;
  const arrival = now.state.corps[0].notices.find((n) => n.code === 'arrived' && n.ship === h.id && n.tick > before.state.tick);
  assert(arrival, 'the host must report arrival after the saved checkpoint');
  assert.deepEqual([h.route.length, h.vx, h.vy, h.spin], [0, 0, 0, 0]);
  assert(resolved !== null, 'observe the chosen heading before arrival');
  console.log(drag ? 'drag' : 'tap', 'target heading', resolved, 'arrival tick', arrival.tick, 'spin', h.spin);
  const turned = Math.abs(turnBetween(h.heading, resolved));
  assert(now.state.tick > before.state.tick);
  assert(off < 0.5 && turned < REST.turned, `rests ${off.toFixed(2)} cells off, ${turned} turned`);
  assert.notEqual(now.rules, before.rules);
  assert.deepEqual(errors, []);
  console.log(`PASS ${engine.name()}: went on from tick ${before.state.tick}, passed ${stops.length - 1} stops and lies still ${off.toFixed(2)} cells and ${((turned * 360) / 65536).toFixed(1)} degrees off by tick ${now.state.tick}, rules ${now.rules}`);
} finally {
  await browser.close();
  if (server.listening) server.closeAllConnections();
  server.close();
}
