/** One mobile browser at a time, real local authority, no skipped ticks or injected match state.
 * Run with node --import tsx scripts/e2e-belt-foundry-colony-practice.ts [--webkit]. */
import assert from 'node:assert/strict';
import { home, key, openBelt, phones, seen, tap, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { problems } from '../src/games/belt-foundry/core/audit';
import { START_CASH } from '../src/games/belt-foundry/core/rules';
import type { State } from '../src/games/belt-foundry/core/state';
import { COLONY_LESSON_SEED } from '../src/games/belt-foundry/shared/colony-practice';
import { credits } from '../src/games/belt-foundry/ui/expedition/offers';

const webkit = process.argv.includes('--webkit');
const engine = webkit ? 'webkit' : 'chromium';
const errors: string[] = [];
const server = await site('dev');
const [{ page: p, browser, name }] = await phones(1, errors, [engine], webkit ? { width: 844, height: 390 } : { width: 568, height: 320 });
const origin = server.resolvedUrls!.local[0];
const capture = (name: string) => shot(p, engine + '-' + name);
const state = async (): Promise<State> => JSON.parse(await p.evaluate(() => window.beltTable.real().state));
const coach = p.locator('.shuttle .coach');
const actions: string[] = [];
const collect = async () => actions.push(...await p.evaluate(() => window.beltTable.applied.map((a) => a.ok ? a.type : 'rejected ' + a.type)));
const press = (k: string) => tap(p, k);
async function point(k: string, screenshot = k) {
  await key(p, 'course:' + k).waitFor({ timeout: 95000 });
  const clipped = await p.locator('.shuttle .coach > div, .shuttle .orders, .shuttle .hud').evaluateAll((els) =>
    els.filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1 ||
      el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().bottom > innerHeight + 1).map((el) => el.textContent));
  assert.deepEqual(clipped, [], 'All guidance and buttons fit on the phone');
  console.log(engine, (await state()).tick, await seen(p));
  await capture(screenshot);
  await press('course:' + k);
}

async function restore() {
  await press('slots');
  assert.match(await key(p, 'slot:0').innerText(), /Colony practice/);
  await press('slot:0');
  await key(p, 'resume').waitFor();
  await press('resume');
  await coach.waitFor();
}

