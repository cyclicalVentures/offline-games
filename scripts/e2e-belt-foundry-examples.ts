/** Run with node --import tsx scripts/e2e-belt-foundry-examples.ts
 * Two phone-sized clients, one real lobby. Only read the draft and view back. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { site, shot } from './belt-foundry-play';
import { phones, home, joinLobby, openBelt, key, tap, seen } from './belt-foundry-party';
import { grid as cell, observe, pieces, reveal } from './belt-foundry-input';
import { changes, layOver } from '../src/games/belt-foundry/ui/plan';
import { examplesFor } from '../src/games/belt-foundry/ui/examples';
import { CELL, inspect, type GameMode, type Placed } from '../src/games/belt-foundry/shared';
import { contents } from '../src/games/belt-foundry/ui/presentation';

const server = await site('dev');
const errors: string[] = [];
const table = await phones(2, errors, ['chromium', 'webkit'], { width: 568, height: 320 });
const [h, g] = table.map((x) => x.page);
const both = <T>(work: (p: Page, i: number) => Promise<T>) => Promise.all([h, g].map(work));
const snap = (p: Page, name: string) => shot(p, (p === h ? 'chromium-568' : 'webkit-956') + '-' + name);
const saved = (p: Page) =>
  p.evaluate(
    async (path) => ((await import(path)) as typeof import('../src/games/belt-foundry/ui/designs')).designs(),
    '/src/games/belt-foundry/ui/designs.ts',
  );
const grid = (p: Page) => p.locator('.drydock canvas').waitFor();
const sheetClosed = (p: Page) => p.locator('.sheet').waitFor({ state: 'hidden' });
const plain = (rooms: Placed[]) => rooms.map(({ x, y, rot, type }) => ({ x, y, rot, type }));
const review = async (p: Page, mode?: GameMode) => {
  const all = examplesFor(mode);
  assert.equal(await p.locator('[data-do^="example:"]').count(), all.length);
  for (const d of all) {
    const card = key(p, 'example:' + d.key);
    const { bots, output, bom, handling } = inspect(d.pieces);
    const text = await card.textContent();
    assert(
      text?.includes(contents(bom)) &&
        text.includes(bots + ' bots') &&
        text.includes(output + ' energy/s') &&
        text.includes((handling.speed / CELL).toFixed(1) + ' cells/s'),
    );
    assert(
      await card.evaluate((el) =>
        [el, ...el.querySelectorAll('span,small')].every((x) => x.scrollWidth <= x.clientWidth + 1),
      ),
      d.name + ' clipped',
    );
  }
};
async function library(p: Page, i: number) {
  await home(p, server.resolvedUrls!.local[0], table[i].name);
  await openBelt(p);
  await observe(p);
  await tap(p, 'workshop');
  await key(p, 'newDesign').waitFor();
  await p.context().setOffline(true);
  await review(p);
  await snap(p, 'library');
  for (const d of examplesFor()) {
    const card = key(p, 'example:' + d.key);
    await card.scrollIntoViewIfNeeded();
    if (d.key === 'shuttle') await snap(p, 'passenger-card');
    await card.tap();
    await grid(p);
    assert.deepEqual(plain(await pieces(p)), d.pieces);
    assert.equal(await key(p, 'category:Passengers').count(), d.key === 'shuttle' ? 1 : 0);
    assert(await key(p, 'apply').isEnabled());
    if (d.key === 'shuttle') {
      await snap(p, 'shuttle');
      await tap(p, 'capacity');
      await p.locator('.sheet').waitFor();
      assert.match(await p.locator('.sheet').innerText(), /2 berths/);
      await snap(p, 'ratings');
      await tap(p, 'close');
    }
    await tap(p, 'leaveGrid');
  }
  assert.deepEqual(await saved(p), []);
  assert.equal(await p.locator('[data-do^="openDesign:"]').count(), 0);
  const original = examplesFor()[0];
  const other = i ? 'Guest miner' : 'Host miner';
  for (const change of [false, true]) {
    await tap(p, 'example:miner');
    await grid(p);
    if (change) {
      await reveal(p, 'category:Structure');
      await tap(p, 'part:corridor');
      await tap(p, 'place');
      if (await key(p, 'clearTool').count()) await tap(p, 'clearTool');
      assert.equal((await pieces(p)).length, original.pieces.length + 1);
    }
    await tap(p, 'apply');
    const name = p.locator('input[name=designName]');
    assert.equal(await name.inputValue(), change ? 'Miner 2' : 'Miner');
    if (change) await name.fill(other);
    await tap(p, 'saveDesign');
    await sheetClosed(p);
    await tap(p, 'leaveGrid');
  }
  const own = await saved(p);
  assert.deepEqual(
    own.map((d) => d.name),
    [other, 'Miner'],
  );
  assert.deepEqual(own[1].pieces, original.pieces);
  await snap(p, 'saved');
  await p.context().setOffline(false);
  await p.reload();
  await p.locator('.bf .home').waitFor();
  await observe(p);
  await tap(p, 'workshop');
  assert.deepEqual(await saved(p), own);
  for (const d of own) {
    await tap(p, 'openDesign:' + d.id);
    await grid(p);
    assert.deepEqual(plain(await pieces(p)), d.pieces);
    await tap(p, 'leaveGrid');
  }
  await tap(p, 'example:miner');
  await grid(p);
  assert.deepEqual(plain(await pieces(p)), original.pieces);
  await tap(p, 'leaveGrid');
  await tap(p, 'home');
  await p.locator('.lib-back').tap();
  await p.locator('.lib-lobby').waitFor();
  console.log(table[i].name, 'offline workshop, five originals, edit, independent copies and reload passed');
}
const assets = (p: Page) =>
  p.evaluate(() => {
    const { ships, me } = window.watchBelt.view;
    return {
      ships: Object.entries(ships).flatMap(([id, s]) => (s.own ? [id] : [])),
      cash: me.cash,
      steel: me.owned.steel,
    };
  });
async function applyFreighter(p: Page, tag: string) {
  const kept = await saved(p);
  await tap(p, 'apply');
  await tap(p, 'yes');
  await p.locator('.drydock').waitFor({ state: 'hidden' });
  await p.waitForFunction(() => Object.values(window.watchBelt.ship!.ghosts).some(g => g.type === 'reactionWheel' && g.wanting.motor === 1));
  assert.deepEqual(await saved(p), kept);
  await snap(p, tag + '-applied');
  console.log(tag, p === g ? 'guest' : 'host', 'Apply accepted, missing motor still required');
}

async function editShip(p: Page, mode: GameMode, solo = false) {
  const tag = mode + (solo ? '-solo' : '') + '-edit';
  const designs = await saved(p);
  const before = await assets(p);
  const all = examplesFor(mode);
  await tap(p, 'build');
  const base = await pieces(p);
  const cards = p.locator('.starter-ships button');
  const shelf = async () => {
    await tap(p, 'designs');
    await cards.first().waitFor();
    assert.deepEqual(await cards.evaluateAll(buttons => buttons.map(b => b.dataset.do)), all.map(d => 'example:' + d.key));
    assert.equal(await p.locator('.sheet [data-do^="openDesign:"]').count(), designs.length);
    assert.match(await p.locator('.sheet').innerText(), /Built-in ships[\s\S]*My designs/);
  };
  for (const d of all) {
    await shelf();
    if (d.key === 'miner') {
      assert(await cards.evaluateAll(buttons => buttons.every(b => {
        const box = b.getBoundingClientRect();
        return box.width >= 44 && box.height >= 44 && box.top >= 0 && box.bottom <= innerHeight &&
          b.scrollWidth <= b.clientWidth + 1 && b.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      })));
      await snap(p, tag + '-starters');
    }
    await tap(p, 'example:' + d.key);
    await sheetClosed(p);
    const layout = layOver(base, d.pieces);
    assert.deepEqual(await pieces(p), layout);
    assert(await key(p, 'apply').isEnabled());
    const needed = inspect(changes(base, layout).add).bom;
    assert.deepEqual(await p.evaluate(() => window.watchBelt.bill), needed);
    if (d.key === 'miner') {
      assert.deepEqual(needed, { steel: 10, motor: 1 });
      await tap(p, 'materials');
      await p.locator('.sheet').waitFor();
      assert.match(await p.locator('.sheet').innerText(), /moved at no cost/);
      await snap(p, tag + '-parts');
      await tap(p, 'close');
    }
    await tap(p, 'undo');
    assert.deepEqual(await pieces(p), base);
  }
  const mine = designs.find(d => d.name === 'Miner')!;
  await shelf();
  await tap(p, 'openDesign:' + mine.id);
  await sheetClosed(p);
  assert.deepEqual(await pieces(p), layOver(base, mine.pieces));
  const bay = (await pieces(p)).find(part => part.type === 'quarters')!;
  const spot = await cell(p, bay.x + 1, bay.y + 1);
  await p.touchscreen.tap(spot.x, spot.y);
  await tap(p, 'erase');
  assert(await key(p, 'apply').isDisabled());
  // The draft decoder restores an explicit undefined id for a new room.
  const draft = (await pieces(p)).map(m => ({ ...m, id: m.id }));
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  assert.deepEqual(await pieces(p), draft);
  await shelf();
  assert(await key(p, 'saveNew').isDisabled());
  assert(await key(p, 'saveDesign').isDisabled());
  await tap(p, 'example:freighter');
  await p.locator('.ask').waitFor();
  await snap(p, tag + '-keep');
  await tap(p, 'no');
  await tap(p, 'close');
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  assert.deepEqual(await pieces(p), draft);
  await shelf();
  await tap(p, 'example:freighter');
  await tap(p, 'yes');
  await sheetClosed(p);
  assert(await key(p, 'apply').isEnabled());
  assert.deepEqual(await pieces(p), layOver(base, all.find(d => d.key === 'freighter')!.pieces));
  await tap(p, 'undo');
  assert.deepEqual(await pieces(p), draft);
  await shelf();
  assert.match(await key(p, 'saveDesign').innerText(), /Replace .*Miner/);
  await tap(p, 'close');
  await tap(p, 'redo');
  await shelf();
  assert.equal(await key(p, 'saveDesign').count(), 0);
  await tap(p, 'close');
  await tap(p, 'apply');
  await p.locator('.ask').waitFor();
  assert.match(await p.locator('.ask').innerText(), /Dismantle/);
  await tap(p, 'no');
  assert.deepEqual(await assets(p), before);
  assert.deepEqual(await saved(p), designs);
  if (solo) await applyFreighter(p, tag);
  else await tap(p, 'leaveGrid');
  console.log(tag, p === h ? 'host' : 'guest', all.length, 'built-ins, cost, saved copy, draft recovery, bay guard and Undo passed');
}

async function inMatch(p: Page, mode: GameMode) {
  // On the smallest phone the opening Colony briefing covers the Build controls.
  if (await key(p, 'close').isVisible()) await tap(p, 'close');
  const before = await assets(p);
  assert.equal(before.ships.length, 1);
  const original = await saved(p);
  await editShip(p, mode);
  await tap(p, 'newShip');
  await grid(p);
  const base = plain(await pieces(p));
  await tap(p, 'designs');
  await p.locator('.sheet').waitFor();
  await review(p, mode);
  if (mode === 'colony') {
    for (const d of examplesFor(mode).slice(0, -1)) {
      await tap(p, 'example:' + d.key);
      await sheetClosed(p);
      assert.deepEqual(plain(await pieces(p)), d.pieces);
      await tap(p, 'undo');
      assert.deepEqual(plain(await pieces(p)), base);
      await tap(p, 'designs');
    }
  }
  if (mode === 'warp') {
    const passenger = original.find((d) => d.name === 'My shuttle')!;
    const blocked = key(p, 'openDesign:' + passenger.id);
    assert.match(await blocked.innerText(), /Unavailable/);
    await blocked.tap();
    assert.match(await p.locator('.sheet [role=alert]').innerText(), /Unavailable/);
    assert.deepEqual(plain(await pieces(p)), base);
  }
  const example = examplesFor(mode).at(-1)!;
  const card = key(p, 'example:' + example.key);
  await card.scrollIntoViewIfNeeded();
  await snap(p, mode + '-choices');
  await card.tap();
  await sheetClosed(p);
  assert.deepEqual(plain(await pieces(p)), example.pieces);
  await snap(p, mode + '-copy');
  await tap(p, 'materials');
  await p.locator('.sheet').waitFor();
  await snap(p, mode + '-bill');
  await tap(p, 'close');
  await tap(p, 'undo');
  assert.deepEqual(plain(await pieces(p)), base);
  await tap(p, 'redo');
  if (mode === 'colony') {
    await tap(p, 'designs');
    await p.locator('input[name=designName]').fill('My shuttle');
    await tap(p, 'saveNew');
    await sheetClosed(p);
    assert.deepEqual((await saved(p))[0].pieces, example.pieces);
  }
  await tap(p, 'leaveGrid');
  await tap(p, 'newShip');
  await grid(p);
  assert.deepEqual(plain(await pieces(p)), example.pieces);
  await tap(p, 'designs');
  const miner = original.find((d) => d.name === 'Miner')!;
  await tap(p, 'openDesign:' + miner.id);
  if (mode === 'warp') await tap(p, 'yes');
  await sheetClosed(p);
  assert.deepEqual(plain(await pieces(p)), miner.pieces);
  assert.deepEqual(
    (await saved(p)).filter((d) => mode === 'warp' || d.name !== 'My shuttle'),
    original,
  );
  assert.deepEqual(await assets(p), before);
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  assert.deepEqual(await p.evaluate(() => window.watchBelt.bill), { steel: 42, motor: 1 });
  await applyFreighter(p, mode + '-edit');
  console.log(
    p === h ? 'Host' : 'Guest',
    mode,
    'New Ship, filtering, undo, reopen and reuse with no purchases or free rooms passed',
  );
}
try {
  await g.setViewportSize({ width: 956, height: 440 });
  await both(library);
  await openBelt(h, 'solo');
  await tap(h, 'mode:warp');
  await tap(h, 'rivals:0');
  await tap(h, 'start');
  await h.locator('canvas[data-surface=map]').waitFor();
  if (await key(h, 'close').isVisible()) await tap(h, 'close');
  await editShip(h, 'warp', true);
  await tap(h, 'menu');
  await tap(h, 'exit');
  await key(h, 'slots').waitFor();
  await h.locator('.lib-back').tap();
  await h.locator('.lib-lobby').waitFor();
  await joinLobby(h, [g]);
  for (const mode of ['colony', 'warp'] as const) {
    for (const p of [h, g]) {
      const role = p === h ? 'host' : 'guest';
      if (mode === 'colony') await openBelt(p, role);
      else await tap(p, role);
      await key(p, 'ready').waitFor();
    }
    await tap(h, 'mode:' + mode);
    await tap(h, 'rivals:0');
    for (const p of [h, g]) await tap(p, 'ready');
    await h.locator('[data-do=start]:enabled').waitFor();
    await tap(h, 'start');
    await both(async (p) => {
      await p.locator('canvas[data-surface=map]').waitFor();
      await p.waitForFunction(() => !window.watchBelt.paused);
      assert.equal(await p.evaluate(() => window.watchBelt.view.mode), mode);
      await inMatch(p, mode);
    });
    if (mode === 'colony')
      for (const p of [g, h]) {
        await tap(p, 'menu');
        await tap(p, 'exit');
        await key(p, 'slots').waitFor();
      }
  }
  assert.deepEqual(errors, []);
  console.log('PASS example blueprints on Chromium and WebKit in solo and paired games');
} catch (err) {
  console.error(err, errors);
  await both(async (p) => {
    console.log(await seen(p));
    await snap(p, 'failure');
  });
  process.exitCode = 1;
} finally {
  await Promise.all(table.map((s) => s.browser.close()));
  await server.close();
}
