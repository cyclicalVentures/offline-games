/** Real WebRTC table. The only setup is a second working shipyard for each owner.
 * Commands, changes of ship and save/reconnect go through the launcher and touch UI. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import type { GameMode, ModuleType } from '../src/games/belt-foundry/shared';
import { along, shipAt } from '../tests/belt-foundry/colony/people-ships';
import { action, choose, enterAmount, observe, tap } from './belt-foundry-input';
import { comeBack, NAMES, openBelt, phones, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { beginWith } from './belt-foundry-trip';
import { flaws, viewport } from './belt-foundry-viewport';

const mode: GameMode = process.argv.includes('--colony') ? 'colony' : 'warp';
const state = newMatch({ match: 'automation', mode, seed: 7, minutes: 30,
  players: NAMES.slice(0, 2).map(name => ({ name, human: true })) });
const ids = [0, 1].map(seat => {
  const ship = shipAt(state, seat, along(['command', 'quarters', 'automationCore', 'reactor',
    'fab1', 'largeStorage', 'quarters', 'reactor', 'fab3']),
    { iron: 34, carbon: 16, copper: 24, control: 4, wafer: 6, steel: 8, wire: 6, niu: 1 }, seat);
  ship.name = seat ? 'Northwind' : 'Blue Horizon Freight One';
  return ship.id;
});
const audit = (s: State) => assert.deepEqual([...problems(s), ...tallyProblems(s)], []);
audit(state);
const errors: string[] = [];
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const seats = await phones(2, errors, ['chromium', 'webkit']);
const [host, guest] = seats.map(s => s.page);
const each = <T>(run: (p: Page, seat: number) => Promise<T>) => Promise.all([host, guest].map(run));
const ready = (p: Page) => p.waitForFunction(() => !!window.beltTable.state && !window.beltTable.state.pause && window.beltTable.view.tick > 3);
const camera = async (p: Page, type: ModuleType) => {
  const { x, y } = await p.evaluate(t => window.watchBelt.room(t), type);
  await p.touchscreen.tap(x, y);
  await p.locator('.sheet').waitFor();
};
const jobs = (p: Page, ship: number) => p.evaluate(id => {
  const s = window.beltTable.view.ships[id];
  return s.own ? s.automation!.jobs.map(j => ({ id: j.id, plan: j.plan, paused: j.paused })) : [];
}, ship);
try {
  await beginWith(host, guest, origin, state);
  await each(ready);
  await each(async (p, seat) => {
    const ship = ids[seat];
    const prefix = mode + (seat ? '-guest-' : '-host-');
    p.on('dialog', d => { errors.push('Native dialog ' + d.type()); void d.dismiss(); });
    await observe(p);
    await p.waitForFunction(() => { try { return !!window.watchBelt.ship; } catch { return false; } });
    const cdp = seat ? undefined : await p.context().newCDPSession(p);
    // Safe insets are simulated. Test both the notch and home indicator.
    const landscape = () => seat ? viewport(p, cdp, 874, 402, 62) : viewport(p, cdp, 568, 320, 0);
    const portrait = () => seat ? viewport(p, cdp, 402, 874, 62) : viewport(p, cdp, 360, 800, 24);
    let area = await landscape();
    const snap = async (stage: string, primary = '') => {
      await p.waitForTimeout(160);
      await shot(p, prefix + stage);
      const issues = await flaws(p, area, primary);
      const clipped = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(
        '.auto-console, .auto-fields, .auto-nav, .auto-focus, .auto-list, .auto-ops, .auto-more, .auto-reading, .sheet>.scroll, .picker, .picker .scroll, .number-pad, .trade-top'
      )].filter(e => e.clientWidth && !e.closest('[inert]') && e.scrollWidth > e.clientWidth + 1)
        .map(e => e.className + ' clips ' + (e.scrollWidth - e.clientWidth)));
      issues.push(...clipped);
      errors.push(...issues.map(issue => prefix + stage + ' ' + issue));
      console.log(prefix + stage, issues);
    };
    const key = (k: string, within = '') => tap(p, k, within);
    if (await action(p, 'close').isVisible()) await key('close');
    const locked = action(p, 'automation');
    assert.equal(await locked.getAttribute('data-locked'), 'true');
    await snap('starter', 'automation');
    await key('automation');
    const sheet = p.locator('.sheet');
    const manager = p.locator('.auto-console');
    const checkLocked = async () => {
      await manager.locator('.auto-unlock').waitFor();
      assert.equal((await manager.locator('.auto-unlock').innerText()).trim(),
        'Automations are unlocked by adding an Automation Core to your ship');
      assert.equal(await manager.locator('.auto-body :is(button,input):enabled').count(), 0);
      assert.equal(await manager.locator('[data-do^="autoType:"]').count(), 3);
      assert(!/NIU sources|Build Core|Missing|Add an Automation Core/.test(await manager.innerText()));
      assert.equal(await manager.locator('.materials').count(), 0);
    };
    await checkLocked();
    await snap('locked', 'leaveMarket');
    area = await portrait();
    await checkLocked();
    await snap('locked-portrait', 'leaveMarket');
    await key('leaveMarket');
    area = await landscape();
    await key('fit');
    await snap('belt', 'center');
    await key('center');
    await key('ships');
    await snap('fleet', 'rename');
    await key('choose:' + ship, '.sheet');
    await p.waitForFunction(id => {
      const s = window.beltTable.view.ships[id];
      return s?.own && s.automation?.powered === 1;
    }, ship);
    assert(!await action(p, 'automation').getAttribute('aria-disabled'));
    await key('center');
    await p.waitForTimeout(300);
    await snap('deck', 'automation');
    const coveredRooms = () => p.evaluate(() => (['command', 'automationCore', 'fab3'] as const).filter(type => {
      const { x, y } = window.watchBelt.room(type);
      return !document.elementFromPoint(x, y)?.matches('canvas[data-surface=map]');
    }));
    assert.deepEqual(await coveredRooms(), [], 'Center leaves all three rooms tappable');
    await camera(p, 'automationCore');
    await snap('room', 'close');
    assert.deepEqual(await coveredRooms(), [], 'The inspector clears both ends of the hull');
    assert.match(await sheet.innerText(), /Powered/);
    assert.equal(await sheet.locator('.advanced[open]').count(), 0);
    await key('automation', '.sheet');
    await snap('industry', 'auto:submit');
    await key('auto:details');
    await snap('preview', 'auto:details');
    assert.match(await p.locator('.auto-form').innerText(), /Make 6 Steel/);
    assert.equal((await p.locator('.auto-form').innerText()).match(/1 batch · 6 units/g)?.length, 1);
    await key('auto:details');
    await key('pick:autoProduct');
    await snap('recipes', 'unpick');
    assert.equal(await p.locator('.picker [data-value=niu]').count(), mode === 'warp' ? 1 : 0);
    await p.locator('.picker [role=option][data-value=wire]').tap();
    await key('autoTarget:maintain');
    await enterAmount(p, 'autoQty', '300');
    const add = async (id: number) => {
      await key('auto:submit');
      await action(p, 'auto:pause:' + id).waitFor();
      assert.equal((await jobs(p, ship)).length, id);
    };
    await add(1);
    await snap('first', 'auto:pause:1');
    assert.equal(await action(p, 'auto:pause:1').innerText(), 'Pause job');
    assert.deepEqual((await jobs(p, ship))[0].plan, { kind: 'industry', good: 'wire', target: 'maintain', qty: 300 });
    await key('digits:autoGoal-1');
    await snap('quantity', 'acceptDigits');
    await key('digit:4', '.number-pad');
    await key('digit:00', '.number-pad');
    await key('acceptDigits');
    await p.waitForFunction(id => {
      const s = window.beltTable.view.ships[id];
      return s.own && s.automation!.jobs.some(j => j.id === 1 && j.plan.kind === 'industry' && j.plan.qty === 400);
    }, ship);
    await snap('retargeted');
    await key('auto:rooms');
    await snap('modules');
    await p.locator('.auto-machines button').filter({ hasText: 'Fabricator I ' }).first().tap();
    await action(p, 'fabAuto').waitFor();
    await snap('fabricator', 'close');
    const advanced = sheet.locator('details.advanced');
    assert.equal(await advanced.getAttribute('open'), null);
    await advanced.locator('summary').tap();
    await action(p, 'priority:high').scrollIntoViewIfNeeded();
    await p.waitForTimeout(450);
    await snap('advanced', 'priority:high');
    await advanced.locator('summary').tap();
    await key('fabAuto');
    await p.locator('[data-do=fabAuto][aria-pressed=false]').waitFor();
    await key('fabAuto');
    await p.locator('[data-do=fabAuto][aria-pressed=true]').waitFor();
    await key('close');
    await action(p, 'auto:rooms').waitFor();
    await p.locator('.auto-machines button').filter({ hasText: 'Automation Core' }).tap();
    await key('power', '.sheet');
    await sheet.getByText('Offline', { exact: true }).waitFor();
    await key('close');
    await key('auto:job:1');
    await p.locator('.auto-detail').getByText('Core needs power').waitFor();
    await snap('offline', 'auto:pause:1');
    await key('auto:rooms');
    await p.locator('.auto-machines button').filter({ hasText: 'Automation Core' }).tap();
    await key('power', '.sheet');
    await sheet.getByText('Powered', { exact: true }).waitFor();
    await key('close');
    await key('leaveMarket');
    await key('close');
    await camera(p, 'command');
    assert.equal(await sheet.locator('[data-do^="automation"]').count(), 0);
    await snap('command', 'close');
    await key('close');
    await key('automation');
    await key('auto:add');
    await key('autoType:mine');
    assert.match(await action(p, 'pick:autoMineTo').innerText(), /Wait for pickup/);
    await snap('pickup', 'auto:submit');
    await key('pick:autoMineTo');
    await snap('destinations', 'unpick');
    assert.match(await p.locator('.picker').innerText(), /Unload at Courier, then return/);
    await key('unpick');
    await choose(p, 'autoOre', 'copper');
    await choose(p, 'autoRegion', '1');
    await choose(p, 'autoMineTo', 'd2');
    await snap('mine', 'auto:submit');
    await add(2);
    await key('auto:add');
    await key('autoType:freight');
    await choose(p, 'autoGood', 'niu');
    await choose(p, 'autoFrom', 'd0');
    await key('pick:autoTo');
    const endpoints = await p.locator('.picker [role=option]').allTextContents();
    assert(!endpoints.some(t => /Colony|Depot 1|Northwind|Blue Horizon/.test(t)));
    assert(endpoints.some(t => /Depot 3/.test(t)) && endpoints.some(t => /Courier/.test(t)));
    await p.locator('.picker [role=option][data-value=d2]').tap();
    const more = action(p, 'auto:details');
    assert.equal(await more.getAttribute('aria-expanded'), 'false');
    await snap('freight-simple', 'auto:submit');
    await more.tap();
    await enterAmount(p, 'autoReserve', '4');
    await enterAmount(p, 'autoMin', '5');
    await snap('freight', 'auto:submit');
    area = await portrait();
    await snap('portrait', 'auto:submit');
    assert.match(await p.locator('.auto-form').innerText(), /NIU · Depot 1 → Depot 3/);
    assert.match(await more.innerText(), /Needs 9 more at source/);
    assert.equal(await action(p, 'auto:submit').innerText(), 'Queue & wait');
    await key('auto:details');
    await snap('portrait-route', 'auto:submit');
    assert(!await p.locator('.turn').isVisible());
    await add(3);
    const assigned = await jobs(p, ship);
    assert.deepEqual(assigned[1].plan, { kind: 'mine', ore: 'copper', region: 1, to: { station: 2 } });
    assert.deepEqual(assigned[2].plan, { kind: 'freight', good: 'niu', from: { station: 0 }, to: { station: 2 }, minStock: 4, minCargo: 5 });
    await snap('portrait-job', 'auto:pause:3');
    await key('auto:up:3');
    await p.waitForFunction(() => document.querySelector('.auto-rank')?.textContent?.includes('2 of 3'));
    await key('auto:pause:3');
    await action(p, 'auto:resume:3').waitFor();
    assert.equal(await action(p, 'auto:resume:3').innerText(), 'Resume job');
    await key('auto:resume:3');
    await action(p, 'auto:pause:3').waitFor();
    await key('auto:list');
    await snap('portrait-queue', 'auto:job:3');
    await key('auto:job:2');
    area = await landscape();
    await snap('queue', 'auto:cancel:2');
    await key('auto:cancel:2');
    await p.locator('.ask button').filter({ hasText: 'Remove job' }).tap();
    await action(p, 'auto:job:2').waitFor({ state: 'hidden' });
    assert.deepEqual((await jobs(p, ship)).map(j => j.id), [1, 3]);
    await key('leaveMarket');
    await sheet.waitFor({ state: 'hidden' });
    await key('center');
    await snap('working');
    area = await portrait();
    await shot(p, prefix + 'turn');
    await p.locator('.turn-automation').tap();
    await snap('upright', 'auto:rooms');
    await key('auto:rooms');
    await p.locator('.auto-machines button').filter({ hasText: 'Fabricator I ' }).first().tap();
    await snap('upright-fab', 'close');
    await key('close');
    await key('leaveMarket');
    await p.locator('.turn').waitFor();
    area = await landscape();
    await p.locator('.turn').waitFor({ state: 'hidden' });
    await key('resources');
    await snap('inventory', 'leaveMarket');
    await key('resource:niu');
    await snap('niu');
    assert.equal(await action(p, 'produce:make').count(), mode === 'warp' ? 1 : 0);
    await key('leaveMarket');
    await key('build');
    await p.locator('[data-do="category:Command"]').waitFor();
    if (await action(p, 'category:Command').getAttribute('aria-expanded') === 'false') await key('category:Command');
    await snap('editor', 'leaveGrid');
    await key('partInfo:automationCore');
    await action(p, 'use:automationCore').waitFor();
    await snap('builder', 'close');
    await sheet.locator('.materials').first().evaluate(el => el.scrollIntoView({ block: 'start' }));
    // Show the full list of original materials above the action bar at 320 px.
    await sheet.locator('.materials tbody tr').last().evaluate(el => el.scrollIntoView({ block: 'nearest' }));
    await snap('bill', 'close');
    const headersVisible = await sheet.locator('.materials').first().evaluate(table => {
      const bounds = table.closest('.scroll')!.getBoundingClientRect();
      const headings = Array.from(table.querySelectorAll('th'));
      return headings.length === 5 && headings.every(th => {
        const r = th.getBoundingClientRect();
        return r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1 &&
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === th;
      });
    });
    assert(headersVisible, 'The last row and its column headings are readable together');
    const lines = await sheet.locator('.materials').first().locator('tbody tr').evaluateAll(rows =>
      rows.map(r => [r.children[0].textContent, r.children[1].textContent]));
    assert.deepEqual(lines.map(r => Number(r[1])).sort((a, b) => a - b), [1, 2, 2, 4, 8]);
    assert.match(await sheet.innerText(), /2 × 2 cells/);
    await key('close');
    await key('leaveGrid');
    await key('automation');
    await key('auto:add');
    await key('autoType:mine');
    area = await portrait();
    await snap('portrait-pickup', 'auto:submit');
    await key('auto:submit');
    await action(p, 'auto:pause:4').waitFor();
    assert.deepEqual((await jobs(p, ship)).at(-1)!.plan, { kind: 'mine', ore: 'iron', region: 0, to: null });
    await snap('wait-job');
    await key('leaveMarket');
    area = await landscape();
  });
  const expected = await each((p, i) => jobs(p, ids[i]));
  const match = await host.evaluate(() => window.beltTable.state!.match);
  await tap(host, 'pause');
  await each(p => p.waitForFunction(() => !!window.beltTable.state?.pause && !window.beltTable.state.pending));
  audit(JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State);
  await each(p => p.goto('about:blank'));
  await host.goto(origin);
  await host.locator('.lib-lobby').waitFor();
  await openBelt(host);
  await watch(host);
  await tap(host, 'slots');
  await host.locator('.save .row').first().tap();
  await host.waitForFunction(m => window.beltTable.state?.match === m, match);
  await comeBack(host, guest, origin);
  await each(async (p, i) => {
    await ready(p);
    assert.deepEqual(await jobs(p, ids[i]), expected[i]);
    if (await action(p, 'close').isVisible()) await tap(p, 'close');
    if (await action(p, 'switchShip:' + ids[i]).count()) await tap(p, 'switchShip:' + ids[i]);
    await tap(p, 'automation');
    await snapRestored(p, i);
  });
  assert.deepEqual(errors, []);
  console.log(mode, 'host + guest automation and save/reconnect passed');
} catch (error) {
  console.error(errors);
  await each(async (p, i) => {
    await shot(p, mode + '-error-' + i).catch(() => {});
    console.log(i, await p.locator('body').innerText().then(s => s.slice(-500)).catch(() => 'closed'));
  });
  throw error;
} finally {
  await Promise.all(seats.map(s => s.browser.close()));
  await server.close();
}

async function snapRestored(p: Page, i: number) {
  await action(p, 'auto:job:3').waitFor();
  await shot(p, mode + '-restored-' + i);
}
