/** The three fabricators in flight and in the builder, by touch, on three sizes of phone:
 * - a match from before opens with its Fabricator III as large as it was, and the builder says so;
 * - the list has every fabricator once, and a new Fabricator III takes four by three cells;
 * - the old one can be moved, both can be ordered, and a blueprint gives both the present size;
 * - in flight each is drawn at work from near and far, and a tap on it opens its panel.
 * --webkit runs it in WebKit, WIDTH=568, 844 or 956 on one phone. BELT_SHOTS keeps the pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MODULES, type ModuleType } from '../src/games/belt-foundry/shared';
import { choices, action, grid, observe, pieces, reveal, tap } from './belt-foundry-input';
import { freeze, launch, shot, site, solo, unfreeze } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';
import { FREE, OLD } from '../tests/belt-foundry-ui-fabricators';

const FABS = ['fab1', 'fab2', 'fab3', 'oldFab3'] as const;
const server = await site();
const url = server.resolvedUrls!.local[0];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const errors: string[] = [];
const settle = (p: Page) => p.waitForTimeout(250);
const cells = (t: ModuleType) => `${MODULES[t].w} × ${MODULES[t].h} cells`;

async function save(p: Page, before: boolean) {
  await p.evaluate(
    async ([path, before]) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-fabricators')).saveFabricators(before),
    ['/tests/belt-foundry-ui-fabricators.ts', before] as const,
  );
}
async function start(p: Page) {
  await launch(p, url, errors);
  // WebKit without a graphics card draws one to three pictures a second on the largest phone.
  p.setDefaultTimeout(40000);
}
async function open(p: Page) {
  await start(p);
  await observe(p);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
}
async function leave(p: Page) {
  await tap(p, 'menu');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
}
/** The fabricators of the ship as the player's phone knows them. */
const rooms = (p: Page) =>
  p.evaluate(() =>
    Object.values(window.watchBelt.ship!.modules)
      .filter((m) => /fab/i.test(m.type))
      .map(({ type, x, y }) => ({ type, x, y })),
  );
const press = async (p: Page, x: number, y: number) => {
  const at = await grid(p, x, y);
  await p.touchscreen.tap(at.x, at.y);
  await settle(p);
};
const of = async (p: Page, type: ModuleType) => (await pieces(p)).filter((m) => m.type === type).map(({ x, y }) => ({ x, y }));

