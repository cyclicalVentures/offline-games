/**
 * The map goes along with the own ship by itself once that fills the screen, and lets go when the player pushes the map,
 * makes the ship small or looks at something else. Real touch, with a ship that flies and turns all the time.
 *   npx tsx scripts/e2e-belt-foundry-follow.ts [--webkit] [--width=844]    alone
 *   ... --phones [--webkit]                                               host and guest at once, each with its own view
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type CDPSession, type Page } from 'playwright-core';
import { viewport } from './belt-foundry-viewport';
import { freeze, launch, shot, site, solo, unfreeze } from './belt-foundry-play';
import { action, observe, tap } from './belt-foundry-input';
import { fingers, wait } from './belt-foundry-touch';
import { home, joinLobby, openBelt, phones } from './belt-foundry-party';
import { CELL, type Cell } from '../src/games/belt-foundry/shared';

const web = process.argv.includes('--webkit');
const wide = Number(process.argv.find((a) => a.startsWith('--width='))?.slice(8) ?? 844);
const sizes: Record<number, [number, number, number, number]> = { 568: [568, 320, 0, 0], 844: [844, 390, 47, 47], 956: [956, 440, 62, 0] };
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const apart = (a: Cell, b: Cell) => Math.hypot(a.x - b.x, a.y - b.y);

async function tour(p: Page, who: string, size: [number, number, number, number], cdp?: CDPSession) {
  const [w, h, left, right] = size;
  let area = await viewport(p, cdp, w, h, left, right);
  const key = (k: string) => tap(p, k);
  const f = await fingers(p);
  let checks = 0;
  const good = (what: string) => (checks++, console.log(`  ✓ ${who}: ${what}`));
  const now = () => p.evaluate(() => window.watchBelt.following);
  const track = (ms: number) => p.evaluate((ms) => window.watchBelt.track(ms), ms);
  const picture = (name: string) => shot(p, `follow-${who}-${w}-${name}`);
  /** Goes along, and has the ship in the middle after a moment. */
  const held = async (what: string) => {
    // Only a picture tells. Between two of them the ship flies on.
    for (const end = Date.now() + 4000; ; ) {
      const last = (await track(120)).at(-1);
      if (last?.on && last.off < 0.01) break;
      assert(Date.now() < end, `${what}: ${JSON.stringify(last)}`);
    }
    const seen = await track(500);
    assert(seen.length > 3 && seen.every((s) => s.on && s.off < 0.01), `${what}: in the middle of every picture, not ${JSON.stringify(seen.map((s) => +s.off.toFixed(2)))}`);
    return seen;
  };
  /** Stays where it is while the ship flies on. */
  const free = async (what: string, ms = 500) => {
    const seen = await track(ms);
    assert(seen.length > 1, what);
    assert(seen.every((s) => !s.on), `${what}: does not go along, not ${JSON.stringify(seen.map(({ on, size, seen, off, scale }) => [on, size, seen, off, scale]).slice(0, 3))} of ${seen.length}`);
    assert(apart(seen[0].center, seen.at(-1)!.center) * seen[0].scale < 0.01, what + ': the view stands still');
  };
  const mid = async () => {
    const box = (await p.locator('canvas[data-surface=map]').boundingBox())!;
    const { free } = await now();
    return { x: box.x + free.x / 2, y: box.y + free.y / 2 };
  };
  const pinch = async (from: number, to: number, move = { x: 0, y: 0 }) => {
    const m = await mid();
    await f.down({ x: m.x - from, y: m.y }, { x: m.x + from, y: m.y });
    await f.slide([{ x: m.x - to + move.x, y: m.y + move.y }, { x: m.x + to + move.x, y: m.y + move.y }]);
    await f.up();
  };

  assert((await now()).on, 'a match begins with the ship in the middle');
  /**
   * Off to a place some way round the middle of the belt, back and forth, so that it flies during all that follows and
   * never gets very fast. How much of the screen it fills depends on where it points, so it has to be done with turning.
   */
  let way = 0.45;
  const fly = async () => {
    await key('fit');
    await key('move');
    const from = (await now()).pose;
    const [c, d] = [Math.cos(way), Math.sin(way)];
    way = -way;
    const goal = { x: from.x * c - from.y * d, y: from.x * d + from.y * c };
    const at = await p.evaluate((q) => window.watchBelt.world(q), goal);
    await f.drag(at, { x: at.x + 50, y: at.y + 30 });
    await key('center');
    for (const end = Date.now() + 40000; ; ) {
      const [a] = [(await now()).pose];
      await wait(400);
      const b = (await now()).pose;
      if (Math.abs(a.heading - b.heading) < 1 && apart(a, goal) - apart(b, goal) > CELL) return;
      assert(Date.now() < end, 'the ship gets under way');
    }
  };
  await fly();

  let seen = await held('Center');
  await picture('center');
  const flown = apart(seen[0].pose, seen.at(-1)!.pose) / CELL;
  assert(flown > 0.5, `the ship really flies: ${flown.toFixed(2)} cells in half a second`);
  good(`Center holds a ship that flies ${(flown * 2).toFixed(0)} cells a second`);

  /** The buttons, or two fingers for as much. A small screen has no room for the buttons. */
  const buttons = await p.locator('[data-do=in]:visible').count();
  const zoom = (k: 'in' | 'out') => (buttons ? key(k) : k === 'in' ? pinch(50, 80) : pinch(80, 50));
  /** One step smaller, or two while the ship lies so that it still fills the screen. */
  const smaller = async () => {
    await zoom('out');
    const { on, size } = await now();
    assert.equal(on, size >= 0.7, `after one step the ship has ${size.toFixed(2)} of the size that fills the screen`);
    if (on) await zoom('out');
  };
  await smaller();
  await free('zoomed out');
  // It flew on meanwhile, perhaps out of the window. So look at it again, a little too small to be held.
  const almost = async () => {
    await p.evaluate(() => window.watchBelt.lookAhead(0.85, 500));
    assert(!(await now()).on, 'almost large enough');
  };
  await almost();
  await zoom('in');
  seen = await track(700);
  const rest = seen.filter((s) => s.on).map((s) => s.off);
  rest.slice(1).forEach((d, i) => assert(d <= rest[i] + 0.5, 'never away from the middle on the way there: ' + rest.map((d) => d.toFixed(1))));
  await held('zoomed in with the button');
  good('smaller lets go, larger takes hold, and the ship glides to the middle');

  // One finger lets go at once and for good.
  const m = await mid();
  await f.down(m);
  await f.slide({ x: m.x + 70, y: m.y + 20 });
  assert(!(await now()).on, 'at once, with the finger still down');
  await f.up();
  await free('pushed', 1500);
  await key('center');
  await held('Center again');
  good('a push lets go at once, stays away, and Center brings the ship back');

  await fly();
  await pinch(110, 55);
  // It may lie across the screen by now and still fill it.
  if ((await now()).size >= 0.7) {
    await held('pinched, but still as large as the screen');
    await pinch(110, 55);
  }
  await free('pinched small');
  await almost();
  await pinch(50, 85);
  await held('pinched large');
  await pinch(60, 66, { x: 90, y: 0 });
  await free('two fingers pushed the map');
  await key('center');
  await held('Center');
  // So close that only some rooms are in the window: those stay there while the ship flies and turns.
  await pinch(28, 125);
  const close = await track(900);
  assert(close.length > 1 && close.every((s) => s.on), `close up: goes along, not ${JSON.stringify(close.map(({ on, size, seen }) => [on, size, seen]))}`);
  const drift = Math.max(...close.map((s) => apart(s.place, close[0].place) * s.scale));
  assert(drift < 0.1, `close up: the same place of the ship stays in the middle, not ${drift.toFixed(2)} pixels beside it`);
  assert(apart(close[0].pose, close.at(-1)!.pose) > 0.5 * CELL, 'and the ship flies');
  await picture('close');
  await pinch(125, 45);
  await held('and back');
  good('two fingers: small lets go, large takes hold, a push lets go, close up the same rooms stay in the window');

  await fly();
  // Pointing at a place: nothing moves under the finger, also when the map had gone along before.
  await key('move');
  const spot = { x: m.x + 60, y: m.y - 40 };
  await f.down(spot);
  const [still] = await Promise.all([track(600), f.slide({ x: spot.x + 60, y: spot.y + 10 }, 20)]);
  assert(still.every((s) => !s.on) && apart(still[0].center, still.at(-1)!.center) * still[0].scale < 0.01, 'the map stands still under Move');
  await f.lose();
  await key('cancel');
  await held('Move and then Cancel');
  good('Move holds the map still, Cancel goes on with the ship');

  // A room beside its panel. The ship is in the middle of what is left, or as near to that as the room allows.
  const rooms = async () => p.evaluate(() => window.watchBelt.rooms);
  const uncovered = async (id: number, what: string) => {
    await p.locator('.sheet').waitFor();
    await wait(700);
    const room = (await rooms()).find((r) => r.id === id)!;
    const surface = await p.evaluate(({ x, y }) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset.surface, room);
    assert.equal(surface, 'map', `${what}: ${room.type} at ${Math.round(room.x)},${Math.round(room.y)} is covered`);
  };
  /** The room farthest to the right that a finger can reach. */
  const rightmost = async () => {
    const all = (await rooms()).filter((r) => r.x > area.left + 60 && r.x < w - area.right - 60 && r.y > 65 && r.y < h - 95);
    const list = [];
    for (const r of all.sort((a, b) => b.x - a.x)) if ((await p.evaluate(({ x, y }) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset.surface, r)) === 'map') list.push(r);
    assert(list.length, 'a room in reach');
    return list[0];
  };
  let room = await rightmost();
  await p.touchscreen.tap(room.x, room.y);
  await uncovered(room.id, 'with the ship held');
  await picture('room-held');
  await key('close');
  await held('the panel is closed');
  // At rest from here on: a finger does not find a room that flies past.
  if (await p.evaluate(() => !!window.watchBelt.ship!.route.length)) await key('stop');
  await p.waitForFunction(() => window.watchBelt.ship!.still, null, { timeout: 30000 });
  await key('center');
  await zoom('in');
  await held('one step closer');
  await f.down(m);
  await f.slide({ x: m.x + 90, y: m.y });
  await f.up();
  room = await rightmost();
  await p.touchscreen.tap(room.x, room.y);
  await p.locator('.sheet').waitFor();
  assert(!(await now()).on, 'a tap on a room after a push does not bring the ship back');
  await uncovered(room.id, 'after a push');
  await picture('room-pushed');
  await key('close');
  good('the tapped room stays in sight beside its panel');

  // Looking at something else.
  await key('center');
  await held('Center');
  if (cdp || web) {
    await viewport(p, cdp, h, w, left);
    await wait(300);
    area = await viewport(p, cdp, w, h, left, right);
    await held('the phone was turned up and back');
    good('turning the phone and back keeps the ship');
  }
  return { checks, now, track, held, free, key, zoom, smaller };
}
const count = () => assert.deepEqual(errors, []);
const close: (() => Promise<void>)[] = [];
try {
  if (process.argv.includes('--phones')) {
    const seats = await phones(2, errors, ['chromium', web ? 'webkit' : 'chromium']);
    for (const s of seats) close.push(() => s.browser.close());
    const pages = seats.map((s) => s.page);
    await Promise.all(seats.map((s) => home(s.page, origin, s.name)));
    await joinLobby(pages[0], pages.slice(1));
    for (const [i, p] of pages.entries()) {
      await openBelt(p, i ? 'guest' : 'host');
      await observe(p);
      await action(p, 'ready').waitFor();
    }
    for (const p of pages) await tap(p, 'ready');
    await pages[0].locator('[data-do=start]:enabled').waitFor();
    await tap(pages[0], 'start');
    for (const p of pages) await p.locator('canvas[data-surface=map]').waitFor();
    for (const p of pages) await p.waitForFunction(() => !!window.watchBelt.ship);
    const cdps = await Promise.all(pages.map((p, i) => (i && web ? undefined : p.context().newCDPSession(p))));
    const [host, guest] = await Promise.all([tour(pages[0], 'host', sizes[844], cdps[0]), tour(pages[1], 'guest', sizes[568], cdps[1])]);
    // Each has its own view.
    await guest.smaller();
    await host.held('the host goes on');
    await guest.free('the guest does not');
    count();
    console.log(`PASS follow, host and guest${web ? ' (webkit)' : ''}: ${host.checks + guest.checks + 1} checks`);
  } else {
    const engine = web ? webkit : chromium;
    const browser = await engine.launch();
    close.push(() => browser.close());
    const p = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: 'block', viewport: { width: wide, height: sizes[wide][1] } });
    const cdp = web ? undefined : await p.context().newCDPSession(p);
    await launch(p, origin, errors, true);
    await observe(p);
    await solo(p, 7, 1);
    await p.waitForFunction(() => !!window.watchBelt.ship);
    const { checks, held, free, zoom, track, smaller } = await tour(p, engine.name(), sizes[wide], cdp);
    // The match stands still, the map does not.
    await smaller();
    await freeze(p);
    await zoom('in');
    await p.waitForFunction(() => window.watchBelt.following.on && window.watchBelt.following.off < 0.6, null, { timeout: 3000 });
    await unfreeze(p);
    await held('after a pause');
    // A wheel, as on a computer. It takes hold when it has come to rest.
    const box = (await p.locator('canvas[data-surface=map]').boundingBox())!;
    await smaller();
    await free('zoomed out');
    if (!web) {
      await p.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.4);
      for (let i = 0; i < 6; i++) {
        await p.mouse.wheel(0, -60);
        await wait(40);
      }
      await held('with a wheel');
    }
    await track(50);
    count();
    console.log(`PASS follow ${engine.name()} ${wide}: ${checks + 2} checks`);
  }
} finally {
  await Promise.all(close.map((c) => c()));
  await server.close();
}
