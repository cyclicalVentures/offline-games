import { describe, expect, it } from 'vitest';
import { GOODS, type Good, type OrderKind, type Side } from '../../src/games/belt-foundry/shared';
import { indexOf, total } from '../../src/games/belt-foundry/core/bag';
import {
  cancelOrder,
  freeCash,
  marketProblems,
  newAccount,
  newBooks,
  placeOrder,
} from '../../src/games/belt-foundry/core/market';
import { roll, streamSeed } from '../../src/games/belt-foundry/core/random';
import type { State } from '../../src/games/belt-foundry/core/state';

const credits = (n: number) => n * 100;
/** Just enough of a match to run an exchange. */
function exchange(...cash: number[]) {
  const state = {
    tick: 1,
    sequence: 1,
    corps: [],
    contracts: [],
    freight: { next: 1, trips: [] },
    accounts: cash.map((c) => newAccount('corp', credits(c), 180)),
    books: newBooks(),
  } as unknown as State;
  const give = (owner: number, good: Good, n: number) => (state.accounts[owner].stock[0][indexOf[good]] += n);
  const order = (
    owner: number,
    side: Side,
    qty: number,
    price: number | null,
    rest: { kind?: OrderKind; stop?: number; maxSpend?: number; good?: Good } = {},
  ) =>
    placeOrder(state, owner, {
      kind: rest.kind ?? 'limit',
      side,
      good: indexOf[rest.good ?? 'steel'],
      station: 0,
      qty,
      // Market and stop orders have no price of their own.
      limit: price === null ? null : credits(price),
      stop: rest.stop === undefined ? null : credits(rest.stop),
      maxSpend: rest.maxSpend === undefined ? null : credits(rest.maxSpend),
    });
  const placed = (...args: Parameters<typeof order>) => {
    const result = order(...args);
    if (!result.ok) throw Error(result.code);
    return result.order;
  };
  const steel = () => state.books[indexOf.steel];
  const check = () => expect(marketProblems(state)).toEqual([]);
  return { state, give, order, placed, steel, check };
}

