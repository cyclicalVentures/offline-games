/** Player-only first run, including real practice, a fresh race, pause/save and cold resume.
 * No session instrumentation or clock override. --production uses dist offline. */
import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
import { MADE, GOOD_INFO, type Good } from '../src/games/belt-foundry/shared';
import { film } from './belt-foundry-film';
import { action, choose, drag, observe, pinch, tap } from './belt-foundry-input';
import { bag, pour, toStock } from '../src/games/belt-foundry/core/bag';
import { COURIER_CARGO, PRACTICE_CARGO, START_CARGO } from '../src/games/belt-foundry/core/rules';
import { launch, mode, site, shot, solo } from './belt-foundry-play';
assert.notEqual(mode, 'contract', 'This test requires a real host');
const server = await site();
const url = server.resolvedUrls!.local[0];
const browser = await (process.argv.includes('--webkit') ? webkit : chromium).launch();
const context = await browser.newContext({
  viewport: { width: 874, height: 402 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: mode === 'production' ? 'allow' : 'block',
});
const errors: string[] = [];
let p = await context.newPage();
const prefix = mode + '-' + browser.browserType().name();
const key = (k: string) => tap(p, k);
const capture = (name: string) => shot(p, prefix + '-' + name);
const phase = (k: string) => p.locator('[data-step="' + k + '"]');
const step = async (k: string, timeout = 15000) => {
  await phase(k).waitFor({ timeout });
  assert.equal(await p.locator('[data-do=exchange]:visible').count(), 0);
  await capture('practice-' + k);
};
const seen = new Set<string>();
async function checkFresh(practice: boolean) {
  await p.locator('.hud').waitFor();
  // Competitive starts split the allowance between the miner and the Courier.
  const expected = practice ? PRACTICE_CARGO : toStock(pour(bag(START_CARGO), bag(COURIER_CARGO), -1));
  if (mode === 'production') {
    const sheet = p.locator('.sheet');
    await key('menu');
    assert.match(await sheet.innerText(), /Solo · 0:0[0-4] · On this phone/);
    await key('close');
    await key('cargo');
    const cargo = await sheet
      .locator('.row.rule')
      .evaluateAll((rows) =>
        Object.fromEntries(
          rows.map((row) => [
            row.querySelector('span')!.textContent,
            Number(row.querySelector('b')!.textContent),
          ]),
        ),
      );
    assert.deepEqual(
      cargo,
      Object.fromEntries(Object.entries(expected).map(([k, n]) => [GOOD_INFO[k as Good].name, n])),
    );
    await capture(practice ? 'practice-cargo' : 'competitive-cargo');
    await key('close');
    await key('systems');
    const rooms = await sheet.innerText();
    assert.equal(/Drill/.test(rooms), !practice);
    assert.doesNotMatch(rooms, /Fabricator/);
    await key('close');
    await key('race');
    assert.equal(await sheet.locator('h3').count(), practice ? 1 : 2);
    await key('close');
    console.log(
      'Fresh',
      practice ? 'practice' : 'competitive',
      'clock, rooms and cargo through the offline controls',
      cargo,
    );
    return;
  }
  const state = await p.evaluate(() => {
    const { ship, view } = window.watchBelt;
    if (!ship) throw Error('No player ship');
    return {
      match: view.match,
      practice: view.practice,
      tick: view.tick,
      corps: Object.keys(view.corps).length,
      stock: ship.cargo.stock,
      other: Object.values(view.ships).flatMap(s => s.own && s !== ship ? [s.cargo.stock] : []),
      rooms: Object.values(ship.modules).map((m) => m.type),
      bots: ship.crew.bots,
    };
  });
  assert(!seen.has(state.match), 'Requires a distinct match');
  seen.add(state.match);
  assert.equal(state.practice, practice);
  // In practice the other one is the target.
  assert.equal(state.corps, 2);
  assert(state.tick < 50, 'New session must start on a fresh clock');
  assert.equal(state.rooms.includes('drill'), !practice);
  assert(!state.rooms.includes('fab1'));
  assert.deepEqual(state.stock, expected);
  assert.deepEqual(state.other, practice ? [] : [COURIER_CARGO]);
  assert.equal(state.bots, 10);
  console.log(
    practice ? 'Practice' : 'Race',
    state.tick,
    state.stock,
    'bots',
    state.bots,
    'corps',
    state.corps,
  );
}
try {
  await launch(p, url, errors);
  if (mode === 'dev') await observe(p);
  if (mode === 'production') await context.setOffline(true);
  await capture('title');
  await key('practice');
  await checkFresh(true);
  await step('intro');
  assert.match(await phase('intro').innerText(), /warp drive[^]*Warp Energy Core.*Hyperspace Manifold.*Warp GNC/i);
  await key('skip');
  await action(p, 'solo').waitFor();
  await solo(p, 7, 1);
  await checkFresh(false);
  await key('menu');
  await key('exit');
  await key('practice');
  await checkFresh(true);
  const marked = p.locator('.hud .shown');
  assert.equal(await marked.count(), 0);
  await key('nextLesson');
  await marked.waitFor();
  assert.equal(await marked.innerText(), '0/3');
  await capture('practice-race');
  // The tracker opens from here and says the same.
  await marked.tap();
  assert.match(await p.locator('.sheet').innerText(), /warp drive[^]*one ship[^]*all three running at the same time[^]*Warp energy core[^]*Hyperspace manifold[^]*Warp GNC/i);
  await capture('practice-tracker');
  await key('close');
  await key('nextLesson');
  assert.match(await phase('intro').innerText(), /ore[^]*fabricators/i);
  assert.equal(await marked.count(), 0);
  await capture('practice-way');
  await key('nextLesson');
  // The eight optional ship tour stops are tested in e2e-belt-foundry-goal.ts.
  await step('drill');
  for (const [name, next] of [
    ['drill', 'fab'],
    ['fab1', 'recipe'],
  ]) {
    await key('build');
    await p.locator('[data-part="' + name + '"].active').waitFor({ state: 'attached' });
    await capture('placing-' + name);
    await key('place');
    await key('apply');
    await p.locator('.workshop').waitFor({ state: 'hidden' });
    if (name === 'drill') {
      await step('mining');
      await key('lessonMine');
      await step('collect', 90000);
      if (process.env.BELT_FILM) {
        await film(p, 'dig', 5);
        await key('center');
        await film(p, 'ores', 10);
      }
    }
    await step(next, 90000);
  }
  await phase('recipe').filter({ hasText: 'select' }).waitFor({ timeout: 120000 });
  const text = await phase('recipe').innerText();
  const good = MADE.find((g) => text.includes('select ' + GOOD_INFO[g].name + '.'));
  assert(good, text);
  await key('systems');
  await p
    .getByRole('button', { name: /Fabricator I/ })
    .first()
    .tap();
  await choose(p, 'recipe', good);
  await step('output');
  await p.locator('.sheet .advanced summary').tap();
  await p.locator('[name=limit]').waitFor();
  // No limit by itself, and one can still be set.
  assert.equal(await p.locator('[name=limit]').inputValue(), '');
  assert.match(await p.locator('.sheet').innerText(), /No stock limit/);
  if (await action(p, 'lessonTarget').isVisible()) await key('lessonTarget');
  else await key('close');
  if (process.env.BELT_FILM) {
    await key('center');
    if (browser.browserType().name() === 'chromium') {
      await film(p, 'feed', 3);
      // The lesson's first addition sits above the bridge. Pan it onto
      // the camera axis before pinching to zoom.
      const session = await p.context().newCDPSession(p);
      await drag(session, { x: 470, y: 208 }, { x: 470, y: 257 });
      await pinch(session, { x: 475, y: 235 });
      await pinch(session, { x: 475, y: 235 });
      await session.detach();
    }
    await film(p, 'factory', 18, 145);
  }
  await step('done', 90000);
  await action(p, 'newShip').waitFor();
  await key('nextLesson');
  await step('target');
  assert.match(await phase('target').innerText(), /Stop mining & fly/);
  assert.doesNotMatch(await phase('target').innerText(), /On the way|Course set/);
  await key('lessonFly');
  await phase('target').filter({ hasText: 'Course set' }).waitFor();
  if (mode === 'dev') assert.deepEqual(await p.evaluate(() => window.watchBelt.ship!.route.map(w => w.kind)), ['move']);
  await capture('practice-leaving-mine');
  await key('skip');
  console.log('Practice reached the first batch of', good);
  await solo(p, 7, 1);
  await checkFresh(false);
  await capture('fresh');
  assert.equal(await phase('intro').count(), 0);
  await key('systems');
  await p.getByRole('button', { name: /Drill/i }).first().tap();
  await capture('drill');
  await key('close');
  await key('race');
  assert.match(await p.locator('.sheet').innerText(), /three rooms on one ship/);
  await key('close');
  await key('route');
  await key('stance:hold');
  await p.locator('[data-do="stance:hold"].active').waitFor();
  await key('close');
  await key('pause');
  await action(p, 'resume').waitFor();
  await key('menu');
  await key('save');
  await p.locator('.toast').filter({ hasText: /Saved/ }).waitFor();
  await key('exit');
  await action(p, 'slots').waitFor();
  await p.close();
  p = await context.newPage();
  await launch(p, url, errors);
  await key('slots');
  await key('slot:0');
  await key('resume');
  await p.locator('.sheet').waitFor({ state: 'hidden' });
  await key('route');
  await p.locator('[data-do="stance:hold"].active').waitFor();
  await key('close');
  await capture('restored');
  assert.deepEqual(errors, []);
  console.log('PASS', prefix, 'practice, fresh race and persisted stance after cold resume');
} catch (e) {
  console.error(errors, (await p.locator('body').innerText()).slice(-550));
  await capture('failure');
  throw e;
} finally {
  await browser.close();
  await server.close();
}
