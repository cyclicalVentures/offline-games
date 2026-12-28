/** Real WebRTC pair. The fixture gives them cargo and docking positions, never prices or payments. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { dealNow } from '../src/games/belt-foundry/core/colony/economy/offers';
import { indexOf } from '../src/games/belt-foundry/core/bag';
import type { State } from '../src/games/belt-foundry/core/state';
import { payoutMatch } from '../tests/belt-foundry/colony/payout-ships';
import { action, choose, enterAmount, tap } from './belt-foundry-input';
import { phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { beginWith } from './belt-foundry-trip';
import { flaws, viewport } from './belt-foundry-viewport';

const start = payoutMatch();
const errors: string[] = [];
const server = await site('dev');
const pair = await phones(2, errors, ['chromium', 'webkit']);
const [host, guest] = pair.map(s => s.page);
const both = <T>(work: (p: Page, seat: number) => Promise<T>) => Promise.all([host, guest].map(work));
const screen = (p: Page) => p.locator('.town-line.expanded');
const read = async () => JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
const check = (s: State) => assert.deepEqual([...problems(s), ...tallyProblems(s)], []);
const funding = (p: Page) => p.evaluate(() => window.beltTable.view.colony!.town.quotes.bids.wafer?.reduce((n, [, qty]) => n + qty, 0) ?? 0);

try {
  check(start.state);
  await beginWith(host, guest, server.resolvedUrls!.local[0], start.state);
  const areas = await both(async (p, i) => {
    await p.waitForFunction(() => window.beltTable.view.tick > 5 && !window.beltTable.state!.pause);
    const cdp = i ? undefined : await p.context().newCDPSession(p);
    const area = i ? await viewport(p, undefined, 956, 440, 62, 0)
      : await viewport(p, cdp, 568, 320, 0);
    if (await action(p, 'close').isVisible()) await tap(p, 'close');
    await tap(p, 'resources');
    await tap(p, 'floor:colony');
    const select = async (id: number) => {
      if (await action(p, 'pick:transferShip').getAttribute('data-value') !== String(id)) await choose(p, 'transferShip', String(id));
    };
    await select(i ? start.guest : start.host);
    const snap = async (label: string, key = '') => {
      await p.waitForTimeout(180);
      await shot(p, 'colony-' + (i ? 'guest-956-' : 'host-568-') + label);
      assert.deepEqual(await flaws(p, area, key), []);
      assert(await action(p, 'floor:colony').evaluate(b => b.classList.contains('active')));
      assert.equal(await p.locator('.town-line.expanded').count(), key ? 1 : 0);
      const remote = await p.locator('.journey').innerText().then(text => text.includes('Remote estimate'));
      assert.equal(await p.locator('.trading-floor [data-do=approach]').count(), Number(remote));
      assert.equal(await p.locator('.journey [data-do=approach]').count(), Number(remote));
      assert.equal(await p.locator('.town-line [data-do=approach]').count(), 0);
      assert.deepEqual(await p.locator('.town-offer, .town-trade, .town-actions > button').evaluateAll(list =>
        list.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)), []);
    };
    const headers = p.locator('.town-book .stockhead');
    assert.match((await headers.nth(0).textContent())!, /Colony buys.*Free aboard.*Wants \(units\).*cr\/unit/s);
    assert.match((await headers.nth(1).textContent())!, /Colony sells.*For sale \(units\).*cr\/unit/s);
    const onboard = p.locator('[data-do="offer:wafer:bids"] .town-aboard');
    assert.equal(await onboard.innerText(), i ? '8' : '20');
    await snap('list');
    await tap(p, 'offer:wafer:bids');
    await snap('wafer', i ? 'approach' : 'sendTransfer');
    assert.match(await screen(p).innerText(), /Est. payout/);
    if (i) {
      assert.match(await p.locator('.journey').innerText(), /Remote estimate · \d+:\d\d elapsed/);
      assert.equal(await action(p, 'sendTransfer').count(), 0);
      assert.match(await screen(p).innerText(), /Company owns 12/);
    } else assert.match(await screen(p).innerText(), /Partial · \d+ unfilled/);
    const portrait = async (label: string, primary: string) => {
      const safe = await viewport(p, cdp, 360, 800, 24);
      await p.waitForTimeout(230);
      await shot(p, 'colony-android-360-' + label);
      assert.equal(await p.locator('.turn:visible').count(), 0);
      assert.deepEqual(await flaws(p, safe, primary), []);
    };
    if (!i) {
      await portrait('docked', 'sendTransfer');
      await tap(p, 'offer:wafer:bids');
      await portrait('list', 'offer:wafer:bids');
      await tap(p, 'offer:wafer:bids');
    }
    await select(i ? start.courier : start.empty);
    assert.equal(await onboard.innerText(), i ? '4' : '0');
    if (!i) {
      await portrait('remote', 'approach');
      await viewport(p, cdp, 568, 320, 0);
    }
    await snap(i ? 'docked' : 'empty', i ? 'sendTransfer' : 'approach');
    assert.match(await screen(p).innerText(), i ? /Company owns 12/ : /Company owns 20/);
    if (!i) {
      assert.match(await screen(p).innerText(), /0 cr[\s\S]*None free aboard/);
      await select(start.host);
    }
    return snap;
  });
  const before = await read();
  const { town, station } = before.colony!;
  const offered = await funding(host);
  assert.equal(offered, await funding(guest));
  const deal = dealNow({ state: before, town, station }, { seat: 0, side: 'sell', good: indexOf.wafer, n: 3, limit: null });
  assert.equal(deal.n, 3);
  await enterAmount(host, 'transferQty', '3');
  assert((await screen(host).innerText()).includes(deal.cash / 100 + ' cr for 3 units'));
  await tap(host, 'protect');
  await areas[0]('limit', 'sendTransfer');
  await tap(host, 'sendTransfer');
  await both(async (p, i) => {
    await p.waitForFunction(() => window.beltTable.view.volumes?.colonyBuys.wafer === 3);
    assert.equal(await funding(p), offered - 3);
    await areas[i]('changed', 'sendTransfer');
  });
  const after = await read();
  check(after);
  assert.equal(after.accounts[0].cash - before.accounts[0].cash, deal.cash);
  assert.equal(before.accounts[town.account].cash - after.accounts[town.account].cash, deal.cash);
  assert.equal(after.accounts[1].cash, before.accounts[1].cash);
  await tap(guest, 'offer:cultures:asks');
  await areas[1]('buy', 'sendTransfer');
  assert.match(await screen(guest).innerText(), /Est. cost/);
  assert.match(await screen(guest).innerText(), /Room for [\d,]+ · [\d,.]+ cr free/);
  await tap(guest, 'offer:cultures:asks');
  assert.equal(await screen(guest).count(), 0);
  const cdp = await host.context().newCDPSession(host);
  await tap(host, 'offer:cultures:asks');
  await areas[0]('buy', 'sendTransfer');
  await viewport(host, cdp, 360, 800, 24);
  await host.waitForTimeout(200);
  await shot(host, 'colony-android-360-buy');
  await tap(host, 'leaveMarket');
  await host.locator('.turn:visible').waitFor();
  await viewport(host, cdp, 568, 320, 0);
  await host.locator('.turn:visible').waitFor({ state: 'hidden' });
  await tap(guest, 'pick:transferWith');
  const destinations = guest.locator('.picker [role=option][data-value^="station:"]');
  const places = await guest.evaluate(() => window.beltTable.view.map.stations.length);
  assert.equal(await destinations.count(), places);
  console.log('Destinations', await destinations.allTextContents());
  await shot(guest, 'colony-guest-956-destinations');
  await destinations.last().tap();
  assert.deepEqual(errors, []);
  console.log('PASS host & guest, remote, docked, partial, empty, buy, reprice. Wafer units', offered, 'to', offered - 3, 'actual payout in cents', deal.cash);
} catch (err) {
  await both(async (p, i) => {
    console.log(i, (await p.locator('body').innerText()).slice(-720));
    await shot(p, 'colony-failure-' + i);
  });
  throw err;
} finally {
  await Promise.all(pair.map(s => s.browser.close()));
  await server.close();
}
