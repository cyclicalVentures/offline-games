/** One game at a time, with a real guest reload while delivery awaits space. */
import assert from 'node:assert/strict';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { indexOf } from '../src/games/belt-foundry/core/bag';
import { cargoOf } from '../src/games/belt-foundry/core/hull';
import { newMatch } from '../src/games/belt-foundry/core/match';
import type { State } from '../src/games/belt-foundry/core/state';
import { loadingShips } from '../tests/belt-foundry/loading-ships';
import { choices, action, tap } from './belt-foundry-input';
import { comeBack, phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { beginWith, engines } from './belt-foundry-trip';

const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
try {
  for (const mode of ['warp', 'colony'] as const) {
    const errors: string[] = [];
    const seats = await phones(2, errors, engines());
    const [host, guest] = seats.map((s) => s.page);
    try {
      const state = newMatch({ match: 'orders', seed: 7, mode, players: seats.map(({ name }) => ({ name, human: true })) });
      const { a, b } = loadingShips(state);
      const fab = b.parts.find((p) => p.fab)!.id;
      await beginWith(host, guest, origin, state);
      await guest.waitForFunction(() => window.beltTable.view.tick > 5 && !window.beltTable.state!.pause);
      for (const key of ['ships', 'choose:' + a.id, 'resources', 'trade:buy:wire', 'quantity:10']) await tap(guest, key);
      assert.equal(await choices(guest, 'buyTo').getAttribute('data-value'), String(a.id));
      await tap(guest, 'submit');
      await guest.waitForFunction(() => !!window.beltTable.view.me.transfers[1]?.carried.wire);
      assert.equal(await host.evaluate(() => window.beltTable.view.me.purchases), undefined);
      await guest.waitForFunction(() => window.beltTable.view.me.purchases?.[1]?.status === 'Waiting for space');
      await tap(guest, 'showOrders');
      await guest.locator('.paid-load', { hasText: 'Waiting for space' }).waitFor();
      await shot(guest, mode + '-waiting-for-space');
      for (const key of ['leaveMarket', 'ships', 'choose:' + b.id]) await tap(guest, key);
      assert.match(await action(guest, 'ships').innerText(), /Factory B/);
      assert((await guest.evaluate(([ship, module]) => window.beltTable.order({
        type: 'setRecipe', ship, module, good: 'powerAssembly', limit: 4,
      }), [b.id, fab])).ok);
      await guest.waitForFunction(([id, module]) => {
        const ship = window.beltTable.view.ships[id];
        return ship.own && ship.modules[module].input?.stock.wire === 6;
      }, [b.id, fab], { timeout: 45000 });
      await comeBack(host, guest, origin);
      await guest.waitForFunction(() => !!window.beltTable.view.me.purchases?.[1] && !window.beltTable.state!.pause);
      const me = await guest.evaluate(() => window.beltTable.view.me);
      assert.equal(me.depot.stations[0].stock.wire, 6);
      assert.equal(me.depot.stations[0].held.wire, 6);
      assert.equal(me.purchases![1].ship, a.id);
      assert.equal(me.purchases![1].delivered, 4);
      assert((await guest.evaluate((ship) => window.beltTable.order({
        type: 'unload', station: 0, loads: [{ ship, goods: { iron: 20 } }],
      }), a.id)).ok);
      await guest.waitForFunction(() => window.beltTable.view.me.purchases?.[1]?.status === 'Complete', undefined, { timeout: 60000 });
      const end = JSON.parse(await host.evaluate(() => window.beltTable.real().state)) as State;
      assert.equal(end.accounts[1].cash, state.accounts[1].cash - 1000);
      assert.equal(end.accounts[1].nextOrder, 2);
      assert.equal(end.accounts[1].nextFill, 2);
      assert.equal(cargoOf(end.hulls.find((h) => h.id === a.id)!)[indexOf.wire], 26);
      assert.equal(end.hulls.find((h) => h.id === b.id)!.parts.find((p) => p.id === fab)!.input![indexOf.wire], 6);
      assert.equal(end.accounts[1].stock[0][indexOf.wire], 0);
      assert.deepEqual([...problems(end), ...tallyProblems(end)], []);
      assert.deepEqual(errors, []);
      console.log(mode, engines(), 'guest switched to B and rejoined. B collected 2 free wire. A got 4 + 6 for 1000 cents once');
    } catch (error) {
      await shot(guest, mode + '-guest-failure');
      console.log(errors);
      throw error;
    } finally {
      await Promise.all(seats.map((s) => s.browser.close()));
    }
  }
} finally {
  await server.close();
}
