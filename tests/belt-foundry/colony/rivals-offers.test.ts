import { describe, expect, it } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { newColonyMind, type ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { CLOSES, STANDS, buying, flow, selling, stale, standing, stepOf, withoutOwn } from '../../../src/games/belt-foundry/core/rivals/colony/offers';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { GOODS, GOOD_INFO, type BookView, type Command, type OrderView, type View } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';

/** Orders that rivals leave in the book. They are off unless a test or a study asks for them. */

const TICK = 6000;
const empty: BookView = { bids: [], asks: [], depth: { bids: [], asks: [] }, last: null, volume: 0, trades: [], candles: [] };
/** A made up market for steel, usually 11 credits: somebody pays 10, somebody asks 13, and others buy or sell now and then. */
function market(over: Partial<BookView> = {}, orders: Record<number, OrderView> = {}): View {
  const steel: BookView = { ...empty, bids: [[1000, 5], [900, 10], [800, 40]], asks: [[1300, 5, 0], [1400, 40, 0]], ...over };
  return { tick: TICK, market: { ...Object.fromEntries(GOODS.map((g) => [g, empty])), steel }, me: { orders, fills: {} } } as unknown as View;
}
/** Others who take what is on offer, 10 units every 20 seconds. */
const takers = (side: 'buy' | 'sell', price: number): BookView['trades'] => Array.from({ length: 12 }, (_, i) => [TICK - 2400 + i * 200, price, 10, side, 0]);
const wait = { station: 0, seconds: STANDS, each: 0 };
const least = GOOD_INFO.steel.reference * 0.45;

describe('what it sells', () => {
  it('waits for a better price within the gap when others buy a lot, and only as much as is likely to go', () => {
    const view = market({ trades: takers('buy', 1300) });
    const split = selling(view, 'steel', 30, least, wait);
    expect(split.rest).toBeGreaterThan(0);
    expect(split.now + split.rest).toBeLessThanOrEqual(30);
    expect(split.limit).toBeGreaterThan(1000);
    expect(split.limit).toBeLessThan(1300);
    expect(split.limit % stepOf('steel')).toBe(0);
    expect(split.rest).toBeLessThanOrEqual(Math.ceil(flow(view, 'steel', 'buy', split.limit) * STANDS * 1.5));
  });
  it('goes at once when nobody buys, when there is no gap, and when there is no time left', () => {
    expect(selling(market(), 'steel', 5, least, wait)).toMatchObject({ now: 5, rest: 0 });
    expect(selling(market({ trades: takers('buy', 1050), asks: [[1050, 40, 0]] }), 'steel', 30, least, wait).rest).toBe(0);
    expect(selling(market({ trades: takers('buy', 1300) }), 'steel', 30, least, { ...wait, seconds: 0 }).rest).toBe(0);
    // It needs the money at once for rooms that would bring more than the better price.
    expect(selling(market({ trades: takers('buy', 1300) }), 'steel', 30, least, wait).rest).toBeGreaterThan(0);
    expect(selling(market({ trades: takers('buy', 1300) }), 'steel', 30, least, { ...wait, each: 1000 }).rest).toBe(0);
  });
});

describe('what it lacks', () => {
  it('is bought at once when rooms wait for it, and waits for a better price when that costs little', () => {
    const view = market({ trades: takers('sell', 1000), asks: [[1400, 40, 0]] });
    expect(buying(view, 'steel', 20, 3300, 100_000, { ...wait, each: 200 }).rest).toBe(0);
    const patient = buying(view, 'steel', 20, 3300, 100_000, wait);
    expect(patient.rest).toBeGreaterThan(0);
    expect(patient.now + patient.rest).toBeLessThanOrEqual(20);
    expect(patient.limit).toBeGreaterThan(1000);
    expect(patient.limit).toBeLessThan(1400);
  });
  it('gets a bid when nobody has any, for no more than it is of use for, and never for more than there is money for', () => {
    const none = market({ asks: [], trades: takers('sell', 1000) });
    for (const [cash, most] of [[100_000, 1540], [12_000, 1540], [100_000, 1100]] as const) {
      const { now, rest, limit } = buying(none, 'steel', 20, most, cash, { ...wait, each: 100 });
      expect(now).toBe(0);
      expect(limit).toBeLessThanOrEqual(most);
      expect(rest * limit).toBeLessThanOrEqual(cash);
    }
    expect(buying(none, 'steel', 20, 1540, 100_000, { ...wait, each: 100 }).rest).toBeGreaterThan(0);
    // Nobody can pay less than others already do and still get some.
    expect(buying(none, 'steel', 20, 900, 100_000, { ...wait, each: 100 }).rest).toBe(0);
  });
});

describe('an order that stands', () => {
  const mine = (over: Partial<OrderView> = {}): OrderView => ({ kind: 'limit', side: 'sell', good: 'steel', station: 0, qty: 10, filled: 4, limit: 1200, stop: null, maxSpend: null, cash: 0, placed: TICK - 400, state: 'open', why: null, ...over });
  const never = () => false;
  it('is nobody else\'s offer', () => {
    const view = market({ asks: [[1200, 9, 0], [1300, 5, 0]] }, { 7: mine() });
    expect(withoutOwn(view).market.steel.asks).toEqual([[1200, 3, 0], [1300, 5, 0]]);
    expect(withoutOwn(market({ asks: [[1200, 6, 0], [1300, 5, 0]] }, { 7: mine() })).market.steel.asks).toEqual([[1300, 5, 0]]);
    expect(view.market.steel.asks[0][1]).toBe(9);
  });
  it('stays for a while, and goes when its time is up, when somebody asks for less, or when the goods are needed', () => {
    expect(stale(market({}, { 7: mine() }), 900, never)).toEqual([]);
    expect(stale(market({}, { 7: mine({ placed: TICK - STANDS * 10 }) }), 900, never)).toEqual([7]);
    const beaten = { asks: [[1150, 5, 0]] } as Partial<BookView>;
    expect(stale(market(beaten, { 7: mine() }), 900, never)).toEqual([7]);
    // It does not take back what it has only just offered.
    expect(stale(market(beaten, { 7: mine({ placed: TICK - 100 }) }), 900, never)).toEqual([]);
    expect(stale(market({}, { 7: mine({ placed: TICK - 100 }) }), 900, () => true)).toEqual([7]);
    expect(stale(market({}, { 7: mine({ placed: TICK - 100 }) }), CLOSES - 1, never)).toEqual([7]);
  });
});

const act = (state: State, seat: number, command: Command) => {
  const answer = perform(state, seat, command);
  if (!answer.ok) throw Error(answer.code);
};
describe('two companies', () => {
  it('trade with each other through the book, and both do better than with the traders', () => {
    const state = pass(colonyMatch({ seats: 2 }), 300);
    // It bought too much, and what lies there is for sale again a little later, when the traders have named new prices.
    act(state, 0, { type: 'placeOrder', kind: 'market', side: 'buy', good: 'iron', station: 0, qty: 30, limit: null, stop: null, maxSpend: null });
    pass(state, 300);
    const qty = viewFor(state, 0).me.depot.stations[0].stock.iron!;
    expect(qty).toBeGreaterThanOrEqual(12);
    const { bids, asks } = viewFor(state, 0).market.iron;
    const limit = asks[0][0] - stepOf('iron');
    expect(limit).toBeGreaterThan(bids[0][0]);
    act(state, 0, { type: 'placeOrder', kind: 'limit', side: 'sell', good: 'iron', station: 0, qty, limit, stop: null, maxSpend: null });
    // Its goods are held for as long as the order stands, and it does not take the order for somebody else's.
    const [[id]] = standing(viewFor(state, 0));
    expect(viewFor(state, 0).me.depot.stations[0].held.iron).toBe(qty);
    expect(withoutOwn(viewFor(state, 0)).market.iron.asks[0][0]).toBeGreaterThan(limit);
    const before = [0, 1].map((seat) => state.accounts[seat].cash);
    act(state, 1, { type: 'placeOrder', kind: 'market', side: 'buy', good: 'iron', station: 0, qty: 12, limit: null, stop: null, maxSpend: null });
    expect(state.accounts[0].cash - before[0]).toBe(12 * limit);
    expect(before[1] - state.accounts[1].cash).toBe(12 * limit);
    act(state, 0, { type: 'cancelOrder', order: id });
    expect(viewFor(state, 0).me.depot.stations[0].held.iron ?? 0).toBe(0);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });
});

describe('a match of rivals that leave orders in the book', () => {
  it.each(['ahead', 'search'] as const)('keeps every unit and every cent, and goes on the same after it was saved, with the planner %s', (brain) => {
    const state = colonyMatch({ seed: 1, minutes: 30, seats: 4, humans: 0 });
    for (const corp of state.corps.slice(0, 4)) corp.mind = newColonyMind(brain, true);
    let stood = 0,
      other: State | null = null;
    while (state.tick < 2700) {
      step(state);
      if (other) step(other);
      if (state.tick === 2200) other = reopened(state);
      if (state.tick % 50) continue;
      expect(problems(state)).toEqual([]);
      for (let seat = 0; seat < 4; seat++)
        for (const [, order] of standing(viewFor(state, seat))) {
          stood++;
          // Nothing but goods that it has, or money that it has.
          if (order.side === 'sell') expect(viewFor(state, seat).me.depot.stations[order.station].held[order.good]).toBeGreaterThanOrEqual(order.qty - order.filled);
          else expect(viewFor(state, seat).me.cashHeld).toBeGreaterThanOrEqual((order.qty - order.filled) * order.limit!);
        }
    }
    expect(stood).toBeGreaterThan(0);
    // Whoever has decided on rooms knows what every second costs that they come later.
    expect(state.corps.slice(0, 4).some(({ mind }) => (mind as ColonyMind).colony.adds! > 0)).toBe(true);
    expect(hashOf(state)).toBe(hashOf(other!));
  }, 60_000);
  it.each([undefined, 'search'] as const)('has none of them unless it is asked for, with the planner %s', (brain) => {
    const state = colonyMatch({ seed: 1, minutes: 30, seats: 4, humans: 0 });
    if (brain) for (const corp of state.corps.slice(0, 4)) corp.mind = newColonyMind(brain);
    while (state.tick < 2000) {
      step(state);
      if (state.tick % 20 === 0) for (let seat = 0; seat < 4; seat++) expect(standing(viewFor(state, seat))).toEqual([]);
    }
  }, 60_000);
});
