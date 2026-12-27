import { describe, expect, it } from 'vitest';
import type { Good, Side, Stock } from '../../../src/games/belt-foundry/shared';
import { bag } from '../../../src/games/belt-foundry/core/bag';
import { dealRoom, handOver, pickUp } from '../../../src/games/belt-foundry/core/colony/economy/deals';
import { stockOf } from '../../../src/games/belt-foundry/core/colony/economy/accounts';
import { MINUTE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { dealingsOf, quotesOf, settleArrivals } from '../../../src/games/belt-foundry/core/colony/town';
import type { State, Transfer } from '../../../src/games/belt-foundry/core/state';
import { alone, cashIn, endow, g, hereOf, match, people, wrong } from './economy-hands';

/** A deal as an order makes it, with bots that hold up to 5 units. The test does what `crew.ts` does with `left` and `moved`. */
const order = (state: State, side: Side, good: Good, qty: number, limit: number | null = null): Transfer => {
  const ship = 1;
  return { id: 1, station: state.colony!.station, from: side === 'sell' ? ship : 'depot', to: side === 'sell' ? 'depot' : ship, left: bag({ [good]: qty }), moved: 0, deal: { side, limit, cash: 0 } };
};
/** Units in hands and holds, which the audit cannot see here. So they are taken off what the match began with, and put back. */
const hold = (state: State, good: Good, n: number) => (state.ledger.start[g[good]] += n);
/** Twelve minutes in, played once and then copied. */
let twelve: string | null = null;
const opened = (): State => {
  if (!twelve) {
    const state = match();
    alone(state, 12 * MINUTE);
    twelve = JSON.stringify(state);
  }
  return JSON.parse(twelve) as State;
};
/** Twenty people of the first company moved in, so there is somebody to eat, and that company has money. */
const settled = (goods: Stock = {}) => {
  const state = opened();
  settleArrivals(state, state.colony!, people(20));
  endow(state, goods);
  alone(state, MINUTE);
  return state;
};
/** One bot after the other, until the colony takes no more. */
function carry(state: State, seat: number, transfer: Transfer, good: Good, load = 5) {
  const i = g[good];
  const { side } = transfer.deal!;
  for (let trips = 0; trips < 500 && transfer.left[i] > 0; trips++) {
    const n = Math.min(load, transfer.left[i]);
    const done = side === 'sell' ? handOver(state, state.colony!, seat, transfer, i, n) : pickUp(state, state.colony!, seat, transfer, i, n);
    hold(state, good, side === 'sell' ? done : -done);
    transfer.left[i] -= done;
    transfer.moved += done;
    if (!done) return;
  }
}

describe('bots that sell to the colony', () => {
  it('get the price of the moment for each load, and money and goods move once', () => {
    const state = opened();
    const { town, station } = state.colony!;
    const before = { cash: cashIn(state), mine: state.accounts[1].cash, steel: stockOf(hereOf(state), g.steel), brought: state.ledger.stations[station].brought[g.steel], stock: structuredClone(state.accounts[1].stock) };
    const [[first]] = quotesOf(state, state.colony!).bids.steel!;
    const transfer = order(state, 'sell', 'steel', 5);
    expect(handOver(state, state.colony!, 1, transfer, g.steel, 5)).toBe(5);
    hold(state, 'steel', 5);
    const paid = transfer.deal!.cash;
    expect(paid).toBeGreaterThan(0);
    expect(paid).toBeLessThanOrEqual(5 * first);
    expect(state.accounts[1].cash - before.mine).toBe(paid);
    expect(cashIn(state)).toBe(before.cash);
    expect(stockOf(hereOf(state), g.steel) - before.steel).toBe(5);
    expect(state.ledger.stations[station].brought[g.steel] - before.brought).toBe(5);
    // The company's own stock and the list of the transfer are for the caller.
    expect(state.accounts[1].stock).toEqual(before.stock);
    expect(transfer).toMatchObject({ moved: 0, left: bag({ steel: 5 }) });
    expect(town.dealings[1].earned).toBe(paid);
    expect(wrong(state)).toEqual([]);
  });
  it('sell exactly as much as there was room for, and the deal then waits until the colony wants more', () => {
    const state = settled();
    const transfer = order(state, 'sell', 'food', 2000);
    const room = dealRoom(state, state.colony!, 0, transfer, g.food);
    expect(room).toBeGreaterThan(20);
    carry(state, 0, transfer, 'food');
    expect(transfer.moved).toBe(room);
    expect(dealRoom(state, state.colony!, 0, transfer, g.food)).toBe(0);
    expect(handOver(state, state.colony!, 0, transfer, g.food, 5)).toBe(0);
    expect(transfer.left[g.food]).toBe(2000 - room);
    // It costs nothing to ask, however often.
    const same = JSON.stringify(state);
    for (let i = 0; i < 20; i++) dealRoom(state, state.colony!, 0, transfer, g.food);
    expect(JSON.stringify(state)).toBe(same);
    // Settlers eat, and a later plan wants food again.
    alone(state, 8 * MINUTE);
    expect(dealRoom(state, state.colony!, 0, transfer, g.food)).toBeGreaterThan(0);
    expect(wrong(state)).toEqual([]);
  });
  it('never sell a unit for less than the limit, also when others were faster', () => {
    const state = settled();
    const [[first]] = quotesOf(state, state.colony!).bids.food!;
    const mine = order(state, 'sell', 'food', 2000, first),
      other = order(state, 'sell', 'food', 2000);
    const room = dealRoom(state, state.colony!, 0, mine, g.food);
    expect(room).toBeGreaterThan(0);
    expect(room).toBeLessThan(dealRoom(state, state.colony!, 1, other, g.food));
    // The other company's bots get there while this one's are on their way.
    carry(state, 1, other, 'food');
    expect(handOver(state, state.colony!, 0, mine, g.food, 5)).toBe(0);
    expect(mine.deal!.cash).toBe(0);
    expect(wrong(state)).toEqual([]);
  });
  it('earn the same for a load however many bots share it', () => {
    const sums = [1, 5, 20].map((load) => {
      const state = opened();
      const transfer = order(state, 'sell', 'steel', 60);
      carry(state, 0, transfer, 'steel', load);
      expect(dealingsOf(state, state.colony!, 0).sold[g.steel]).toBe(transfer.moved);
      return [transfer.moved, transfer.deal!.cash];
    });
    expect(sums[1]).toEqual(sums[0]);
    expect(sums[2]).toEqual(sums[0]);
  });
});

describe('bots that buy from the colony', () => {
  it('pay for what they carry away, no more than is there and no more than their company can pay', () => {
    const state = settled({ lattice: 6 });
    const transfer = order(state, 'buy', 'lattice', 40);
    const room = dealRoom(state, state.colony!, 0, transfer, g.lattice);
    const [[price]] = quotesOf(state, state.colony!).asks.lattice!;
    // All six cost more than it has.
    expect(state.accounts[0].cash).toBeLessThan(6 * price);
    expect(stockOf(hereOf(state), g.lattice)).toBe(6);
    expect(room).toBe(Math.floor(state.accounts[0].cash / price));
    expect(room).toBeGreaterThan(1);
    expect(dealRoom(state, state.colony!, 0, order(state, 'buy', 'lattice', 40, price - 1), g.lattice)).toBe(0);
    const cash = state.accounts[0].cash,
      all = cashIn(state);
    carry(state, 0, transfer, 'lattice', 4);
    expect(transfer.moved).toBe(room);
    expect(cash - state.accounts[0].cash).toBe(transfer.deal!.cash);
    expect(state.accounts[0].cash).toBeGreaterThanOrEqual(state.accounts[0].cashHeld);
    expect(cashIn(state)).toBe(all);
    expect(wrong(state)).toEqual([]);
    // Money that is set aside for an order at the exchange cannot be spent twice.
    const poor = opened();
    poor.accounts[0].cashHeld = poor.accounts[0].cash;
    expect(dealRoom(poor, poor.colony!, 0, order(poor, 'buy', 'cultures', 5), g.cultures)).toBe(0);
    expect(pickUp(poor, poor.colony!, 0, order(poor, 'buy', 'cultures', 5), g.cultures, 5)).toBe(0);
  });
  it('trade nothing the wrong way round or without a deal', () => {
    const state = opened();
    const same = JSON.stringify(state);
    const sale = order(state, 'sell', 'steel', 5),
      purchase = order(state, 'buy', 'cultures', 5),
      plain: Transfer = { ...sale, deal: undefined };
    expect(pickUp(state, state.colony!, 0, sale, g.steel, 5)).toBe(0);
    expect(handOver(state, state.colony!, 0, purchase, g.cultures, 5)).toBe(0);
    expect(handOver(state, state.colony!, 0, plain, g.steel, 5)).toBe(0);
    expect(dealRoom(state, state.colony!, 0, plain, g.steel)).toBe(0);
    // It buys no cultures and sells no steel.
    expect(dealRoom(state, state.colony!, 0, order(state, 'sell', 'cultures', 5), g.cultures)).toBe(0);
    expect(dealRoom(state, state.colony!, 0, order(state, 'buy', 'steel', 5), g.steel)).toBe(0);
    expect(JSON.stringify(state)).toBe(same);
  });
});
