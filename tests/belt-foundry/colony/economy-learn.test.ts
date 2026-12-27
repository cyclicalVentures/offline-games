import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOODS, type Good } from '../../../src/games/belt-foundry/shared';
import { hashOf } from '../../../src/games/belt-foundry/core/audit';
import { runFreight } from '../../../src/games/belt-foundry/core/freight';
import { cancelOrder, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { DEAF, runTraders } from '../../../src/games/belt-foundry/core/traders';
import { colonyMatch } from './fixture';

vi.setConfig({ testTimeout: 120_000 });
afterEach(() => void (DEAF.on = false));
const at = (good: Good) => GOODS.indexOf(good);

describe('what traders learn from', () => {
  const motor = at('motor');
  const run = (state: State, ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      state.tick++;
      runFreight(state);
      runTraders(state);
    }
  };
  const anchors = (state: State) => state.accounts.filter((a) => a.kind === 'maker').map((a) => (a.memory as { anchor: number[] }).anchor[motor]);
  /** So that nobody else offers any while two sell to each other. */
  const clear = (state: State) => {
    const qty = state.books[motor].asks.reduce((n, o) => n + o.qty - o.filled, 0);
    if (qty) placeOrder(state, 0, { kind: 'limit', side: 'buy', good: motor, station: 0, qty, limit: 500_00, stop: null, maxSpend: null });
  };
  const market = () => {
    const state = colonyMatch({ seats: 2 });
    for (const seat of [0, 1]) {
      state.accounts[seat].cash += 100_000_00;
      state.ledger.cashIn += 100_000_00;
    }
    run(state, 100);
    clear(state);
    // Until the freighter with those from the other exchange is there.
    run(state, 600);
    return state;
  };
  const sell = (state: State, seller: number, buyer: number, price: number) => {
    clear(state);
    const asked = placeOrder(state, seller, { kind: 'limit', side: 'sell', good: motor, station: 0, qty: 4, limit: price, stop: null, maxSpend: null });
    if (buyer >= 0) placeOrder(state, buyer, { kind: 'limit', side: 'buy', good: motor, station: 0, qty: 4, limit: price, stop: null, maxSpend: null });
    if (asked.ok) cancelOrder(state, seller, asked.order.id);
    run(state, 60);
  };
  for (const on of [false, true])
    it(`${on ? 'does not count' : 'counts'} what two companies sell each other at a made-up price, and counts every other buyer`, () => {
      expect(DEAF.on).toBe(false);
      DEAF.on = on;
      const state = market();
      const first = Math.max(...anchors(state));
      expect(state.accounts[0].stock[0][motor]).toBeGreaterThanOrEqual(8);
      sell(state, 0, 1, 120_00);
      const faked = Math.max(...anchors(state));
      if (on) expect(faked).toBe(first);
      else expect(faked).toBeGreaterThan(first);
      // Outside buyers pay the same price for the same number of units: that is news for everybody.
      const outside = state.accounts.findIndex((a) => a.kind === 'institution');
      state.accounts[outside].capacity += 4;
      sell(state, 0, outside, 120_00);
      expect(Math.max(...anchors(state))).toBeGreaterThan(faked);
    });
  it('leaves trades between people as they are: only what traders believe differs', () => {
    /** Two people agree on a price between the best bid and the best offer, and a third one waits for a trade at that price. */
    const deal = (on: boolean) => {
      DEAF.on = on;
      const state = colonyMatch({ seats: 3 });
      for (const seat of [0, 1, 2]) {
        state.accounts[seat].cash += 5_000_00;
        state.ledger.cashIn += 5_000_00;
      }
      run(state, 100);
      placeOrder(state, 0, { kind: 'limit', side: 'buy', good: motor, station: 0, qty: 6, limit: 90_00, stop: null, maxSpend: null });
      run(state, 600);
      const { bids, asks } = state.books[motor];
      const price = Math.round((bids[0].limit! + asks[0].limit!) / 2);
      expect(price).toBeGreaterThan(bids[0].limit!);
      expect(price).toBeLessThan(asks[0].limit!);
      const before = [0, 1].map((seat) => ({ cash: state.accounts[seat].cash, motors: state.accounts[seat].stock[0][motor] }));
      const believed = anchors(state);
      const waits = placeOrder(state, 2, { kind: 'stop', side: 'buy', good: motor, station: 0, qty: 1, limit: null, stop: price, maxSpend: 200_00 });
      expect(waits.ok && waits.order.state).toBe('waiting');
      const sells = placeOrder(state, 0, { kind: 'limit', side: 'sell', good: motor, station: 0, qty: 4, limit: price, stop: null, maxSpend: null });
      const buys = placeOrder(state, 1, { kind: 'limit', side: 'buy', good: motor, station: 0, qty: 4, limit: price, stop: null, maxSpend: null });
      expect([sells, buys].map((o) => o.ok && [o.order.state, o.order.filled])).toEqual([['filled', 4], ['filled', 4]]);
      // Money and goods changed hands, to the cent.
      expect(state.accounts[0].cash).toBe(before[0].cash + 4 * price);
      expect(state.accounts[1].cash).toBe(before[1].cash - 4 * price);
      expect(state.accounts[0].stock[0][motor]).toBe(before[0].motors - 4);
      expect(state.accounts[1].stock[0][motor]).toBe(before[1].motors + 4);
      // Everybody sees it: the last price, the list of trades and the chart. The two find it among their own.
      const tick = state.tick;
      for (const seat of [0, 1, 2]) {
        const view = viewFor(state, seat);
        const seen = view.market.motor;
        expect(seen.trades.some(([t, p, n]) => t === tick && p === price && n === 4)).toBe(true);
        expect(seen.candles.at(-1)![2]).toBeGreaterThanOrEqual(price);
        expect(Object.values(view.me.fills).some((f) => f.tick === tick && f.price === price && f.qty === 4)).toBe(seat < 2);
      }
      const now = JSON.stringify(state);
      run(state, 60);
      // It set off the order of the third one.
      const third = state.accounts[2].fills.at(-1);
      return { now, price, third, believed, after: anchors(state), people: [0, 1].map((seat) => JSON.stringify(state.accounts[seat])) };
    };
    const off = deal(false);
    const on = deal(true);
    // The whole match is the same to the bit when the trade is done, and afterwards the two have the same.
    expect(on.now).toBe(off.now);
    expect(on.people).toEqual(off.people);
    expect(on.third).toEqual(off.third);
    expect(on.third).toBeDefined();
    expect(on.after).not.toEqual(off.after);
  });
  it('stays as it was in a warp race', () => {
    const race = () => {
      const state = newMatch({ match: 'race', seed: 5, players: [{ name: 'A', human: false }, { name: 'B', human: false }] });
      for (let i = 0; i < 1500; i++) step(state);
      return hashOf(state);
    };
    const before = race();
    DEAF.on = true;
    expect(race()).toBe(before);
  });
});
