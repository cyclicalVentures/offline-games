import { describe, expect, it } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { newColonyMind, type ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { CLOSES, STANDS, asking, bidding, flow, release, standing, stepOf, withoutOwn } from '../../../src/games/belt-foundry/core/rivals/colony/offers';
import type { ColonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { Authority, RULES } from '../../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../../src/games/belt-foundry/net/store';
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
const least = Math.ceil(GOOD_INFO.steel.reference * 0.45);

describe('an order for what is left over', () => {
  it('asks for more than it would get anyway when others buy a lot, and only for as much as is likely to go', () => {
    const view = market({ trades: takers('buy', 1400), bids: [[900, 5]], asks: [[1500, 40, 0]] });
    const offer = asking(view, 'steel', 30, least, STANDS)!;
    expect(offer.limit).toBeGreaterThan(900);
    expect(offer.limit).toBeLessThan(1500);
    expect(offer.limit % stepOf('steel')).toBe(0);
    expect(offer.qty).toBeLessThanOrEqual(Math.ceil(flow(view, 'steel', 'buy', offer.limit) * STANDS));
    expect(offer.better).toBeGreaterThanOrEqual(600);
  });
  it('is not worth it when nobody buys, when there is no gap, for a unit or two, and without time', () => {
    expect(asking(market({ asks: [[1500, 40, 0]] }), 'steel', 30, least, STANDS)).toBeNull();
    expect(asking(market({ trades: takers('buy', 1050), asks: [[1050, 40, 0]] }), 'steel', 30, least, STANDS)).toBeNull();
    const good = { trades: takers('buy', 1400), bids: [[900, 5]], asks: [[1500, 40, 0]] } as Partial<BookView>;
    expect(asking(market(good), 'steel', 1, least, STANDS)).toBeNull();
    expect(asking(market(good), 'steel', 30, least, 0)).toBeNull();
  });
});

describe('a bid for parts that nobody offers', () => {
  const none = market({ asks: [], trades: takers('sell', 1000) });
  it('is worth it while a room waits for them, for no more than they usually cost and never for more than there is money for', () => {
    for (const cash of [100_000, 12_000]) {
      const offer = bidding(none, 'steel', 20, 3300, cash, 100, STANDS)!;
      expect(offer.limit).toBeLessThanOrEqual(Math.max(GOOD_INFO.steel.reference, 1000));
      expect(offer.qty * offer.limit).toBeLessThanOrEqual(cash);
    }
  });
  it('is not worth it without sellers, without money, and when others already bid as much as it would pay', () => {
    expect(bidding(market({ asks: [] }), 'steel', 2, 3300, 100_000, 0, STANDS)).toBeNull();
    expect(bidding(none, 'steel', 20, 3300, 0, 100, STANDS)).toBeNull();
    expect(bidding(none, 'steel', 20, 3300, -5000, 100, STANDS)).toBeNull();
    expect(bidding(market({ asks: [], bids: [[1100, 5]], trades: takers('sell', 1000) }), 'steel', 20, 3300, 100_000, 100, STANDS)).toBeNull();
  });
});

const mine = (over: Partial<OrderView> = {}): OrderView => ({ kind: 'limit', side: 'sell', good: 'steel', station: 0, qty: 10, filled: 4, limit: 1200, stop: null, maxSpend: null, cash: 0, placed: TICK - 400, state: 'open', why: null, ...over });
it('does not take its own order for an offer of somebody else', () => {
  const view = market({ asks: [[1200, 9, 0], [1300, 5, 0]] }, { 7: mine() });
  expect(withoutOwn(view).market.steel.asks).toEqual([[1200, 3, 0], [1300, 5, 0]]);
  expect(withoutOwn(market({ asks: [[1200, 6, 0], [1300, 5, 0]] }, { 7: mine() })).market.steel.asks).toEqual([[1300, 5, 0]]);
  expect(view.market.steel.asks[0][1]).toBe(9);
});

/** A rival with an order in the book, as it looks when it decides whether to keep it. */
describe('an order that stands', () => {
  interface Look { order?: Partial<OrderView>; book?: Partial<BookView>; job?: string | null; lacks?: Partial<Record<string, number>>; bill?: Partial<Record<string, number>>; depot?: number; left?: number; modules?: object }
  const look = ({ order = {}, book = {}, job = null, lacks = {}, bill = { steel: 20 }, depot = 0, left = 900, modules = { 1: { type: 'airlock', health: 100, leaving: false } } }: Look) => {
    const view = market({ bids: [], asks: [], ...book }, { 7: mine(order) });
    Object.assign(view, { bots: {}, freighters: {}, news: {} });
    Object.assign(view.me, { cash: 100_000, cashHeld: 0, transfers: {}, depot: { capacity: 400, incoming: 0, stations: [{ stock: { iron: depot }, held: {} }] } });
    const ship = { modules, ghosts: {}, activity: 'idle', cargo: { stock: {}, held: {}, slots: 16, used: 0, size: 20 } };
    const s = { view, ship, lacks, stock: {}, keeps: {}, steps: [{ step: { name: 'more bunks' }, bill }], mind: { colony: { rests: true, site: 0, saved: {}, job: job && { act: { do: job, station: 0, goods: {} }, since: 0, stage: 'way' } } } } as unknown as ColonySurvey;
    return release(s, left);
  };
  const back = [{ type: 'cancelOrder', order: 7 }];
  const buy: Partial<OrderView> = { side: 'buy', limit: 1100 };
  it('stays while nothing better turns up', () => {
    expect(look({})).toEqual([]);
    expect(look({ order: buy })).toEqual([]);
  });
  it('goes when it can trade at once, however young it is', () => {
    expect(look({ order: { placed: TICK - 20 }, book: { bids: [[900, 40]] } })).toEqual(back);
    expect(look({ order: { ...buy, placed: TICK - 20 }, book: { asks: [[1500, 40, 0]] } })).toEqual(back);
  });
  it('gives the goods and the money back when plans change', () => {
    expect(look({ lacks: { steel: 5 } })).toEqual(back);
    expect(look({ depot: 300 })).toEqual(back);
    // Food, water and fares come first while it carries people, and without an airlock it could not fetch anything.
    for (const job of ['board', 'load', 'land']) expect(look({ order: buy, job })).toEqual(back);
    expect(look({ order: buy, bill: { wire: 4 } })).toEqual(back);
    expect(look({ order: buy, modules: {} })).toEqual(back);
  });
  it('goes when its time is up and before the end', () => {
    expect(look({ order: { placed: TICK - STANDS * 10 } })).toEqual(back);
    expect(look({ left: CLOSES - 1 })).toEqual(back);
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

describe('a match of rivals that may leave orders in the book', () => {
  const both = (seed: number) =>
    [false, true].map((rests) => {
      const state = colonyMatch({ seed, minutes: 30, seats: 4, humans: 0 });
      for (const corp of state.corps.slice(0, 4)) corp.mind = newColonyMind('ahead', rests);
      return state;
    });
  const without = (state: State) => {
    const copy = structuredClone(state);
    for (const { mind } of copy.corps) for (const key of ['rests', 'adds'] as const) delete (mind as ColonyMind | null)?.colony?.[key];
    return hashOf(copy);
  };
  it('is the same to the last unit as without them for as long as nobody has placed one', () => {
    const [plain, may] = both(70);
    let placed = false;
    while (may.tick < 1500 && !placed) {
      for (const state of [plain, may]) step(state);
      placed = may.corps.slice(0, 4).some((_, seat) => standing(viewFor(may, seat)).length > 0);
      if (!placed && may.tick % 50 === 0) expect(without(may)).toBe(without(plain));
    }
    expect(placed).toBe(true);
    expect(may.tick).toBeGreaterThan(600);
  }, 60_000);
  it('keeps every unit and every cent, and goes on the same after it was saved', () => {
    const [, state] = both(71);
    let stood = 0,
      other: State | null = null;
    while (state.tick < 3600) {
      step(state);
      if (other) step(other);
      if (state.tick === 700) other = reopened(state);
      if (state.tick % 20) continue;
      expect(problems(state)).toEqual([]);
      for (let seat = 0; seat < 4; seat++)
        for (const [, order] of standing(viewFor(state, seat))) {
          stood++;
          if (order.side === 'sell') expect(viewFor(state, seat).me.depot.stations[order.station].held[order.good]).toBeGreaterThanOrEqual(order.qty - order.filled);
          else expect(viewFor(state, seat).me.cashHeld).toBeGreaterThanOrEqual((order.qty - order.filled) * order.limit!);
        }
    }
    expect(stood).toBeGreaterThan(0);
    expect(tallyProblems(state)).toEqual([]);
    expect(hashOf(state)).toBe(hashOf(other!));
  }, 60_000);
  it('is replayed from its journal to the same orders, as a phone does when it was closed in between', async () => {
    const [, state] = both(71);
    while (state.tick < 600) step(state);
    const store = new MemoryStore();
    await store.commit(state.match, {
      slot: { match: state.match, title: '', mode: 'solo', names: [], updated: 0, tick: 600, phase: 'playing', devices: [] },
      checkpoint: { state: JSON.stringify(state), tick: 600, rules: RULES, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
      journal: [{ n: 1, tick: 900, action: null }],
    });
    let stood = 0;
    while (state.tick < 900) {
      step(state);
      for (let seat = 0; seat < 4; seat++) stood += standing(viewFor(state, seat)).length;
    }
    expect(stood).toBeGreaterThan(0);
    const { state: again } = await Authority.restore(store, state.match);
    expect(again.tick).toBe(900);
    expect(hashOf(again)).toBe(hashOf(state));
  }, 60_000);
  it('has none of them unless it is asked for', () => {
    const [state] = both(71);
    while (state.tick < 2000) {
      step(state);
      if (state.tick % 20 === 0) for (let seat = 0; seat < 4; seat++) expect(standing(viewFor(state, seat))).toEqual([]);
    }
  }, 60_000);
});
