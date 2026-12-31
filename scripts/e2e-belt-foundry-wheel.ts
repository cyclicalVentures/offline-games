/** Only the fitted hull is seeded in a private solo slot. Exercise the real
 * launcher, host, power switch, Move and pause with a live installed wheel. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { observe, tap } from './belt-foundry-input';
import { freeze, launch, shot, site, solo } from './belt-foundry-play';

const errors: string[] = [];
const server = await site('dev');
const url = server.resolvedUrls!.local[0];

async function fit(p: Page) {
  await launch(p, url, errors);
  await solo(p);
  await tap(p, 'menu');
  await tap(p, 'exit');
  await p.locator('[data-do=slots]').waitFor();
  return p.evaluate(async paths => {
    const { BrowserStore } = await import(paths[0]) as typeof import('../src/games/belt-foundry/net/store');
    const { Authority } = await import(paths[1]) as typeof import('../src/games/belt-foundry/net/authority');
    const { along, shipAt } = await import(paths[2]) as typeof import('../tests/belt-foundry/colony/people-ships');
    const store = new BrowserStore();
    const [slot, ...more] = await store.list();
    if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected a private solo match');
    const unlock = await store.hold(slot.match);
    try {
      const host = await Authority.restore(store, slot.match);
      const hull = shipAt(host.state, 0, along(['command', 'quarters', 'reactionWheel', 'reactor', 'smallStorage']));
      hull.name = 'Flywheel';
      await host.flush(true);
      return hull.id;
    } finally {
      unlock();
    }
  }, ['/src/games/belt-foundry/net/store.ts', '/src/games/belt-foundry/net/authority.ts', '/tests/belt-foundry/colony/people-ships.ts']);
}

async function check(p: Page, ship: number, engine: string) {
  await launch(p, url, errors);
  await observe(p);
  const key = (k: string) => tap(p, k);
  for (const k of ['slots', 'slot:0', 'resume', 'switchShip:' + ship, 'center']) await key(k);
  const wheel = () => p.evaluate(() => Object.values(window.watchBelt.ship!.modules).find(m => m.type === 'reactionWheel')!);
  const snap = (s: string) => shot(p, engine + '-wheel-' + s);
  const wait = (on: boolean) => p.waitForFunction(value => Object.values(window.watchBelt.ship!.modules).some(m =>
    m.type === 'reactionWheel' && m.on === value && m.status.state === (value ? 'running' : 'blocked')), on);
  const power = async (on: boolean) => {
    const { x, y } = await p.evaluate(() => window.watchBelt.rooms.find(m => m.type === 'reactionWheel')!);
    await p.touchscreen.tap(x, y);
    await p.locator('.sheet[aria-label="Reaction wheel"]').waitFor();
    if (!on) await p.locator('.advanced summary').tap();
    await key('power');
    await wait(on);
    await snap(on ? 'enabled' : 'disabled');
    await key('close');
    await key('center');
  };
  // Record transforms of the actual rotor stamp on the main map canvas.
  const sample = () => p.evaluate(async path => {
    const { stamp } = await import(path) as typeof import('../src/games/belt-foundry/ui/atlas');
    const rotor = stamp('reactionWheel', window.watchBelt.cellSize * Math.min(2, devicePixelRatio), 'rotor');
    const c = document.querySelector<HTMLCanvasElement>('[data-surface=map]')!.getContext('2d')!;
    const angles = new Set<number>();
    const draw = c.drawImage;
    c.drawImage = new Proxy(draw, {
      apply(target, context, args) {
        if (args[0] === rotor) {
          const { a, b } = c.getTransform();
          angles.add(Math.round(1000 * Math.atan2(b, a)));
        }
        return Reflect.apply(target, context, args);
      },
    });
    try {
      await new Promise(resolve => setTimeout(resolve, 950));
      return { angles: angles.size, tick: window.watchBelt.view.tick, still: window.watchBelt.ship!.still };
    } finally {
      c.drawImage = draw;
    }
  }, '/src/games/belt-foundry/ui/atlas.ts');
  await wait(true);
  const idle = await sample();
  assert(idle.still && idle.angles === 1 && (await wheel()).energy!.stored > 0, JSON.stringify(idle));
  await snap('powered');
  await power(false);
  const off = await sample();
  assert(off.still && off.angles === 1 && off.tick > idle.tick, JSON.stringify(off));
  await snap('off');
  await power(true);
  await key('move');
  await p.touchscreen.tap(615, 110);
  await p.waitForFunction(() => !window.watchBelt.ship!.still && window.watchBelt.ship!.route.length === 1);
  await key('center');
  await snap('flight');
  const flight = await sample();
  assert(!flight.still && flight.angles > 1 && (await wheel()).status.state === 'running');
  await snap('flight-next');
  await freeze(p);
  await snap('paused');
  const paused = await sample();
  assert(paused.angles <= 1 && paused.tick === await p.evaluate(() => window.watchBelt.view.tick));
  console.log(engine, { idle, off, flight, paused });
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      const first = await context.newPage();
      const id = await fit(first);
      await first.close();
      const p = await context.newPage();
      try {
        await check(p, id, engine.name());
      } catch (error) {
        await shot(p, engine.name() + '-failed');
        throw error;
      }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await server.close();
}
