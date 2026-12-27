/** Draws every module, state, good and bot action with the shipped canvas code and compares the pixels.
 * A new module type is covered as soon as it is in the catalogue. BELT_SHOTS keeps the contact sheets. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  logLevel: 'error',
  plugins: [
    {
      name: 'atlas-page',
      configureServer(s) {
        s.middlewares.use('/atlas', (_, res) => {
          res.setHeader('content-type', 'text/html');
          res.end('<!doctype html><body style="margin:0;background:#0b1626">');
        });
      },
    },
  ],
});
await server.listen();
const browser = await engine.launch();
try {
  const p = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(server.resolvedUrls!.local[0] + 'atlas');
  await p.evaluate('globalThis.__name = f => f');
  const found = await p.evaluate(async () => {
    const get = (path: string) => import(/* @vite-ignore */ path);
    const { MODULE_TYPES, MODULES, GOODS, boxOf, CARRY } = (await get(
      '/src/games/belt-foundry/shared/index.ts',
    )) as typeof import('../src/games/belt-foundry/shared');
    const { room, readout } = (await get(
      '/src/games/belt-foundry/ui/cutaway.ts',
    )) as typeof import('../src/games/belt-foundry/ui/cutaway');
    const { actuate } = (await get(
      '/src/games/belt-foundry/ui/motion.ts',
    )) as typeof import('../src/games/belt-foundry/ui/motion');
    const { packet } = (await get(
      '/src/games/belt-foundry/ui/atlas.ts',
    )) as typeof import('../src/games/belt-foundry/ui/atlas');
    const { drawBot } = (await get(
      '/src/games/belt-foundry/ui/crew-art.ts',
    )) as typeof import('../src/games/belt-foundry/ui/crew-art');
    type Own = import('../src/games/belt-foundry/shared').OwnModuleView;
    type Type = (typeof MODULE_TYPES)[number];
    type Pose = import('../src/games/belt-foundry/ui/crew-art').CrewPose;
    type Pen = CanvasRenderingContext2D;

    const wrong: string[] = [];
    const S = 44;
    const paint = (w: number, h: number, draw: (c: Pen) => void) => {
      const el = document.createElement('canvas');
      el.width = w;
      el.height = h;
      const c = el.getContext('2d', { willReadFrequently: true })!;
      draw(c);
      return el;
    };
    const pixels = (el: HTMLCanvasElement) =>
      el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
    /** Share of pixels that clearly differ, of all that are drawn in either picture. */
    const apart = (a: HTMLCanvasElement, b: HTMLCanvasElement) => {
      if (a.width !== b.width || a.height !== b.height) return 1;
      const x = pixels(a),
        y = pixels(b);
      let n = 0,
        drawn = 0;
      for (let i = 0; i < x.length; i += 4) {
        if (x[i + 3] || y[i + 3]) drawn++;
        if (
          Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 60 ||
          Math.abs(x[i + 3] - y[i + 3]) > 60
        )
          n++;
      }
      return n / Math.max(1, drawn);
    };
    /** Has nothing to do. Its batch, if there is one, stands still. */
    const resting = (type: Type, more: Partial<Own> = {}): Own => {
      const m = make(type, { status: { state: 'ready', blockers: [] }, burn: undefined, ...more });
      if (m.fab?.batch) m.fab.batch = { ...m.fab.batch, pace: 0 };
      if (m.drill) m.drill.cut = { ...m.drill.cut, pace: 0 };
      return m;
    };
    const make = (type: Type, more: Partial<Own> = {}): Own => {
      const d = MODULES[type];
      const m: Own = {
        type,
        x: 0,
        y: 0,
        rot: 0,
        health: 100,
        on: true,
        priority: 'medium',
        status: { state: 'running', blockers: [] },
      };
      const cycle = { done: 0.2, at: 0, pace: 0.013 };
      if (d.energy) m.energy = { stored: d.energy.store / 2, capacity: d.energy.store, incoming: 0 };
      if (d.drill) m.drill = { rock: 1, x: 0, y: 0, cut: cycle };
      if (d.fab) m.fab = { good: 'steel', set: 'steel', tier: d.fab.tier, changing: null, batch: cycle, limit: null, have: 0, rate: 0, bestRate: 60 };
      if (d.thrust) m.burn = [1, 0];
      if (d.weapon) m.aim = 0;
      if (type === 'greenhouse') m.living = { opened: 0.5 };
      return Object.assign(m, more);
    };
    const tile = (m: Own, tick: number, { flash = 0, bots = [] as Pose[], full = true } = {}) => {
      const b = boxOf(m);
      const pad = S;
      return paint(b.w * S + 2 * pad, b.h * S + 2 * pad, (c) => {
        c.translate(pad, pad);
        room(c, m, S, m, false, full);
        if (full) {
          readout(c, m, S, 0, tick);
          actuate(c, m, S, tick, bots, flash);
        }
      });
    };
    const label = (text: string) => {
      const el = document.createElement('div');
      el.textContent = text;
      el.style.cssText = 'font:12px sans-serif;color:#cde;padding:3px 6px;clear:both';
      document.body.append(el);
    };
    const show = (el: HTMLCanvasElement) => document.body.append(el);

    // Everything looks different from everything else, on tiles of one size.
    const alike = (what: string, tiles: [string, HTMLCanvasElement][], least: number) => {
      for (let i = 0; i < tiles.length; i++)
        for (let j = i + 1; j < tiles.length; j++) {
          const d = apart(tiles[i][1], tiles[j][1]);
          // One is what the other is called in a colony match. They are never seen together.
          if (tiles[i][0] === 'batteryRoom' && tiles[j][0] === 'smallBattery') continue;
          if (d < least) wrong.push(`${what}: ${tiles[i][0]} and ${tiles[j][0]} look alike (${d.toFixed(4)})`);
        }
    };
    label('Every module, at rest');
    const still = MODULE_TYPES.map((type): [string, HTMLCanvasElement] => {
      const el = tile(resting(type), 0);
      show(el);
      return [type, el];
    });
    alike('modules', still, 0.03);

    // Seen straight from above there is no side to look at. A turned room is the same picture, turned.
    for (const type of MODULE_TYPES) {
      const flat = tile(make(type, { aim: undefined }), 0, { full: false });
      for (const rot of [1, 2, 3] as const) {
        const turned = tile(make(type, { rot, aim: undefined }), 0, { full: false });
        const same = paint(turned.width, turned.height, (c) => {
          c.translate(turned.width / 2, turned.height / 2);
          c.rotate((rot * Math.PI) / 2);
          c.drawImage(flat, -flat.width / 2, -flat.height / 2);
        });
        const d = apart(turned, same);
        if (d > 0.03) wrong.push(`${type} turned ${rot} times is another picture (${d.toFixed(4)})`);
      }
    }

    label('Damage: 100, 90, 60, 40, 27 and 10 percent');
    for (const type of MODULE_TYPES) {
      const levels = [100, 90, 60, 40, 27, 10].map((health): [string, HTMLCanvasElement] => {
        const el = tile(resting(type, { health }), 0);
        return [health + '%', el];
      });
      alike(type + ' damage', levels, 0.004);
      if (MODULES[type].w < 3) levels.forEach(([, el]) => show(el));
    }

    label('Working, at two moments, and firing');
    /** Nothing in these moves by itself. Doors and racks answer to bots, which is checked below. */
    const calm = new Set<Type>(['corridor', 'plating', 'wedge', 'airlock', 'quarters', 'storage', 'batteryRoom', 'cabin', 'cafeteria', 'bathroom', 'recHall', 'smallStorage', 'largeStorage', 'denseStorage', 'smallBattery', 'latticeBattery']);
    const played = make('recHall', { living: { users: [1, 2, 3, 4] } });
    if (apart(tile(played, 10), tile(played, 23)) < 0.0005) wrong.push('recHall does not show that somebody plays');
    const washed = tile(make('bathroom', { living: { users: [1] } }), 10);
    if (apart(tile(make('bathroom'), 10), washed) < 0.0005) wrong.push('bathroom does not show that it is taken');
    const lift = { until: 40, waiting: 0 };
    const store = { size: 20, stacks: [], allow: null, held: {}, incoming: {} };
    const risen = make('denseStorage', { storage: { ...store, lift } });
    if (apart(tile(risen, 10), tile(risen, 23)) < 0.0005) wrong.push('denseStorage does not show its lift');
    for (const type of MODULE_TYPES) {
      const m = make(type);
      const a = tile(m, 10),
        b = tile(m, 23);
      if (apart(a, tile(m, 10)) !== 0) wrong.push(type + ' is not the same twice at one moment');
      const moves = apart(a, b);
      const fires = !!MODULES[type].weapon;
      if (calm.has(type) ? moves !== 0 : !fires && moves < 0.0005)
        wrong.push(`${type} working: ${moves.toFixed(5)} of it changes`);
      const idle = resting(type);
      if (apart(tile(idle, 10), tile(idle, 23)) !== 0) wrong.push(type + ' moves while it does nothing');
      if (fires) {
        const shot = tile(m, 10, { flash: 0.8 });
        if (apart(a, shot) < 0.0005) wrong.push(type + ' does not show that it fires');
        const aside = tile(make(type, { aim: 9000 }), 10);
        if (apart(a, aside) < 0.005) wrong.push(type + ' does not turn');
        show(shot);
        show(aside);
      } else if (!calm.has(type)) {
        show(a);
        show(b);
      }
      const off = tile(make(type, { on: false, status: { state: 'blocked', blockers: [{ code: 'off' }] } }), 10);
      if (MODULES[type].energy && apart(a, off) < 0.05) wrong.push(type + ' looks the same switched off');
    }

    const bot = (more: Partial<Pose>): Pose => ({
      b: { ship: 1, x: 0.5, y: 0.5, moving: false, dx: 0, dy: 0 },
      act: 'wait',
      load: null,
      contact: undefined,
      rival: false,
      face: 0,
      reach: 0,
      stride: 0,
      clock: 0,
      id: 1,
      stance: 0,
      priority: 1,
      ...more,
    });
    const figure = (more: Partial<Pose>, px = 90) =>
      paint(px * 1.6, px * 1.3, (c) => drawBot(c, bot(more), px * 0.65, px * 0.65, px));
    for (const type of ['airlock', 'corridor'] as const) {
      const through = tile(make(type), 10, {
        bots: [bot({ b: { ship: 1, x: 0.5, y: 0.5, moving: true, dx: 1, dy: 0 } })],
      });
      if (apart(tile(make(type), 10), through) < 0.001) wrong.push(type + ' does not answer to a bot');
    }

    label('Goods, and each of them in the hands of a bot');
    const kinds = [...GOODS, 'energy'] as const;
    const icons = kinds.map((g): [string, HTMLCanvasElement] => [g, paint(40, 40, (c) => packet(c, g, 20, 20, 34))]);
    alike('goods', icons, 0.05);
    icons.forEach(([, el]) => show(el));
    label('');
    const loads = kinds.map((g): [string, HTMLCanvasElement] => {
      const load = g === 'energy' ? g : { good: g, n: CARRY };
      return [g, figure({ act: 'haul', load })];
    });
    alike('loads', [['nothing', figure({ act: 'haul' })], ...loads, ['a closed crate', figure({ act: 'haul', load: 'crate', rival: true })]], 0.01);
    loads.forEach(([, el]) => show(el));
    // At the size a phone shows a whole ship.
    alike('small loads', kinds.map((g) => [g, figure({ act: 'haul', load: g === 'energy' ? g : { good: g, n: CARRY } }, 30)]), 0.004);
    const amounts = [1, 2, 3, 4, 5].map((n): [string, HTMLCanvasElement] => [
      n + ' steel',
      figure({ act: 'haul', load: { good: 'steel', n } }),
    ]);
    alike('amounts', amounts, 0.002);

    label('What bots do');
    const load = { good: 'steel' as const, n: 5 };
    const walking = { ship: 1, x: 0.5, y: 0.5, moving: true, dx: 1, dy: 0 };
    const outside = { ...walking, ship: null };
    const acts: [string, HTMLCanvasElement][] = [
      ['rests', figure({ act: 'dock' })],
      ['waits', figure({ act: 'wait' })],
      ['walks home', figure({ act: 'return', b: walking, stride: 1 })],
      ['walks to get something', figure({ act: 'seek', b: walking, stride: 1 })],
      ['carries', figure({ act: 'haul', b: walking, stride: 1, load })],
      ['picks up', figure({ act: 'lift', reach: 0.5 })],
      ['puts down', figure({ act: 'place', reach: 0.5, load })],
      ['repairs', figure({ act: 'mend', clock: 3 })],
      ['stands at a post', figure({ act: 'watch' })],
      ['works at a post', figure({ act: 'operate', clock: 3 })],
      ['flies', figure({ act: 'travel', b: outside, stride: 1 })],
      ['flies with cargo', figure({ act: 'haul', b: outside, stride: 1, load })],
      ['a rival', figure({ act: 'travel', b: walking, stride: 1, rival: true })],
    ];
    acts.forEach(([, el]) => show(el));
    const near = acts.filter(([k]) => k !== 'waits');
    alike('actions', near, 0.002);
    const move = (what: string, a: Partial<Pose>, b: Partial<Pose>) => {
      if (apart(figure(a), figure(b)) < 0.002) wrong.push(what + ' does not move');
    };
    move('picking up', { act: 'lift', reach: 0.2 }, { act: 'lift', reach: 0.8 });
    move('putting down', { act: 'place', reach: 0.1, load }, { act: 'place', reach: 0.9, load });
    move('repairing', { act: 'mend', clock: 1 }, { act: 'mend', clock: 3 });
    move('working', { act: 'operate', clock: 1 }, { act: 'operate', clock: 3 });
    move('walking', { act: 'seek', b: walking, stride: 1 }, { act: 'seek', b: walking, stride: 3 });
    return { wrong, modules: MODULE_TYPES.length, goods: GOODS.length, compared: { acts: acts.length } };
  });
  if (process.env.BELT_SHOTS) {
    await mkdir(process.env.BELT_SHOTS, { recursive: true });
    await p.screenshot({ path: process.env.BELT_SHOTS + '/atlas-' + engine.name() + '.png', fullPage: true });
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(found.wrong, []);
  console.log('PASS', engine.name(), found.modules, 'modules,', found.goods, 'goods and energy,', found.compared.acts, 'bot actions told apart');
} finally {
  await browser.close();
  await server.close();
}
