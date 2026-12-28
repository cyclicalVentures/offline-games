/** Real lobby, market, ship editor, and offline blueprints. Only match setup, deadline
 * and the deliberately awkward saved layouts are seeded. --engines=chromium,webkit */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import type { State } from '../src/games/belt-foundry/core/state';
import { inspect, type Placed } from '../src/games/belt-foundry/shared';
import { connectCorridors } from '../src/games/belt-foundry/ui/corridors';
import { endow } from '../tests/belt-foundry/settled';
import { action, grid, observe, pieces, tap } from './belt-foundry-input';
import { comeBack, NAMES, phones } from './belt-foundry-party';
import { launch, shot, site } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';
import { beginWith, engines } from './belt-foundry-trip';
import { viewport } from './belt-foundry-viewport';

const pair = engines();
const errors: string[] = [];
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const table = await phones(2, errors, pair);
const [host, guest] = table.map(t => t.page);
const both = <T>(fn: (p: Page, i: number) => Promise<T>) => Promise.all([host, guest].map(fn));
const engine = (p: Page) => pair[+(p === guest)];
const snap = (p: Page, name: string) => shot(p, engine(p) + '-' + name);
const history = (p: Page) => p.evaluate(() => window.watchBelt.history);
const draft = (p: Page) => p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('belt-foundry.plan.')));
const plain = (data: unknown) => JSON.parse(JSON.stringify(data));

async function setup(p: Page) {
  p.setDefaultTimeout(12000);
  await observe(p);
  if (engine(p) === 'chromium') await viewport(p, await p.context().newCDPSession(p), 568, 320, 0);
  else await viewport(p, undefined, 844, 390, 47);
}

async function buttons(p: Page) {
  const bad = await p.locator('.drydock').evaluate(el => {
    const dock = el.getBoundingClientRect();
    return [...el.querySelectorAll<HTMLElement>('header button, footer button, .corridor-bill')].flatMap(b => {
      const r = b.getBoundingClientRect();
      if (!r.width) return [];
      return r.left < dock.left - 1 || r.right > dock.right + 1 || r.bottom > dock.bottom + 1 ||
        (b.tagName === 'BUTTON' && (r.width < 44 || r.height < 44)) || b.scrollWidth > b.clientWidth + 1 ||
        !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ? [[b.dataset.do, b.innerText, r.toJSON()]] : [];
    });
  });
  assert.deepEqual(bad, [], engine(p) + ' builder hit areas ' + JSON.stringify(bad));
}

async function verifyPending(p: Page) {
  const base = await pieces(p);
  const before = await history(p), saved = await draft(p);
  const { added } = connectCorridors(base, base);
  assert(added.length > 0);
  await tap(p, 'connect');
  const bill = p.locator('.corridor-bill');
  await bill.waitFor();
  assert((await bill.innerText()).includes(added.length + ' tile'));
  assert((await bill.innerText()).includes(added.length * 2 + ' steel'));
  for (const key of ['apply', 'designs', 'materials']) assert(await action(p, key).isDisabled());
  assert.deepEqual(await pieces(p), base);
  assert.deepEqual(await history(p), before);
  assert.deepEqual(await draft(p), saved);
  await buttons(p);
  return [...base, ...added];
}