try {
  await home(p, origin, name);
  await openBelt(p);
  await watch(p);
  assert(await key(p, 'practice').isVisible() && await key(p, 'colonyPractice').isVisible());
  await capture('both-lessons');
  await press('help');
  await capture('guide');
  await press('colonyPractice');
  await coach.waitFor();
  const other = await state();
  assert.equal(other.mode, 'colony');
  assert(other.practice);
  await press('exit');

  await press('solo');
  await press('mode:colony');
  await press('rivals:4');
  await capture('selection');
  await press('colonyPractice');
  await coach.waitFor();
  const start = await state();
  assert.notEqual(start.match, other.match);
  assert.equal(start.seed, COLONY_LESSON_SEED);
  assert.equal(start.corps.length, 1);
  assert.equal(start.accounts[0].cash, 0);
  assert(start.practice && start.colony);
  await point('prepare');
  await point('refit');
  await point('transfer');
  await coach.filter({ hasText: 'Bots at work' }).waitFor();
  await capture('loading');
  await coach.filter({ hasText: 'Build an air reserve' }).waitFor({ timeout: 35000 });
  await capture('reserve');
  await point('board');
  await point('visitDepot');
  await point('check', 'air');
  await point('check', 'meals');
  await press('pause');
  await key(p, 'resume').waitFor();
  await press('save');
  await p.locator('.toast').filter({ hasText: 'Saved' }).waitFor();
  const halfway = await state();
  assert(halfway.hulls[0].route.length && halfway.colony!.people.tallies[0].boarded === 2);
  await collect();
  await press('exit');
  await key(p, 'slots').waitFor();
  await p.reload();
  await p.locator('.bf .home').waitFor();
  await watch(p);
  // Dev server serves the app and its modules. The match itself resumes and runs offline.
  await press('slots');
  await key(p, 'slot:0').waitFor();
  await press('back');
  await key(p, 'slots').waitFor();
  await p.context().setOffline(true);
  await restore();
  const resumed = await state();
  assert.equal(resumed.match, start.match);
  assert(resumed.tick >= halfway.tick && resumed.hulls[0].route.length);
  assert.match(await coach.innerText(), /Comfort/);
  await point('check', 'resume-comfort');
  await point('check', 'fare');
  await point('check', 'resume-air');
  await point('check', 'resume-meals');
  await press('fit');
  await capture('route');
  await press('center');
  await point('disembark');
  await coach.filter({ hasText: 'Crossing' }).waitFor();
  await capture('crossing');
  await coach.filter({ hasText: 'Two settlers delivered' }).waitFor({ timeout: 30000 });
  const paid = await state();
  const tally = paid.colony!.people.tallies[0];
  assert.equal(tally.delivered, 2);
  assert.equal(tally.dead, 0);
  assert(tally.fares > 0);
  assert.equal(tally.fares, paid.colony!.town.fares[0]);
  assert.equal(tally.fares, paid.accounts[0].cash);
  assert((await p.locator('.orders').innerText()).includes(credits(tally.fares)));
  assert.deepEqual(problems(paid), []);
  assert.equal(paid.result, null);
  await collect();
  assert.deepEqual(actions, ['refit', 'transfer', 'board', 'visitDepot', 'disembark']);
  await capture('paid');
  await p.locator('.orders [data-do=exit]').tap();
  await restore();
  await coach.filter({ hasText: 'Two settlers delivered' }).waitFor();
  assert.equal((await state()).accounts[0].cash, tally.fares);
  await press('exit');
  await p.context().setOffline(false);

  await press('practice');
  await p.locator('[data-step=intro]').waitFor();
  assert.equal((await state()).mode, 'warp');
  await press('skip');
  const saves = new Map<string, string>();
  const kept = (match: string) => p.evaluate((id) => window.beltTable.kept(id), match);
  for (const mode of ['warp', 'colony']) {
    await press('solo');
    await press('mode:' + mode);
    await press('rivals:0');
    await p.locator('[name=seed]').fill(String(COLONY_LESSON_SEED));
    await press('start');
    await p.locator('.hud').waitFor();
    const fresh = await state();
    assert.equal(fresh.mode, mode);
    assert(!fresh.practice && fresh.tick < 100 && fresh.seed === start.seed && fresh.match !== start.match);
    assert.equal(fresh.accounts[0].cash, START_CASH);
    assert(fresh.accounts[0].stock.every((b) => b.every((n) => !n)));
    assert.equal(await p.locator('.coach').count(), 0);
    if (mode === 'colony') {
      assert(fresh.corps.some((c) => c.raider));
      assert.equal(fresh.colony!.town.fares[0], 0);
      await press('close');
    }
    await press('menu');
    await press('exit');
    await key(p, 'solo').waitFor();
    saves.set(fresh.match, await kept(fresh.match));
  }
  await press('colonyPractice');
  await coach.waitFor();
  await press('course:prepare');
  await press('course:refit');
  await key(p, 'course:transfer').waitFor();
  await press('exit');
  await key(p, 'solo').waitFor();
  for (const [id, before] of saves) {
    assert(before && before !== 'null');
    assert.equal(await kept(id), before, 'practice leaves the existing competitive save unchanged');
  }
  assert.deepEqual(errors, []);
  console.log('PASS', engine, 'Colony practice, reload, offline resume, Warp and standard starts', { elapsedTicks: paid.tick - start.tick, tally });
} catch (err) {
  console.error('At failure', await seen(p), errors);
  await capture('failure');
  throw err;
} finally {
  await browser.close();
  await server.close();
}
