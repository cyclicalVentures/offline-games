/**
 * The map goes along with the own ship by itself once that fills the screen, and lets go when the player pushes the map,
 * makes the ship small or looks at something else. Real touch, first with a ship at rest and then with one in flight.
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
    // A slow computer may draw nothing for a while.
    let seen = await track(500);
    for (let i = 0; i < 8 && seen.length < 4; i++) seen = await track(1000);
    assert(seen.length > 3 && seen.every((s) => s.on && s.off < 0.01), `${what}: in the middle of every picture, not ${JSON.stringify(seen.map((s) => +s.off.toFixed(2)))}`);
    return seen;
  };
  /** Stays where it is while the ship flies on. */
  const free = async (what: string, ms = 500) => {
    let seen = await track(ms);
    for (let i = 0; i < 8 && seen.length < 2; i++) seen = await track(1000);
    assert(seen.length > 1, what + ': the map is drawn');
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

  /** What the player sees of an order, for a message. */
  const says = () =>
    p.evaluate(() => {
      const { ship, following } = window.watchBelt;
      const text = (q: string) => document.querySelector<HTMLElement>(q)?.innerText.replace(/\s+/g, ' ').slice(0, 90);
      return JSON.stringify({ route: ship!.route.length, activity: ship!.activity, following, steering: !!document.querySelector('.steering'), bar: text('.orders'), toast: text('.toast'), hold: text('.holding .hold') });
    });
  const start = { x: (await now()).pose.x, y: (await now()).pose.y };
  /** The buttons, or two fingers for as much. A small screen has no room for the buttons. */
  const buttons = await p.locator('[data-do=in]:visible').count();
  const zoom = (k: 'in' | 'out') => (buttons ? key(k) : k === 'in' ? pinch(50, 80) : pinch(80, 50));
  /**
   * Smaller until it no longer fills the screen. How many steps that takes depends on where the ship points. While it
   * turns, its size is not quite the one of the moment when the fingers let go.
   */
  const smaller = async () => {
    for (let i = 0; i < 5; i++) {
      await zoom('out');
      const { on, size } = await now();
      if (Math.abs(size - 0.7) > 0.04) assert.equal(on, size >= 0.7, `after ${i + 1} steps the ship has ${size.toFixed(2)} of the size that fills the screen`);
      if (!on) return;
    }
    assert.fail('five steps and still followed: ' + (await says()));
  };

  // At rest: what takes hold and what lets go.
  assert((await now()).on, 'a match begins with the ship in the middle');
  await key('center');
  await held('Center');
  await smaller();
  await free('zoomed out');
  /** The own ship a little too small to be held. In flight it is looked at where it will be in so many milliseconds. */
  const almost = async (lead = 0) => {
    await p.evaluate((ms) => window.watchBelt.lookAhead(0.85, ms), lead);
    assert(!(await now()).on, 'almost large enough');
  };
  await almost();
  // Beside the middle, so that there is a way to go.
  const m = await mid();
  await f.down(m);
  await f.slide({ x: m.x + 40, y: m.y + 15 });
  await f.up();
  const [glide] = await Promise.all([track(900), zoom('in')]);
  const rest = glide.filter((s) => s.on).map((s) => s.off);
  assert(rest.length > 1, 'it takes hold: ' + (await says()));
  // Two fingers do not come down in the middle of the ship, and are still there for the first pictures.
  if (buttons) rest.slice(1).forEach((d, i) => assert(d <= rest[i] + 0.5, 'never away from the middle on the way there: ' + rest.map((d) => d.toFixed(1))));
  await held('zoomed in');
  good('smaller lets go, larger takes hold, and the ship glides to the middle');

  // One finger lets go at once and for good.
  await f.down(m);
  await f.slide({ x: m.x + 70, y: m.y + 20 });
  assert(!(await now()).on, 'at once, with the finger still down');
  await f.up();
  await free('pushed', 1500);
  await key('center');
  await held('Center again');
  good('a push lets go at once, stays away, and Center brings the ship back');

  await pinch(110, 55);
  await free('pinched small');
  await almost();
  await pinch(50, 85);
  await held('pinched large');
  await pinch(60, 66, { x: 90, y: 0 });
  await free('two fingers pushed the map');
  await key('center');
  await held('Center');
  good('two fingers: small lets go, large takes hold, a push lets go');

  /**
   * Off to a place some way round the middle of the belt, back and forth, so that it flies during all that follows and
   * never gets very fast.
   */
  let way = 0.45;
  const fly = async () => {
    await key('fit');
    await key('move');
    const [c, d] = [Math.cos(way), Math.sin(way)];
    way = way ? 0 : 0.45;
    const goal = { x: start.x * c - start.y * d, y: start.x * d + start.y * c };
    const at = await p.evaluate((q) => window.watchBelt.world(q), goal);
    await f.drag(at, { x: at.x + 50, y: at.y + 30 });
    await p.waitForFunction(() => window.watchBelt.ship!.route.length, null, { timeout: 8000 }).catch(async () => assert.fail('the order arrives: ' + (await says())));
    await key('center');
    for (const end = Date.now() + 40000; ; ) {
      const a = (await now()).pose;
      await wait(300);
      if (apart(a, (await now()).pose) > CELL) return;
      assert(Date.now() < end, 'the ship gets under way: ' + (await says()));
    }
  };
  /** Something that has to be seen in flight. On a slow computer the ship may have arrived meanwhile: then once more. */
  const inFlight = async (what: string, act: () => Promise<void>) => {
    for (let i = 0; i < 4; i++) {
      await fly();
      const from = (await now()).pose;
      let failed: unknown;
      await act().catch((e) => (failed = e));
      const flies = await p.evaluate(() => window.watchBelt.ship!.route.length > 0);
      if (flies && failed) throw failed;
      if (flies && apart(from, (await now()).pose) > CELL) return;
      console.log(`  … ${who}: ${what}: the ship had arrived, once more`);
      await p.waitForFunction(() => window.watchBelt.ship!.still, null, { timeout: 30000 });
    }
    assert.fail(what + ': always arrived before it was done');
  };

  let speed = 0;
  await inFlight('Center', async () => {
    const seen = await held('Center');
    speed = (apart(seen[0].pose, seen.at(-1)!.pose) / CELL) * 2;
    assert(speed > 1, `the ship really flies: ${speed.toFixed(2)} cells a second`);
    await picture('center');
    await smaller();
    await free('zoomed out');
  });
  good(`Center holds a ship that flies ${speed.toFixed(0)} cells a second, and smaller lets it fly away`);
  await inFlight('larger', async () => {
    // By the time the finger is there it has to be in sight still, however slow this computer is.
    let lead = 300;
    for (let i = 0; ; i++) {
      const before = Date.now();
      await almost(lead);
      await zoom('in');
      if ((await now()).on) break;
      assert(i < 5, 'larger takes hold of a ship in flight: ' + (await says()));
      lead = (Date.now() - before) * 0.7;
    }
    await held('zoomed in');
  });
  good('larger takes hold of a ship in flight');
  // So close that only some rooms are in the window: those stay there while the ship flies and turns.
  await inFlight('close up', async () => {
    await pinch(28, 125);
    const close = await track(900);
    assert(close.length > 1 && close.every((s) => s.on), `goes along, not ${JSON.stringify(close.map(({ on, size, seen }) => [on, size, seen]))}`);
    const drift = Math.max(...close.map((s) => apart(s.place, close[0].place) * s.scale));
    assert(drift < 0.1, `the same place of the ship stays in the middle, not ${drift.toFixed(2)} pixels beside it`);
    await picture('close');
    // Back again. Turned the long way it may still not fit, and then the rooms stay instead of the middle.
    await pinch(125, 45);
    const back = await track(400);
    assert(back.length > 1 && back.every((s) => s.on), 'and back: ' + (await says()));
  });
  good('close up the same rooms stay in the window');

  await inFlight('Move and then Cancel', async () => {
    // Pointing at a place: nothing moves under the finger, also when the map had gone along before.
    await key('move');
    const spot = { x: m.x + 60, y: m.y - 40 };
    await f.down(spot);
    const [still] = await Promise.all([track(600), f.slide({ x: spot.x + 60, y: spot.y + 10 }, 20)]);
    assert(still.every((s) => !s.on) && apart(still[0].center, still.at(-1)!.center) * still[0].scale < 0.01, 'the map stands still under Move');
    await f.lose();
    // By now it may have flown out of the window. The player did not send it away.
    await key('cancel');
    await p.waitForFunction(() => !document.querySelector('.steering'), null, { timeout: 5000 }).catch(async () => assert.fail('Cancel ends Move: ' + (await says())));
    await held('Move and then Cancel');
  });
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
  const aimed = (await now()).pose.heading;
  await p.touchscreen.tap(room.x, room.y);
  // While the ship turns, the rim of it moves on between looking and tapping, on a slow computer farther than a room.
  for (let i = 0; i < 4 && !(await p.locator('.sheet').waitFor({ timeout: 2500 }).then(() => true, () => false)); i++) {
    const again = (await rooms()).find((r) => r.id === room.id)!;
    console.log(`  … ${who}: the tap on ${room.type} ${room.id} opened nothing, turned by ${(((await now()).pose.heading - aimed) / 100).toFixed(1)} degrees since, ${apart(again, room).toFixed(0)} pixels on, a room has ${(again.x - room.x).toFixed(0)},${(again.y - room.y).toFixed(0)}: ${await says()} ${JSON.stringify(await p.evaluate(() => window.watchBelt.focus))}`);
    await picture('missed');
    room = await rightmost();
    await p.touchscreen.tap(room.x, room.y);
  }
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
  // Nor does it move the map: that stays where the player pushed it.
  const beside = (await rooms()).find((r) => r.id === room.id)!;
  assert(apart(beside, room) < 2, `the map stands still when a panel opens, not ${apart(beside, room).toFixed(1)} pixels on`);
  await key('close');
  good('a tapped room stays in sight beside its panel, and after a push the map stands still');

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