async function builder(p: Page) {
  const f = await fingers(p);
  await tap(p, 'build');
  const base = await pieces(p);
  await tap(p, 'connect');
  assert.equal(await p.locator('.drawing output').innerText(), 'Already connected.');
  assert.equal(await action(p, 'applyCorridors').count(), 0);
  await buttons(p);
  for (let i = 0; i < 2; i++) await tap(p, 'outGrid');
  const original = base.find(m => m.type === 'command')!;
  const move = async (x: number, y: number) => {
    const m = (await pieces(p)).find(m => m.type === 'command')!;
    await f.drag(await grid(p, m.x, m.y), await grid(p, x, y));
    assert.deepEqual((await pieces(p)).find(m => m.type === 'command'), { ...original, x, y });
    assert.equal(await action(p, 'applyCorridors').count(), 0);
  };
  await move(-1, -5);
  const first = await verifyPending(p);
  await snap(p, 'preview');
  await tap(p, 'cancelCorridors');
  assert.deepEqual(await pieces(p), first.slice(0, base.length));
  assert.deepEqual(await history(p), [1, 0]);
  assert.deepEqual(await verifyPending(p), first);
  await move(-5, -5);
  const moved = await pieces(p);
  assert.deepEqual(await history(p), [2, 0]);
  await snap(p, 'rearranged');
  const expected = await verifyPending(p);
  assert.notDeepEqual(expected.slice(base.length), first.slice(base.length));
  await snap(p, 'replanned');
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  assert.equal(await action(p, 'applyCorridors').count(), 0);
  assert.deepEqual(plain(await pieces(p)), plain(moved), 'draft survived leaving with a preview open');
  const before = await history(p);
  await verifyPending(p);
  await tap(p, 'applyCorridors');
  assert.deepEqual(plain(await pieces(p)), plain(expected));
  assert.deepEqual(inspect(await pieces(p)).issues, []);
  assert.deepEqual(await history(p), [before[0] + 1, 0]);
  await snap(p, 'approved');
  await tap(p, 'undo');
  assert.deepEqual(plain(await pieces(p)), plain(moved));
  await tap(p, 'redo');
  assert.deepEqual(plain(await pieces(p)), plain(expected));
  await tap(p, 'leaveGrid');
  await tap(p, 'build');
  assert.deepEqual(plain(await pieces(p)), plain(expected));
  await tap(p, 'leaveGrid');
  // A new hull needs 70 of the opening 80 steel before a single extra corridor.
  await tap(p, 'newShip');
  for (let n = 0; n < 3; n++) await tap(p, 'outGrid');
  await f.drag(await grid(p, -1, -2), await grid(p, -11, -2));
  const steel = await p.evaluate(() => window.beltTable.view.me.owned.steel! - window.watchBelt.bill.steel!);
  const count = (await verifyPending(p)).length - (await pieces(p)).length;
  assert(steel === 10 && count * 2 > steel);
  assert((await p.locator('.corridor-bill').innerText()).includes((count * 2 - steel) + ' steel missing'));
  await snap(p, 'missing');
  await tap(p, 'cancelCorridors');
  await tap(p, 'leaveGrid');
  console.log(engine(p), 'live refit draft, replan, one undo, redo and reopen passed');
  return expected;
}

async function board(p: Page) {
  const rows = p.locator('.cash-board li');
  await rows.first().waitFor();
  const data = await p.evaluate(() => {
    const { view, leaks } = window.beltTable;
    const board = document.querySelector('.cash-board')!;
    return {
      seat: view.seat, scores: view.colony!.scores, corps: view.corps, leaks, held: view.me.cashHeld, cash: view.me.cash,
      rows: [...board.querySelectorAll('li')].map(el => ({
        seat: +el.dataset.key!.slice(5), rank: +el.children[0].textContent!, name: el.children[1].textContent,
        tag: el.querySelector('small')!.textContent, mine: el.classList.contains('mine'),
        value: Math.round(Number(el.querySelector('b')!.textContent!.replaceAll(',', '').replace(' cr', '')) * 100),
        fits: el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= board.closest('.scroll')!.getBoundingClientRect().bottom + 1,
      })),
    };
  });
  assert.deepEqual(data.leaks, []);
  for (const corp of Object.values(data.corps)) assert(!('cashHeld' in corp || 'stock' in corp || 'account' in corp));
  assert.equal(data.rows.length, 4);
  assert.deepEqual(Object.keys(data.scores), ['0','1','2','3']);
  assert.equal(data.scores[data.seat], data.cash);
  assert.equal(data.rows.filter(row => row.tag === 'AI').length, 2);
  for (const [i, r] of data.rows.entries()) {
    assert(r.fits, 'visible rows fit the sheet');
    assert.equal(r.mine, r.seat === data.seat);
    assert.equal(r.name, data.corps[r.seat].name);
    assert.equal(r.value, data.scores[r.seat]);
    assert.equal(r.rank, 1 + data.rows.filter(other => other.value > r.value).length);
    assert(i === 0 || r.value <= data.rows[i - 1].value);
  }
  return data;
}

