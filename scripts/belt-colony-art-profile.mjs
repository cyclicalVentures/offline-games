// Run from this checkout with node --import tsx scripts/belt-colony-art-profile.mjs.
// Requires the three local Git revisions below. Vite binds to localhost.
// --quick checks the harness. --webkit or --chromium selects one browser.
// --headed uses a desktop display. The default runs both engines sequentially.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit } from 'playwright-core';
import { createServer } from 'vite';

const refs = {
  host: 'd715d829d1fbdd551c893da1189d535346a3ec12',
  before: '9cf653fd65355dbf8ece3f57174742c01b4960d4',
  after: '5d27c6c1e6dca3fde98b91c4901aafbf1c6b3dcf',
};
const flag = (name) => process.argv.includes('--' + name);
const quick = flag('quick');
const viewport = { width: 780, height: 360 };
const game = 'src/games/belt-foundry';
const tests = 'tests/belt-foundry/colony';

function materialize(dir, label) {
  const files = [game];
  if (label === 'host') files.push(tests + '/fixture.ts', tests + '/people-ships.ts');
  const input = execFileSync('git', ['archive', refs[label], ...files], { maxBuffer: 16 << 20 });
  const folder = join(dir, label);
  mkdirSync(folder);
  execFileSync('tar', ['-xf', '-', '-C', folder], { input });
}

// Capture a deterministic sequence of seat projections once. A slow browser
// gets the same positions, poses, orders and ship layout as a fast one.
async function scenes(root) {
  const source = (file) => import(pathToFileURL(join(root, 'host', file + '.ts')).href);
  const { colonyMatch } = await source(tests + '/fixture');
  const { decks, shipAt, waiting, serve } = await source(tests + '/people-ships');
  const { perform } = await source(game + '/core/orders');
  const { step } = await source(game + '/core/step');
  const { viewFor } = await source(game + '/core/seat');
  const { problems, tallyProblems } = await source(game + '/core/audit');
  const { CELL, toWorld, boundsOf, inspect } = await source(game + '/shared/index');
  const fresh = () => colonyMatch({ seed: 2, minutes: 50, seats: 1 });
  const advance = (s, until) => {
    assert.ok(s.tick <= until);
    while (s.tick < until) {
      const tick = s.tick;
      step(s);
      assert.equal(s.tick, tick + 1);
    }
  };
  const board = (s, ship, count) => assert.ok(perform(s, 0, { type: 'board', ship, count }).ok);
  function capture(s, ship, people) {
    const views = [];
    for (let i = 0; i < 6; i++) {
      const v = viewFor(s, 0);
      assert.equal(v.ships[ship].life.people, people);
      views.push(v);
      step(s);
    }
    assert.deepEqual([...problems(s), ...tallyProblems(s)], []);
    const own = views[0].ships[ship];
    const b = boundsOf(Object.values(own.modules));
    const center = toWorld(own, own.pivot, { x: (b.x + b.w / 2) * CELL, y: (b.y + b.h / 2) * CELL });
    const fit = Math.floor(Math.min((viewport.width - 40) / b.w, (viewport.height - 40) / b.h));
    return { ship, views, center, fit, CELL };
  }

  const liner = fresh();
  advance(liner, 6000);
  const repeat = (count, room) => Array(count).fill(room);
  const plan = decks(['command', 'quarters', 'reactor', 'reactor', 'quarters', 'bigOxygen', 'cafeteria',
    'bathroom', 'bathroom', ...repeat(5, 'cabin'), 'largeStorage', 'greenhouse', 'smallStorage', 'recHall', 'reactor']);
  assert.deepEqual(inspect(plan).issues, []);
  const ten = shipAt(liner, 0, plan, { water: 55, food: 45, steel: 8 });
  advance(liner, 6300);
  board(liner, ten.id, 10);
  advance(liner, 6482);
  const meal = capture(liner, ten.id, 10);
  const diners = Object.values(meal.views[0].colony.people);
  for (const activity of ['eat', 'queue']) assert.equal(diners.filter(p => p.doing === activity).length, 5);

  const stress = fresh();
  const wide = decks(['command', ...repeat(5, 'quarters'), ...repeat(9, 'reactor'), ...repeat(8, 'bigOxygen'),
    ...repeat(52, 'cabin'), ...repeat(4, 'cafeteria'), ...repeat(3, 'bathroom'), 'recHall', 'recHall',
    ...repeat(4, 'largeStorage')]).map(m => ({ ...m, x: m.x - 24 }));
  assert.deepEqual(inspect(wide).issues, []);
  const full = shipAt(stress, 0, wide, { water: 130, food: 140 });
  serve(stress, full);
  for (const start of [0, 355]) {
    advance(stress, start);
    waiting(stress, 52);
    board(stress, full.id, 52);
  }
  advance(stress, 1016);
  const overview = capture(stress, full.id, 104);
  advance(stress, 1386);
  const busy = capture(stress, full.id, 104);
  return { meal, overview, busy };
}

