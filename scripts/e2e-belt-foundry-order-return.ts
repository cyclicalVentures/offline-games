/** Submit on the real two-phone session. Check UI context separately from the saved order. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { newMatch } from '../src/games/belt-foundry/core/match';
import type { State } from '../src/games/belt-foundry/core/state';
import { perform } from '../src/games/belt-foundry/core/orders';
import { endow } from '../tests/belt-foundry/settled';
import { loadingShips } from '../tests/belt-foundry/loading-ships';
import { choices, action, choose, enterAmount, tap } from './belt-foundry-input';
import { phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { beginWith, engines } from './belt-foundry-trip';

const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await tap(page, key);
};
const status = (p: Page) => p.locator('.trade-result [role=status]');
const positions = (p: Page) => p.locator('.exchange .scroll').evaluateAll(list => list.map(e => e.scrollTop));
try {
  for (const mode of ['warp', 'colony'] as const) {
    const errors: string[] = [];
    const seats = await phones(2, errors, engines());
    const [host, guest] = seats.map((s) => s.page);
    const name = 'orders-' + mode;
    try {
      const state = newMatch({ match: 'orders', seed: 7, mode, players: seats.map(({ name }) => ({ name, human: true })) });
      const { a } = loadingShips(state);
      endow(state, 1, 'coolant', 1);
      assert(perform(state, 1, { type: 'placeOrder', kind: 'limit', side: 'sell', good: 'coolant',
        qty: 1, limit: 100, station: 0, maxSpend: null, stop: null }).ok);
      await beginWith(host, guest, origin, state);
      await guest.waitForFunction(() => window.beltTable.view.tick > 5 && !window.beltTable.state!.pause);
      await guest.setViewportSize({ width: 956, height: 440 });
      await host.setViewportSize({ width: 568, height: 320 });
      await press(guest, 'ships', 'choose:' + a.id, 'resources', 'resource:steel');
      const buy = action(guest, 'trade:buy:wire');
      await buy.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await guest.locator('.inventory .detail .scroll').evaluate(el => { el.scrollTop = 98; });
      const before = await positions(guest);
      assert(before.some(n => n > 0));
      await buy.tap();
      assert.equal(await choices(guest, 'buyTo').getAttribute('data-value'), String(a.id));
      await enterAmount(guest, 'qty', '3000');
      assert(await action(guest, 'submit').isDisabled());
      await guest.locator('.ticket-body [role=alert]').waitFor();
      await shot(guest, name + '-error');
      await enterAmount(guest, 'qty', '12');
      await action(guest, 'submit').evaluate(b => { (b as HTMLButtonElement).click(); (b as HTMLButtonElement).click(); });
      await status(guest).waitFor();
      assert.match(await status(guest).innerText(), /Partial 10\/12/);
      assert.equal(await guest.locator('.inventory .detail h3').first().innerText(), 'Steel');
      assert.deepEqual(await positions(guest), before);
      assert.equal(await guest.locator('.ticket-body').count(), 0);
      assert.equal(await guest.locator('.market-order').count(), 0);
      assert.doesNotMatch(await guest.locator('.toast').innerText(), /Bought 10/);
      await shot(guest, name + '-inventory');
      assert(await guest.evaluate(() => window.beltTable.repeat()) >= 3);
      await guest.waitForFunction(() => window.beltTable.view.me.purchases?.[2]?.status === 'Waiting for space');
      await tap(guest, 'showOrders');
      await guest.locator('.market-order .paid-load', { hasText: 'Waiting for space' }).waitFor();
      await tap(guest, 'leaveMarket');
      assert.match(await action(guest, 'ships').innerText(), /Carrier A/);
      await press(host, 'resources', 'floor:market', 'good:wire', 'market:chart', 'side:buy');
      await choose(host, 'kind', 'limit');
      await enterAmount(host, 'price', '1');
      await press(host, 'review', 'submit');
      await status(host).waitFor();
      assert.match(await status(host).innerText(), /Open 0\/1/);
      assert(await action(host, 'market:chart').evaluate(e => e.classList.contains('active')));
      assert.equal(await host.locator('.market-order').count(), 0);
      await shot(host, name + '-chart');
      await press(host, 'showOrders', 'side:buy');
      await choose(host, 'kind', 'stop');
      await enterAmount(host, 'budget', '2');
      await press(host, 'review', 'submit');
      await status(host).waitFor();
      assert.match(await status(host).innerText(), /Waiting for trigger 0\/1/);
      assert(await action(host, 'market:orders').evaluate(e => e.classList.contains('active')));
      await shot(host, name + '-waiting');
      await press(host, 'leaveMarket', 'resources', 'depot');
      const depot = await host.locator('.sheet h2').innerText();
      await press(host, 'exchange', 'good:steel', 'side:buy');
      await choose(host, 'kind', 'limit');
      await press(host, 'review', 'submit');
      await status(host).waitFor();
      assert(await action(host, 'market:book').evaluate(e => e.classList.contains('active')));
      await tap(host, 'leaveMarket');
      assert.equal(await host.locator('.sheet h2').innerText(), depot);
      await press(host, 'close', 'newShip', 'materials');
      const sheet = host.locator('.sheet');
      const parts = await sheet.locator('h2').innerText();
      const scroll = await sheet.locator('.scroll').evaluate(el => (el.scrollTop = 53, el.scrollTop));
      await press(host, 'buyMissing', 'confirmParts');
      await sheet.locator('.parts-result').waitFor();
      assert.equal(await sheet.locator('h2').innerText(), parts);
      assert.match(await sheet.locator('.parts-result').innerText(), /Partial 1\//);
      assert.equal(await sheet.locator('.scroll').evaluate(el => el.scrollTop), scroll);
      await shot(host, name + '-builder');
      await tap(host, 'close');
      assert(await action(host, 'apply').isVisible());
      const actual = JSON.parse(await host.evaluate(() => window.beltTable.real().state)) as State;
      assert.equal(actual.accounts[1].cash, state.accounts[1].cash - 1000 + 100);
      assert.equal(actual.accounts[1].nextOrder, 3);
      assert.equal(actual.accounts[1].nextFill, 3);
      assert.equal(actual.corps[1].purchases![0].ship, a.id);
      assert.deepEqual([...errors, ...problems(actual), ...tallyProblems(actual)], []);
      console.log(mode, engines(), before, 'partial fill, validation, duplicate taps and network retries, chart, waiting order and builder OK');
    } catch (err) {
      for (const [i, p] of [host, guest].entries()) {
        console.log(i, (await p.locator('body').innerText()).slice(-380));
        await shot(p, name + '-failure-' + i);
      }
      throw err;
    } finally {
      await Promise.all(seats.map(s => s.browser.close()));
    }
  }
} finally {
  await server.close();
}