async function live() {
  const state = newMatch({
    mode: 'colony', match: 'scores', seed: 7, minutes: 30,
    players: NAMES.map((name, i) => ({ name, human: i < 2 })),
  });
  state.colony!.clock.ends = 1800;
  const bid = perform(state, 0, { type: 'placeOrder', kind: 'limit', side: 'buy', station: 0, good: 'iron',
    qty: 12, limit: 1, stop: null, maxSpend: null });
  assert(bid.ok && state.accounts[0].cashHeld === 12);
  // Keep a real resting ask in case the first market makers buy out the book.
  endow(state, 0, 'wire', 2, 1);
  assert(perform(state, 0, { type: 'placeOrder', kind: 'limit', side: 'sell', station: 1, good: 'wire',
    qty: 2, limit: 4237, stop: null, maxSpend: null }).ok);
  await beginWith(host, guest, origin, state);
  await both(async p => {
    await setup(p);
    await p.waitForFunction(() => window.beltTable.view.tick > 10 && !window.beltTable.state?.pause, undefined, { timeout: 30000 });
    if (await action(p, 'close').isVisible()) await tap(p, 'close');
    await tap(p, 'race');
    const data = await board(p);
    assert.equal(data.scores[0], 60000);
    if (p === host) assert.equal(data.held, 12);
    await snap(p, 'leaderboard');
  });
  for (const k of ['close', 'resources', 'trade:buy:wire', 'inc:qty', 'submit']) await tap(guest, k);
  await guest.waitForFunction(() => window.beltTable.view.me.orders[1]?.filled === 2);
  const payment = await guest.evaluate(() => window.beltTable.view.me.orders[1].cash);
  assert(payment > 0);
  await host.waitForFunction(paid => window.beltTable.view.colony!.scores[1] === 60000 - paid, payment);
  await tap(guest, 'leaveMarket');
  await tap(guest, 'race');
  await both(async p => {
    assert.equal((await board(p)).scores[1], 60000 - payment);
    await snap(p, 'fill');
    await tap(p, 'close');
  });
  console.log('Two humans, two AI, reserved credits and live leaderboard after actual guest order, paid', payment);
  const applied = await host.evaluate(() => window.beltTable.applied);
  const [, expected] = await both(builder);
  assert.deepEqual(await host.evaluate(() => window.beltTable.applied), applied, 'editor sent no commands');
  await comeBack(host, guest, origin);
  await setup(guest);
  await guest.waitForFunction(() => !window.beltTable.state?.pause, undefined, { timeout: 30000 });
  if (await action(guest, 'close').isVisible()) await tap(guest, 'close');
  await tap(guest, 'build');
  assert.deepEqual(plain(await pieces(guest)), plain(expected), 'guest draft after reconnect');
  await tap(guest, 'leaveGrid');
  await both(async p => {
    await tap(p, 'menu');
    assert.match(await action(p, 'race', '.sheet').innerText(), /Leaderboard/);
    await tap(p, 'race', '.sheet');
    await board(p);
  });
  console.log('Guest reconnect retained approved corridors and live scores');
  for (let i = 0; i < 10 && !await host.evaluate(() => window.beltTable.view.result); i++) {
    await host.evaluate(() => window.beltTable.skip(200));
    await host.waitForTimeout(350);
  }
  await both(async p => {
    await action(p, 'page:ships').waitFor();
    const result = await p.evaluate(() => {
      const v = window.beltTable.view;
      return { scores: v.colony!.scores, winners: v.result!.winners, cash: Object.values(v.report!.companies).map(c => c.worth.cash) };
    });
    assert.deepEqual(Object.values(result.scores), result.cash);
    assert.deepEqual(result.winners, result.cash.flatMap((v, i) => v === Math.max(...result.cash) ? [i] : []));
    await snap(p, 'result');
  });
  await tap(host, 'extend');
  await both(async p => {
    await p.waitForFunction(() => window.beltTable.view.colony!.clock.extended === 1);
    await tap(p, 'race');
    await board(p);
    await snap(p, 'extension');
  });
  const real = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual([...problems(real), ...tallyProblems(real)], []);
  assert.equal(real.accounts[0].cash, 60000 + real.accounts[0].fills.reduce((c, f) => c + f.price * f.qty, 0));
  assert.equal(real.accounts[1].cash, 60000 - payment);
  console.log('Final cash, winners, host extension, audit and private data checks passed');
}

