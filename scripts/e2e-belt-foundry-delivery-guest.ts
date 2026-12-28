/** One host and one guest, through the lobby and saved match picker. Start beside a depot with limited storage. */
import assert from 'node:assert/strict';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { STEEL } from '../src/games/belt-foundry/core/bag';
import { freeSpace, ordersOf } from '../src/games/belt-foundry/core/market';
import { newMatch } from '../src/games/belt-foundry/core/match';
import type { State } from '../src/games/belt-foundry/core/state';
import { park } from '../tests/belt-foundry/colony/people-ships';
import { endow } from '../tests/belt-foundry/settled';
import { enterAmount, action, choose, tap } from './belt-foundry-input';
import { comeBack, phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { beginWith, engines } from './belt-foundry-trip';

const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
try {
  for (const mode of ['warp', 'colony'] as const) {
    const errors: string[] = [];
    const table = await phones(2, errors, engines());
    const [host, guest] = table.map((seat) => seat.page);
    const state = newMatch({ match: 'guest-delivery', seed: 7, mode, players: table.map(({ name }) => ({ name, human: true })) });
    const ship = state.hulls.find((h) => h.owner === 1)!;
    park(state, ship, 0);
    endow(state, 1, 'iron', 1935, 1);
    const real = async () => {
      const all = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
      assert.deepEqual(problems(all), []);
      assert.deepEqual(tallyProblems(all), []);
      return all;
    };
    try {
      await beginWith(host, guest, origin, state);
      await guest.waitForFunction(() => window.beltTable.view.tick > 5 && !window.beltTable.state!.pause);
      await tap(guest, 'resources');
      const iron = guest.locator('.value-row[data-do="resource:iron"]');
      assert.match(await iron.getAttribute('aria-label') ?? '', /1935 owned, 1935 free/);
      assert.equal(await guest.evaluate(() => window.beltTable.view.me.liquidation?.total.iron), 1935);
      assert.equal(await host.evaluate(() => window.beltTable.view.me.liquidation?.total.iron ?? 0), 0);
      await shot(guest, mode + '-guest-valuation');
      for (const k of ['floor:market', 'side:sell']) await tap(guest, k);
      await choose(guest, 'kind', 'limit');
      await enterAmount(guest, 'qty', '60');
      await enterAmount(guest, 'price', '99');
      await tap(guest, 'sellCargo');
      await guest.locator('.trade-result [role=status]').filter({ hasText: /Transfer #1 accepted.*Sale after delivery/ }).waitFor();
      assert(await action(guest, 'market:book').evaluate(e => e.classList.contains('active')));
      await shot(guest, mode + '-guest-pending-sale');
      await guest.waitForFunction(() => !!window.beltTable.view.me.transfers[1]?.carried.steel);
      const away = await real();
      assert.equal(away.accounts[1].nextOrder, 1);
      assert.equal(away.corps[1].transfers.length, 1);
      assert.equal(freeSpace(away, 1), 5);
      assert.equal(await host.evaluate(() => Object.keys(window.beltTable.view.me.transfers).length), 0);
      await comeBack(host, guest, origin);
      await guest.waitForFunction(() => window.beltTable.view.me.orders[1]?.state === 'open', undefined, { timeout: 90000 });
      const open = await real();
      assert.equal(open.accounts[1].held[0][STEEL], 60);
      assert.equal(open.accounts[1].stock[0][STEEL], 60);
      assert.equal(open.corps[1].transfers.length, 0);
      assert.deepEqual([...ordersOf(open, 1)].map((o) => [o.qty, o.limit]), [[60, 9900]]);
      for (const k of ['resources', 'floor:market', 'market:orders', 'replaceOrder:1', 'yes']) await tap(guest, k);
      await guest.waitForFunction(() => window.beltTable.view.me.orders[1]?.state === 'cancelled');
      await guest.locator('[name=price]').waitFor();
      assert.equal(await guest.locator('[name=qty]').inputValue(), '60');
      assert.equal(await guest.locator('[name=price]').inputValue(), '99');
      const done = await real();
      assert.equal(done.accounts[1].held[0][STEEL], 0);
      assert.equal(done.accounts[1].stock[0][STEEL], 60);
      assert.equal(done.accounts[1].cash, state.accounts[1].cash);
      assert.equal(done.accounts[1].nextOrder, 2);
      console.log(mode, 'guest rejoined during delivery, one limit order, cancelled and released 60 steel');
      assert.equal(freeSpace(done, 1), 5);
      for (const k of ['leaveMarket', 'resources']) await tap(guest, k);
      assert.match(await guest.locator('.value-row[data-do="resource:steel"]').getAttribute('aria-label') ?? '', /80 owned, 80 free/);
      assert.match(await guest.locator('.value-detail').innerText(), /5 of 20 in range fit/);
      for (const k of ['leaveMarket', 'transfer']) await tap(guest, k);
      const quantity = guest.locator(mode === 'warp' ? '[name=amount]' : '[name=transferQty]');
      assert.equal(await quantity.inputValue(), '5');
      await quantity.tap();
      for (const key of ['digit:clear', 'digit:max', 'acceptDigits']) await tap(guest, key);
      assert.equal(await quantity.inputValue(), '5');
      await tap(guest, 'bulk:0');
      const row = (g: string) => guest.locator('[name="load-' + ship.id + '-' + g + '"]');
      await tap(guest, 'load:' + ship.id + ':wire');
      assert.equal(await row('wire').inputValue(), '5');
      await tap(guest, 'dec:load-' + ship.id + '-wire');
      await tap(guest, 'load:' + ship.id + ':polymer');
      assert.equal(await row('wire').inputValue(), '4');
      assert.equal(await row('polymer').inputValue(), '1');
      assert.equal(await action(guest, 'load:' + ship.id + ':steel').count(), 0);
      assert.equal((await real()).corps[1].transfers.length, 0);
      await shot(guest, mode + '-guest-capacity');
      await tap(guest, 'sendLoads');
      await guest.waitForFunction(() => {
        const { stock } = window.beltTable.view.me.depot.stations[0];
        return stock.wire === 4 && stock.polymer === 1;
      }, undefined, { timeout: 45000 });
      const full = await real();
      assert.equal(freeSpace(full, 1), 0);
      assert.equal(freeSpace(full, 0), 2000);
      assert.deepEqual(errors, []);
      console.log(mode, 'guest chose 4 + 1 for the final five spaces, host account unaffected');
      for (const k of ['leaveMarket', mode === 'warp' ? 'close' : 'leaveMarket', 'resources', 'trade:sell:steel', 'submit'])
        await tap(guest, k);
      await guest.waitForFunction(() => window.beltTable.view.me.orders[2]?.filled === 1);
      await guest.locator('.trade-result [role=status]').filter({ hasText: 'Sell Steel · Filled 1/1' }).waitFor();
      assert.equal(await guest.locator('.inventory:visible').count(), 1);
      assert.doesNotMatch(await guest.locator('.toast').innerText(), /Sold 1 Steel/);
      const fills = () => guest.evaluate(() => Object.entries(window.beltTable.view.feed).filter(([, n]) => n.order));
      const rows = await fills();
      assert.equal(rows.length, 1);
      const [[id, line]] = rows;
      assert.equal(line.order!.id, 2);
      assert.equal(line.order!.cash, (await real()).accounts[1].cash - done.accounts[1].cash);
      assert.deepEqual(await host.evaluate(() => Object.values(window.beltTable.view.feed).filter((n) => n.order)), []);
      await tap(guest, 'leaveMarket');
      assert(await action(guest, 'alerts').evaluate((el) => el.classList.contains('warn')));
      await tap(guest, 'alerts');
      assert.match(await action(guest, 'notice:' + id).innerText(), /Filled #2.*Sold 1 Steel.*Received/);
      await shot(guest, mode + '-guest-alert');
      await tap(guest, 'notice:' + id);
      assert(await action(guest, 'market:orders').evaluate((el) => el.classList.contains('active')));
      await comeBack(host, guest, origin);
      await guest.waitForFunction(() => window.beltTable.view.me.orders[2]?.filled === 1);
      assert.deepEqual(await fills(), rows);
      assert.doesNotMatch(await guest.locator('.toast').innerText(), /Sold/);
      assert.equal(await action(guest, 'alerts').evaluate((el) => el.classList.contains('warn')), false);
      await tap(guest, 'alerts');
      assert.equal(await guest.locator('.sheet [data-do="notice:' + id + '"]').count(), 1);
      console.log(mode, 'private fill alert opens My orders, stays read after reconnect, no duplicate toast');
      assert.deepEqual(errors, []);
    } catch (error) {
      await shot(guest, mode + '-guest-failure');
      console.log(errors);
      throw error;
    } finally {
      await Promise.all(table.map((s) => s.browser.close()));
    }
  }
} finally {
  await server.close();
}