// Executed inside the browser. The game canvas includes the ship, station,
// background, cargo, bots, signs and people. The HUD and network are excluded.
async function sample({ variant, scene, size, kind, warm, n }) {
  const { views, ship, center, CELL, fit } = window.scenes[scene];
  const px = size || fit;
  const canvas = document.querySelector('canvas');
  let time = views[0].tick;
  const session = { view: views[0], pause: true, poses: { time: () => time, at: () => undefined } };
  const belt = new window.renderers[variant](canvas, session);
  belt.cam.center = center;
  belt.cam.scale = px / CELL;
  belt.resolution.limit = 2;
  const state = { ship, follow: false, queue: false, steady: true };
  belt.draw(state, performance.now());
  const cache = belt.deck.cached;
  session.pause = false;
  const pen = canvas.getContext('2d');
  const copy = document.createElement('canvas');
  if (kind === 'copy') {
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext('2d').drawImage(canvas, 0, 0);
  }
  const next = () => new Promise(resolve => requestAnimationFrame(resolve));
  const draw = [], gap = [];
  await next();
  await next();
  let last = performance.now();
  for (let i = 0; i < warm + n; i++) {
    await next();
    const now = performance.now();
    session.view = views[Math.floor(i / 6)];
    time = views[0].tick + i / 6;
    const started = performance.now();
    if (kind === 'game') belt.draw(state, now);
    if (kind === 'copy') {
      pen.save();
      pen.resetTransform();
      pen.drawImage(copy, i % 2, 0);
      pen.restore();
    }
    const elapsed = performance.now() - started;
    if (i >= warm) {
      gap.push(+(now - last).toFixed(2));
      draw.push(+elapsed.toFixed(2));
    }
    last = now;
    if (cache !== belt.deck.cached) throw Error('Deck cache changed during the replay');
  }
  return { draw, gap, px, deck: cache ? [cache.image.width, cache.image.height] : null };
}

const aggregate = (points) => {
  const ordered = [...points].sort((a, b) => a - b);
  return [0.5, 0.95].map(p => ordered[Math.ceil(ordered.length * p) - 1]);
};

async function run(engine, url, views) {
  const browser = await engine.launch({ headless: !flag('headed') });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.route('**/inspect', r => r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">' +
        '<style>*{margin:0}canvas{display:block;width:100vw;height:100vh;background:#0a1526 url(/host/' +
        game + '/art/sky.webp) center/cover}</style><canvas></canvas>',
    }));
    await page.goto(url + 'inspect');
    await page.evaluate(async ({ game, views }) => {
      window.scenes = views;
      window.renderers = {};
      for (const key of ['before', 'after']) {
        window.renderers[key] = (await import('/' + key + '/' + game + '/ui/belt.ts')).Belt;
      }
    }, { game, views });
    const run = async (scene, size, variant, kind = 'game') => {
      const args = { scene, size, variant, kind, n: quick ? 3 : 18, warm: quick ? 2 : 7 };
      const load = +loadavg()[0].toFixed(1);
      const { draw, gap, deck, px } = await page.evaluate(sample, args);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({
        engine: engine.name(), version: browser.version(), headed: flag('headed'), ...args, px, deck, load,
        drawMs: aggregate(draw), frameMs: aggregate(gap), draw, gap,
      }));
    };
    for (const kind of ['idle', 'copy']) await run('meal', 0, 'after', kind);
    const cases = [['meal', 0], ['busy', 24]];
    if (!quick) cases.push(['overview', 0], ['meal', 18], ['busy', 27]);
    for (const [scene, size] of cases) {
      for (const variant of quick ? ['before', 'after'] : ['before', 'after', 'after', 'before']) {
        await run(scene, size, variant);
      }
    }
  } finally {
    await browser.close();
  }
}

// Use fresh, isolated source archives. Never switch the checked-out branch,
// fetch revisions, install packages, or write test state to the game.
const parent = resolve('site');
mkdirSync(parent, { recursive: true });
const dir = mkdtempSync(join(parent, '.colony-profile-'));
try {
  process.env.TMPDIR = dir;
  for (const ref of Object.keys(refs)) materialize(dir, ref);
  const views = await scenes(dir);
  const vite = await createServer({
    root: dir, cacheDir: join(dir, 'cache'), configFile: false, appType: 'custom', logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  });
  try {
    await vite.listen();
    console.log(JSON.stringify({ refs, viewport, ratio: 2, units: 'ms, p50 and p95' }));
    const engines = flag('webkit') ? [webkit] : flag('chromium') ? [chromium] : [chromium, webkit];
    for (const engine of engines) await run(engine, vite.resolvedUrls.local[0], views);
  } finally {
    await vite.close();
  }
} finally {
  rmSync(dir, { force: true, recursive: true });
}