async function offline(p: Page) {
  await launch(p, origin, errors);
  await setup(p);
  const at = (x: number, y: number, type: Placed['type'] = 'corridor'): Placed => ({ x, y, type, rot: 0 });
  const cases = {
    split: [at(0, 0), at(1, 0, 'command'), at(3, 0)],
    boxed: [at(0, 0), at(4, 0, 'radar'), ...[[4, 1], [4, -1], [3, 0], [5, 0]].map(([x, y]) => at(x, y, 'plating'))],
    large: Array.from({ length: 196 }, (_, i) => at((i % 14) * 2 - 13, Math.floor(i / 14) * 2 - 13)),
  };
  await p.evaluate(async ({ path, cases }) => {
    const { writeDesign } = await import(path) as typeof import('../src/games/belt-foundry/ui/designs');
    for (const [id, pieces] of Object.entries(cases)) writeDesign({ id, name: id, pieces });
  }, { path: '/src/games/belt-foundry/ui/designs.ts', cases });
  await tap(p, 'workshop');
  await tap(p, 'openDesign:split');
  const expected = await verifyPending(p);
  assert.equal(expected.length, 7, 'four new tiles between the two hallway sections');
  await snap(p, 'bot-only');
  if (engine(p) === 'webkit') {
    await viewport(p, undefined, 568, 320, 0);
    await buttons(p);
    await snap(p, 'narrow');
    await viewport(p, undefined, 844, 390, 47);
  }
  await p.keyboard.press('Escape');
  assert.equal(await action(p, 'applyCorridors').count(), 0);
  assert(await action(p, 'apply').isDisabled());
  await verifyPending(p);
  await tap(p, 'leaveGrid');
  await tap(p, 'openDesign:split');
  assert.deepEqual(plain(await pieces(p)), cases.split);
  assert.equal(await action(p, 'applyCorridors').count(), 0);
  await verifyPending(p);
  await tap(p, 'applyCorridors');
  await tap(p, 'apply');
  await tap(p, 'leaveGrid');
  await tap(p, 'openDesign:split');
  assert.deepEqual(plain(await pieces(p)), plain(expected));
  await tap(p, 'connect');
  assert.equal(await p.locator('.drawing output').innerText(), 'Already connected.');
  await tap(p, 'leaveGrid');
  await tap(p, 'openDesign:boxed');
  await tap(p, 'connect');
  assert.match(await p.locator('.drawing output').innerText(), /1 section boxed in/);
  assert.equal(await action(p, 'applyCorridors').count(), 0);
  assert.deepEqual(await history(p), [0, 0]);
  await snap(p, 'boxed');
  await tap(p, 'leaveGrid');
  await tap(p, 'openDesign:large');
  const elapsed = await action(p, 'connect').evaluate(button => {
    const start = performance.now();
    (button as HTMLElement).click();
    return performance.now() - start;
  });
  assert.match(await p.locator('.corridor-bill').innerText(), /195 tiles/);
  await snap(p, 'large');
  await buttons(p);
  assert.equal((await pieces(p)).length, 196);
  await tap(p, 'applyCorridors');
  assert.equal((await pieces(p)).length, 391);
  await tap(p, 'undo');
  assert.deepEqual(plain(await pieces(p)), cases.large);
  console.log(engine(p), 'offline saved, reopened, boxed, 196 sections to 391 tiles, click through synchronous paint', elapsed.toFixed(1), 'ms');
}

try {
  if (!process.argv.includes('--offline')) await live();
  if (!process.argv.includes('--live')) await both(offline);
  assert.deepEqual(errors, []);
} catch (error) {
  await both(async p => {
    console.log(engine(p), (await p.locator('.bf').innerText()).slice(0, 420));
    await snap(p, 'failed');
  }).catch(() => {});
  console.log(errors);
  throw error;
} finally {
  await Promise.all(table.map(t => t.browser.close()));
  await server.close();
}
