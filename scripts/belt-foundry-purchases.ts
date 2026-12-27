/** Real controller sessions, seeded opposing asks and two buyer-specific holds.
 * Run via e2e-belt-foundry-playtest.ts --orders [--warp] [--host-buys]. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Good } from '../src/games/belt-foundry/shared';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { freeSpace } from '../src/games/belt-foundry/core/market';
import { perform } from '../src/games/belt-foundry/core/orders';
import type { State } from '../src/games/belt-foundry/core/state';
import { endow, quiet } from '../tests/belt-foundry/settled';
import { action, reveal, tap } from './belt-foundry-input';
import { comeBack, NAMES } from './belt-foundry-party';

async function keypad(p: Page, snap: (p: Page, name: string) => Promise<void>) {
  const field = p.locator('input[name=qty]:visible');
  const pad = p.locator('.number-pad[open]');
  for (const n of [10, 50, 100]) {
    await field.tap();
    assert(await field.evaluate(t => (t as HTMLInputElement).readOnly && (t as HTMLInputElement).inputMode === 'none'));
    assert.equal(await p.locator('.bf input:focus').count(), 0);
    assert(await pad.evaluate(d => {
      const r = d.getBoundingClientRect();
      return d.scrollHeight <= d.clientHeight + 1 && r.top >= 0 && r.bottom <= innerHeight &&
        [...d.querySelectorAll('button')].every(b => {
          const rect = b.getBoundingClientRect();
          return rect.width >= 44 && rect.height >= 44 && b.scrollWidth <= b.clientWidth + 1 &&
            b.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        });
    }), 'All game keys fit and are reachable');
    await tap(p, 'digit:' + n);
    assert.equal(await pad.locator('output').innerText(), String(n));
    if (n === 100) {
      await snap(p, 'keypad');
      const size = p.viewportSize()!;
      await p.setViewportSize({ width: size.height, height: size.width });
      await p.locator('.turn').waitFor();
      assert(!(await pad.isVisible()));
      await p.setViewportSize(size);
      await pad.waitFor();
      assert.equal(await pad.locator('output').innerText(), '100');
    }
    await tap(p, 'acceptDigits');
    assert.equal(await field.inputValue(), String(n));
  }
  await field.focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Backspace');
  assert.equal(await pad.locator('output').innerText(), '10');
  await tap(p, 'digit:clear');
  assert(await action(p, 'acceptDigits').isDisabled());
  await p.keyboard.press('5');
  await p.keyboard.press('Enter');
  assert.equal(await field.inputValue(), '5');
  await tap(p, 'inc:qty');
  assert.equal(await field.inputValue(), '6');
  await field.tap();
  await p.keyboard.press('Escape');
  assert.equal(await field.inputValue(), '6');
}

export async function purchases(host: Page, guest: Page, setup: (state: State) => Promise<void>, real: () => Promise<State>,
  snap: (p: Page, name: string) => Promise<void>, origin: string) {
  const mode = process.argv.includes('--warp') ? 'warp' : 'colony';
  const seat = process.argv.includes('--host-buys') ? 0 : 1;
  const p = seat ? guest : host;
  const state = newMatch({ mode, match: 'parts', seed: 7, players: NAMES.slice(0, 2).map(name => ({ name, human: true })) });
  quiet(state);
  const order = (good: Good, qty: number, limit: number, station = 0, buy = false) => {
    const owner = buy ? seat : 1 - seat;
    if (!buy) endow(state, owner, good, qty, station);
    const result = perform(state, owner, { type: 'placeOrder', kind: 'limit', side: buy ? 'buy' : 'sell', good, station, qty, limit, stop: null, maxSpend: null });
    assert(result.ok);
  };
  endow(state, seat, 'iron', 1984);
  order('iron', 1, 59998, 0, true);
  order('wire', 1, 1, 0, true);
  order('wire', 2, 120);
  order('wire', 4, 250, 1);
  order('coolant', 6, 225);
  order('polymer', 2, 105);
  order('motor', 4, 101, 1);
  await setup(state);
  const key = (k: string) => tap(p, k);
  const sheet = p.locator('.sheet');
  const start = await real();
  await key('resources');
  assert.equal(await action(p, 'floor:colony').count(), mode === 'colony' ? 1 : 0);
  if (mode === 'colony') {
    await key('floor:colony');
    assert.match(await p.locator('.manifest-pane').innerText(), /waiting/);
    await snap(p, 'colony');
    await key('floor:inventory');
  }
  await key('trade:buy:steel');
  await keypad(p, snap);
  await key('leaveMarket');
  for (const k of ['newShip', 'materials', 'buyMissing']) await key(k);
  assert.match(await sheet.innerText(), /Insufficient cash/);
  assert(await action(p, 'confirmParts').isDisabled());
  await snap(p, 'cash');
  for (const k of ['close', 'close', 'leaveGrid', 'resources', 'floor:market', 'good:iron', 'market:orders', 'cancelOrder:1']) await key(k);
  await p.waitForFunction(() => window.beltTable.view.me.orders[1]?.state === 'cancelled');
  for (const k of ['leaveMarket', 'resources', 'trade:buy:wire', 'digits:qty', 'digit:max', 'acceptDigits']) await key(k);
  assert.equal(await p.locator('[name=qty]:visible').inputValue(), '6', 'Max includes both stations at current prices');
  for (const k of ['leaveMarket', 'newShip', 'materials']) await key(k);
  assert.equal(await sheet.locator('[data-do=buyMissing]').count(), 1);
  assert.equal(await sheet.locator('[data-do^="short:"]').count(), 0);
  for (const k of ['buyMissing', 'pickupParts:1']) await key(k);
  const preview = await sheet.innerText();
  assert.match(preview, /13 units · 25.5 cr max · 2 short/);
  assert.match(preview, /1 on order or in transit/);
  assert.match(preview, /1.2 cr → 2.5 cr each/);
  assert.match(preview, /by freighter/);
  assert.match(preview, /2 short · No more offers/);
  assert.equal((await real()).accounts[seat].nextOrder, start.accounts[seat].nextOrder);
  await snap(p, 'review');
  await key('confirmParts');
  await sheet.locator('h2').filter({ hasText: 'Purchase results' }).waitFor();
  assert.match(await sheet.innerText(), /Bought 13 of 13 · 25.5 cr/);
  await snap(p, 'receipts');
  if (seat) assert(await guest.evaluate(() => window.beltTable.repeat(3)) >= 9);
  await p.waitForTimeout(600);
  await key('buyMissing');
  assert.match(await sheet.innerText(), /0 units · 0 cr max · 2 short/);
  assert(await action(p, 'confirmParts').isDisabled());
  const after = await real();
  assert.equal(after.accounts[seat].cash, start.accounts[seat].cash - 2550);
  assert.equal(after.accounts[1 - seat].cash, start.accounts[1 - seat].cash + 2550);
  assert.equal(freeSpace(after, seat), 2);
  assert.equal(after.hulls.length, start.hulls.length);
  const orders = await host.evaluate(seat => window.beltTable.applied.filter(o => o.seat === seat && o.type === 'placeOrder'), seat);
  assert.equal(orders.length, 3);
  for (const { command } of orders) assert(command.type === 'placeOrder' && command.station === 1);
  await comeBack(host, guest, origin);
  await p.waitForFunction(() => !window.beltTable.state?.pause, undefined, { timeout: 30000 });
  const back = await real();
  assert.equal(back.accounts[seat].cash, after.accounts[seat].cash);
  assert.equal(back.accounts[seat].nextOrder, after.accounts[seat].nextOrder);
  if (seat) {
    for (const k of ['newShip', 'materials', 'buyMissing']) await key(k);
    assert.match(await sheet.innerText(), /0 units · 0 cr max · 2 short/);
  }
  for (const k of ['close', 'close', 'leaveGrid', 'build']) await key(k);
  await reveal(p, 'category:Combat', 'family:Cannons');
  await key('partInfo:cannon');
  assert.equal(await sheet.locator('[data-do=buyMissing]').count(), 1);
  await key('buyMissing');
  assert.equal(await sheet.locator('[data-good=motor]').count(), 1);
  assert.equal(await sheet.locator('[data-good]').count(), 1);
  await key('close');
  await action(p, 'use:cannon').waitFor();
  assert.equal((await real()).accounts[seat].nextOrder, after.accounts[seat].nextOrder);
  console.log('PASS', mode, seat ? 'guest' : 'host', '13 units for 2550 cents across 3 orders, no duplicates on reload, no unapproved build.');
  for (const k of ['use:cannon', 'place', 'apply', 'construction', 'buyMissing', 'pickupParts:1']) await key(k);
  const constrained = await sheet.innerText();
  assert.match(constrained, /2 units · 2.02 cr max · 2 short/);
  assert.match(constrained, /2 short · Depot full/);
  assert.match(constrained, /Bots finish committed work/);
  await snap(p, 'capacity');
  await key('confirmParts');
  await sheet.locator('h2').filter({ hasText: 'Purchase results' }).waitFor();
  assert.match(await sheet.innerText(), /Bought 2 of 2 · 2.02 cr/);
  const full = await real();
  assert.equal(freeSpace(full, seat), 0);
  assert.equal(full.accounts[seat].cash, after.accounts[seat].cash - 202);
  assert.equal(full.accounts[1 - seat].cash, after.accounts[1 - seat].cash + 202);
  const ship = full.hulls.find(h => h.owner === seat)!;
  assert(ship.ghosts.some(g => g.type === 'cannon') && !ship.parts.some(m => m.type === 'cannon'));
  console.log('PASS', mode, 'two of four motors fit, exact payment, committed cannon still pending.');
}