try {
  for (const [width, height] of [
    [844, 390],
    [568, 320],
    [956, 440],
  ]) {
    if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const name = (n: string) => `fabs-${width}-${engine.name()}-${n}`;
    let p = await context.newPage();
    await start(p);
    await solo(p, 7, 0);
    await leave(p);
    await save(p, true);
    await p.close();

    // A match from before.
    p = await context.newPage();
    await open(p);
    assert.deepEqual((await rooms(p)).at(-1), { type: 'oldFab3', ...OLD });
    assert.equal((await rooms(p)).length, 3);

    // The builder.
    await tap(p, 'build');
    await reveal(p, 'category:Industry');
    assert.deepEqual(await p.locator('.tree [data-part]').evaluateAll((all) => all.map((e) => e.getAttribute('data-part')).filter((t) => /fab/i.test(t!))), ['fab1', 'fab2', 'fab3']);
    await p.locator('.tree [data-part=fab3]').scrollIntoViewIfNeeded();
    await shot(p, name('list'));
    for (const type of ['fab1', 'fab2', 'fab3'] as const) {
      await tap(p, 'partInfo:' + type);
      await action(p, 'use:' + type).waitFor();
      const about = (await p.locator('.sheet').innerText()).toLowerCase();
      assert(about.includes(cells(type)), about);
      assert(!about.includes('old size'), about);
      await shot(p, name('about-' + type));
      await tap(p, 'close');
    }
    // A new one goes into the free place, as a whole.
    await tap(p, 'part:fab3');
    await settle(p);
    await press(p, FREE.x + 2, FREE.y + 1);
    await shot(p, name('laid'));
    if (await action(p, 'place').count()) await tap(p, 'place');
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
    await tap(p, 'fold');
    await tap(p, 'fitGrid');
    await settle(p);
    assert.deepEqual([await of(p, 'fab3'), await of(p, 'oldFab3')], [[FREE], [OLD]]);
    assert(!(await p.locator('.drawing output.error').count()), await p.locator('.drawing output').innerText());

    // The old one keeps its size, says so, and can be moved.
    await press(p, OLD.x + 1, OLD.y + 1);
    assert.match(await p.locator('.drydock footer .grow').innerText(), /^Fabricator III$/);
    await shot(p, name('both'));
    await tap(p, 'partInfo:oldFab3');
    await p.locator('.sheet').waitFor();
    const about = await p.locator('.sheet').innerText();
    assert(about.toLowerCase().includes(cells('oldFab3')) && about.includes('This one still has its old size. New ones take 4 by 3 cells.'), about);
    await shot(p, name('about-old'));
    // Another one of these has the present size.
    await tap(p, 'use:oldFab3');
    await settle(p);
    await shot(p, name('another'));
    await tap(p, 'place');
    await settle(p);
    assert.deepEqual([(await of(p, 'fab3')).length, await of(p, 'oldFab3')], [2, [OLD]]);
    await tap(p, 'undo');
    if (await action(p, 'clearTool').count()) await tap(p, 'clearTool');
    await tap(p, 'fitGrid');
    await settle(p);
    assert.deepEqual([await of(p, 'fab3'), await of(p, 'oldFab3')], [[FREE], [OLD]]);
    const hand = await fingers(p);
    await hand.drag(await grid(p, OLD.x + 1, OLD.y + 1), await grid(p, OLD.x + 2, OLD.y + 1));
    await settle(p);
    assert.deepEqual(await of(p, 'oldFab3'), [{ x: OLD.x + 1, y: OLD.y }]);
    await shot(p, name('moved'));
    await tap(p, 'undo');
    assert.deepEqual(await of(p, 'oldFab3'), [OLD]);

    // A blueprint, and then the order.
    await tap(p, 'designs');
    await p.locator('[name=designName]').fill('Four works');
    await tap(p, 'saveNew');
    await settle(p);
    if (await p.locator('.sheet').isVisible()) await tap(p, 'close');
    await tap(p, 'apply');
    await settle(p);
    await shot(p, name('apply'));
    if (await action(p, 'yes').count()) await tap(p, 'yes');
    await p.waitForFunction(() => Object.values({ ...window.watchBelt.ship!.modules }).some((m) => m.type === 'fab3'), undefined, { timeout: 240000 });
    const ordered = await rooms(p);
    assert.deepEqual([ordered.find((m) => m.type === 'fab3'), ordered.find((m) => m.type === 'oldFab3')], [{ type: 'fab3', ...FREE }, { type: 'oldFab3', ...OLD }]);
    for (const key of ['leaveGrid', 'close']) if (await action(p, key).count()) await tap(p, key);
    await p.evaluate(() => {
      const { watchBelt } = window;
      watchBelt.lookAtRoom(watchBelt.rooms.find((r) => r.type === 'fab3')!.id, 30);
      watchBelt.unfocus();
    });
    await settle(p);
    await shot(p, name('building'));
    await leave(p);

    // Outside of the match the blueprint has two of the present size.
    await tap(p, 'workshop');
    await action(p, 'newDesign').waitFor();
    await p.locator('[data-do^=openDesign]').first().tap();
    await p.locator('.drydock').waitFor();
    await settle(p);
    assert.deepEqual([(await of(p, 'fab3')).sort((a, b) => a.x - b.x), await of(p, 'oldFab3')], [[FREE, OLD], []]);
    await tap(p, 'fold');
    await tap(p, 'fitGrid');
    await settle(p);
    await shot(p, name('blueprint'));
    assert(!(await p.locator('.drawing output.error').count()), await p.locator('.drawing output').innerText());
    await tap(p, 'leaveGrid');
    await tap(p, 'home');
    await action(p, 'slots').waitFor();

    // In flight, all four at work.
    await save(p, false);
    await p.close();
    p = await context.newPage();
    await open(p);
    await p.waitForFunction((n) => window.watchBelt.rooms.filter((r) => /fab/i.test(r.type) && r.state === 'running').length === n, FABS.length, { timeout: 240000 });
    const look = (type: ModuleType, px: number) =>
      p.evaluate(
        ([type, px]) => {
          const { watchBelt } = window;
          watchBelt.lookAtRoom(watchBelt.rooms.find((r) => r.type === type)!.id, px);
          watchBelt.unfocus();
        },
        [type, px] as const,
      );
    // Their machines move while they work. This counts the time of the match, which passes slowly on a busy computer. A room
    // that waits for goods in between does not count.
    for (const type of FABS) {
      await look(type, 44);
      const seen = new Map<string, number>();
      const ticks: number[] = [];
      while (seen.size < 2 && (ticks.length < 2 || ticks.at(-1)! - ticks[0] < 200)) {
        await p.waitForTimeout(300);
        const [tick, state, picture] = await p.evaluate((type) => {
          const { watchBelt } = window;
          const own = +Object.entries(watchBelt.view.ships).find(([, s]) => s.own)![0];
          return [watchBelt.view.tick, watchBelt.rooms.find((r) => r.type === type)!.state, watchBelt.picture(own, [type])[0]] as const;
        }, type);
        ticks.push(tick);
        if (state === 'running') seen.set(picture, tick);
      }
      assert(seen.size > 1, `${type} stands still from tick ${ticks[0]} to ${ticks.at(-1)}`);
    }
    await freeze(p);
    for (const px of [44, 30, 18, 12, 7]) {
      await look('fab3', px);
      await settle(p);
      await shot(p, name('map-' + px));
    }
    await unfreeze(p);
    // A tap on each of them.
    for (const type of FABS) {
      await look(type, 30);
      const at = (await p.evaluate((type) => window.watchBelt.rooms.find((r) => r.type === type), type))!;
      await p.touchscreen.tap(at.x, at.y);
      await choices(p, 'recipe').waitFor();
      const panel = await p.locator('.sheet').innerText();
      assert(panel.includes(MODULES[type].name), panel);
      assert.equal(panel.includes('This one still has its old size'), type === 'oldFab3', panel);
      await shot(p, name('panel-' + type));
      await tap(p, 'close');
    }
    await context.close();
    console.log('PASS fabricators', engine.name(), width);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