describe('order book', () => {
  it('walks the documented ladder: 30 steel cost 310 and a 330 hold gives 20 back', () => {
    const { state, give, placed, steel, check } = exchange(1000, 0);
    give(1, 'steel', 40);
    placed(1, 'sell', 20, 10);
    placed(1, 'sell', 20, 11);
    const buy = placed(0, 'buy', 30, 11);
    expect(buy).toMatchObject({ state: 'filled', filled: 30, cash: credits(310), hold: 0 });
    expect(state.accounts[0]).toMatchObject({ cash: credits(690), cashHeld: 0, incoming: 0 });
    expect(state.accounts[1].cash).toBe(credits(310));
    expect(steel().last).toEqual({ price: credits(11), qty: 10, tick: 1 });
    expect(steel().asks.map((o) => [o.limit, o.qty - o.filled])).toEqual([[credits(11), 10]]);
    check();
  });

  it('serves the earliest order first at one price and trades at the resting price', () => {
    const { state, give, placed, check } = exchange(500, 0, 0);
    give(1, 'steel', 5);
    give(2, 'steel', 5);
    const first = placed(1, 'sell', 5, 9);
    const second = placed(2, 'sell', 5, 9);
    placed(0, 'buy', 6, 12);
    expect([first.filled, second.filled]).toEqual([5, 1]);
    expect(state.accounts[0].cash).toBe(credits(500 - 54));
    check();
  });

  it('releases exactly the unused part of a partly filled, cancelled order', () => {
    const { state, give, placed, check } = exchange(100, 0);
    give(1, 'steel', 3);
    placed(1, 'sell', 3, 8);
    const buy = placed(0, 'buy', 10, 9);
    expect(state.accounts[0]).toMatchObject({ cash: credits(76), cashHeld: credits(63), incoming: 7 });
    check();
    expect(cancelOrder(state, 0, buy.id)).toBe(true);
    expect(cancelOrder(state, 0, buy.id)).toBe(false);
    expect(state.accounts[0]).toMatchObject({ cash: credits(76), cashHeld: 0, incoming: 0 });
    check();
  });

  it('refuses what the owner cannot pay for, does not hold or cannot store', () => {
    const { state, give, order, check } = exchange(100);
    expect(order(0, 'buy', 11, 10)).toEqual({ ok: false, code: 'noCash' });
    expect(order(0, 'sell', 1, 10)).toEqual({ ok: false, code: 'noGoods' });
    give(0, 'steel', 178);
    expect(order(0, 'buy', 3, 1)).toEqual({ ok: false, code: 'depotFull' });
    // Two orders cannot promise the same units or the same money.
    expect(order(0, 'sell', 178, 10).ok).toBe(true);
    expect(order(0, 'sell', 1, 10)).toEqual({ ok: false, code: 'noGoods' });
    expect(order(0, 'buy', 2, 9).ok).toBe(true);
    expect(order(0, 'buy', 1, 90)).toEqual({ ok: false, code: 'noCash' });
    expect(order(0, 'buy', 1, 50)).toEqual({ ok: false, code: 'depotFull' });
    expect(freeCash(state.accounts[0])).toBe(credits(82));
    check();
  });

  it('never trades with its own resting order', () => {
    const { state, give, placed, steel, check } = exchange(500, 0);
    give(0, 'steel', 5);
    give(1, 'steel', 2);
    placed(1, 'sell', 2, 9);
    placed(0, 'sell', 5, 10);
    const buy = placed(0, 'buy', 6, 11);
    expect(buy).toMatchObject({ state: 'cancelled', filled: 2 });
    expect(steel().asks.map((o) => o.owner)).toEqual([0]);
    expect(steel().volume).toBe(2);
    expect(state.accounts[0].cashHeld).toBe(0);
    check();
  });

  it('walks up the book within the budget and says why the rest was cut', () => {
    // The two cases everybody agreed on: 4 for sale at 6 and 3 at 8.
    const offers = () => {
      const scene = exchange(1000, 0);
      scene.give(1, 'steel', 7);
      scene.placed(1, 'sell', 4, 6);
      scene.placed(1, 'sell', 3, 8);
      return scene;
    };
    const wide = offers();
    expect(wide.placed(0, 'buy', 8, null, { kind: 'market', maxSpend: 60 })).toMatchObject({
      state: 'cancelled',
      filled: 7,
      cash: credits(48),
      why: 'noOffers',
    });
    expect(wide.steel()).toMatchObject({ bids: [], asks: [] });
    expect(wide.state.accounts[0]).toMatchObject({ cash: credits(952), cashHeld: 0, incoming: 0 });
    wide.check();

    const tight = offers();
    expect(tight.placed(0, 'buy', 8, null, { kind: 'market', maxSpend: 32 })).toMatchObject({
      state: 'cancelled',
      filled: 5,
      cash: credits(32),
      why: 'budget',
    });
    expect(tight.steel().asks.map((o) => [o.limit, o.qty - o.filled])).toEqual([[credits(8), 2]]);
    expect(tight.state.accounts[0]).toMatchObject({ cash: credits(968), cashHeld: 0, incoming: 0 });
    tight.check();
  });

  it('takes any price without a budget, and all the free cash at most', () => {
    const { state, give, placed, check } = exchange(100, 0);
    give(1, 'steel', 10);
    placed(1, 'sell', 2, 5);
    placed(1, 'sell', 5, 40);
    expect(placed(0, 'buy', 6, null, { kind: 'market' })).toMatchObject({ filled: 4, why: 'budget' });
    expect(state.accounts[0]).toMatchObject({ cash: credits(10), cashHeld: 0 });
    // Selling needs somebody who buys.
    expect(placed(1, 'sell', 3, null, { kind: 'market' })).toMatchObject({ filled: 0, why: 'noOffers' });
    check();
  });

  it('wakes stops on real trades only, once, in the order they were placed', () => {
    const { state, give, placed, check } = exchange(1000, 1000, 1000, 1000);
    give(3, 'steel', 60);
    const first = placed(0, 'buy', 5, null, { kind: 'stop', stop: 12, maxSpend: 70 });
    const second = placed(1, 'buy', 5, 12, { kind: 'stopLimit', stop: 12 });
    expect(first.state).toBe('waiting');
    expect(state.accounts[0]).toMatchObject({ cashHeld: credits(70), incoming: 5 });
    // An offer at the trigger price is not a trade.
    placed(3, 'sell', 2, 12);
    expect([first.state, second.state]).toEqual(['waiting', 'waiting']);
    placed(3, 'sell', 4, 13);
    placed(2, 'buy', 2, 12);
    expect(first).toMatchObject({ state: 'cancelled', filled: 4, cash: credits(52), why: 'noOffers' });
    expect(second).toMatchObject({ state: 'open', filled: 0 });
    placed(3, 'sell', 5, 12);
    expect(second).toMatchObject({ state: 'filled', filled: 5 });
    expect(first.filled).toBe(4);
    check();
  });

  it('gives a woken stop limit its place in the queue from that moment', () => {
    const { give, placed, steel, check } = exchange(1000, 1000, 1000, 0);
    give(3, 'steel', 20);
    const early = placed(0, 'buy', 3, 12, { kind: 'stopLimit', stop: 12 });
    const late = placed(1, 'buy', 3, 12);
    placed(3, 'sell', 1, 12);
    expect(early.state).toBe('open');
    expect(steel().bids).toEqual([late, early]);
    placed(3, 'sell', 2, 12);
    expect([late.filled, early.filled]).toEqual([3, 0]);
    check();
  });

  it('keeps every coin and unit through 20,000 random orders and cancels', () => {
    const { state, give, check } = exchange(900, 900, 900, 900, 900);
    const streams = { r: streamSeed(11, 'market') };
    const pick = (n: number) => Math.floor(roll(streams, 'r') * n);
    for (let owner = 0; owner < 5; owner++)
      for (const good of ['iron', 'steel', 'wire'] as const) give(owner, good, 30);
    const goods = [indexOf.iron, indexOf.steel, indexOf.wire];
    const cash = state.accounts.reduce((sum, a) => sum + a.cash, 0);
    const kinds: OrderKind[] = ['limit', 'limit', 'limit', 'market', 'stop', 'stopLimit'];
    let fills = 0;
    for (let i = 0; i < 20_000; i++) {
      state.tick = i;
      const owner = pick(5);
      if (pick(3) === 0) cancelOrder(state, owner, 1 + pick(state.accounts[owner].nextOrder));
      else {
        const kind = kinds[pick(kinds.length)];
        const capped = kind === 'limit' || kind === 'stopLimit';
        const side = pick(2) ? 'buy' : 'sell';
        const result = placeOrder(state, owner, {
          kind,
          side,
          good: goods[pick(3)],
          station: 0,
          qty: 1 + pick(9),
          limit: capped ? 800 + pick(500) : null,
          stop: kind.startsWith('stop') ? 800 + pick(500) : null,
          maxSpend: !capped && side === 'buy' && pick(2) ? 1000 + pick(4000) : null,
        });
        if (result.ok) fills += result.order.filled;
      }
      if (i % 50 === 0) check();
    }
    check();
    expect(fills).toBeGreaterThan(2000);
    expect(state.accounts.reduce((sum, a) => sum + a.cash, 0)).toBe(cash);
    expect(state.accounts.reduce((sum, a) => sum + total(a.stock[0]), 0)).toBe(450);
    expect(state.books.map((b, g) => [GOODS[g], b.volume]).filter(([, v]) => v).length).toBe(3);
  });
});
