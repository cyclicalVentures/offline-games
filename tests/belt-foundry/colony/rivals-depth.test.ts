import { describe, expect, it } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { LOTS, bidsBy, billCost, costs, depthOf, note, sells, usualCost, type Tape } from '../../../src/games/belt-foundry/core/rivals/colony/depth';
import { sellNow } from '../../../src/games/belt-foundry/core/rivals/colony/desk';
import type { Facts, Ladder } from '../../../src/games/belt-foundry/core/rivals/colony/facts';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { STANDS, offered, selling, withoutOwn } from '../../../src/games/belt-foundry/core/rivals/colony/offers';
import { apply, cargoFor, model, root } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { dearest } from '../../../src/games/belt-foundry/core/rivals/colony/yard';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { CELL, GOODS, GOOD_INFO, quote, walk, type BookView, type Good, type OrderView, type View } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, reopened } from './fixture';
import { COLONY, facts } from './rivals-facts';

/** Rivals that reckon with whole loads and with the book as it will be, not with the best price in it. Off unless a test or a study asks for it. */

const empty: BookView = { bids: [], asks: [], depth: { bids: [], asks: [] }, last: null, volume: 0, trades: [], candles: [] };
const marketOf = (books: Partial<Record<Good, Partial<BookView>>>, tick = 6000, orders: Record<number, OrderView> = {}): View =>
  ({ tick, market: Object.fromEntries(GOODS.map((g) => [g, { ...empty, ...books[g] }])), me: { orders, fills: {} } }) as unknown as View;
/** Books that looked like that for a long time. */
const usually = (books: Partial<Record<Good, Partial<BookView>>>): Tape => note(undefined, marketOf(books, 0));
/** Facts with these books now, and with others, or the same, as the usual ones. */
function at(books: Partial<Record<Good, { bids?: Ladder; asks?: Ladder }>>, over: Partial<Facts> = {}, before = books): Facts {
  const side = (list: typeof books, key: 'bids' | 'asks') => Object.fromEntries(GOODS.map((g) => [g, list[g]?.[key] ?? []])) as unknown as Record<Good, Ladder>;
  const old = Object.fromEntries(Object.entries(before).map(([g, b]) => [g, { bids: b!.bids ?? [], asks: (b!.asks ?? []).map(([p, q]) => [p, q, 0]) }])) as unknown as Partial<Record<Good, Partial<BookView>>>;
  return facts({ bids: side(books, 'bids'), asks: side(books, 'asks'), depth: depthOf(usually(old)), ...over });
}

describe('going along a book', () => {
  const asks = [[1000, 5, 0], [1200, 10, 0], [2000, 20, 0]] as const;
  it('takes every unit at its own price, and counts what is not there without a price for it', () => {
    expect(walk(asks, 0, 5)).toEqual({ filled: 5, cash: 5000, last: 1000, left: 0 });
    expect(walk(asks, 0, 20)).toEqual({ filled: 20, cash: 5000 + 12_000 + 10_000, last: 2000, left: 0 });
    expect(walk(asks, 0, 50)).toMatchObject({ filled: 35, left: 15, cash: 57_000 });
    expect(walk([], 0, 8)).toEqual({ filled: 0, cash: 0, last: null, left: 8 });
  });
  it('goes on where others stopped, and stops at a price limit', () => {
    expect(walk(asks, 5, 10)).toMatchObject({ cash: 12_000, last: 1200 });
    expect(walk(asks, 12, 5)).toMatchObject({ filled: 5, cash: 3 * 1200 + 2 * 2000 });
    expect(walk(asks, 0, 50, { most: 1200 })).toMatchObject({ filled: 15, left: 35 });
    expect(walk([[900, 4], [500, 9]], 0, 50, { least: 600 })).toMatchObject({ filled: 4, cash: 3600, left: 46 });
  });
  it('says the same as the quote that players see, and changes nothing', () => {
    const book = { ...empty, asks: asks.map((l) => [...l]) as unknown as BookView['asks'], bids: [[900, 4], [500, 9]] as BookView['bids'] };
    const before = JSON.stringify(book);
    for (const n of [1, 5, 6, 15, 16, 35, 60]) {
      expect(walk(book.asks, 0, n)).toMatchObject({ filled: quote(book, 'buy', 0, n).filled, cash: quote(book, 'buy', 0, n).cash });
      expect(walk(book.bids, 0, n)).toMatchObject({ filled: quote(book, 'sell', 0, n).filled, cash: quote(book, 'sell', 0, n).cash });
    }
    expect(JSON.stringify(book)).toBe(before);
  });
});

describe('what a load brings', () => {
  const thin = { silica: { bids: [[600, 4], [300, 6]] as Ladder } };
  it('is far less than the best price times the units', () => {
    const f = at(thin);
    expect(sells(f, 'silica', 0, 4, 0)).toBeCloseTo(2400, 0);
    expect(sells(f, 'silica', 0, 60, 0)).toBeLessThan(0.2 * 60 * 600);
    // Whatever it has sold already took the better bids.
    expect(sells(f, 'silica', 4, 6, 0)).toBeCloseTo(1800, 0);
  });
  it('does not count on traders to come back when there is no time left for that', () => {
    const book: Ladder = [[1000, 10], [950, 10]];
    const [late, early] = [5, 900].map((left) => sells(at({ steel: { bids: book } }, { left }), 'steel', 0, 40, 0));
    expect(late).toBeLessThan(early);
    expect(late).toBeLessThan(19_500 * 1.15);
    expect(early).toBeGreaterThan(19_500 * 1.2);
  });
  it('comes back to what the book usually takes, the later it gets there', () => {
    const now = { iron: { bids: [[900, 60]] as Ladder } },
      before = { iron: { bids: [[400, 60]] as Ladder } };
    const f = at(now, {}, before);
    const [soon, minute, late] = [0, 60, 600].map((s) => sells(f, 'iron', 0, 40, s) / 40);
    expect(soon).toBeCloseTo(900, 0);
    expect(minute).toBeLessThan(800);
    expect(minute).toBeGreaterThan(500);
    expect(late).toBeLessThan(420);
    // The list for a later moment says the same as the sum.
    expect(walk(bidsBy(f, 'iron', 60), 0, 40).cash).toBeCloseTo(sells(f, 'iron', 0, 40, 60), -3);
    for (const g of GOODS) for (const s of [0, 90, 400]) expect(bidsBy(f, g, s).every(([p], i, all) => !i || p <= all[i - 1][0] + 1e-9)).toBe(true);
  });
  it('leaves everything as it was for rivals without this', () => {
    const f = facts();
    expect(bidsBy(f, 'iron', 300)).toBe(f.bids.iron);
    expect(sells(f, 'iron', 0, 40, 300)).toBe(sells(f, 'iron', 0, 40, 0));
  });
  it('is written down from the public book, a few numbers for each good, and slowly forgets', () => {
    let tape = usually({ iron: { bids: [[500, 100]] } });
    expect(tape.bids[GOODS.indexOf('iron')].slice(0, 3)).toEqual(LOTS.slice(0, 3).map((n) => 500 * n));
    const more = marketOf({ iron: { bids: [[1000, 100]] } }, 100);
    expect(note(tape, { ...more, tick: 50 })).toBe(tape);
    for (let t = 100; t <= 1500; t += 100) tape = note(tape, { ...more, tick: t });
    const each = tape.bids[GOODS.indexOf('iron')][0] / 10;
    expect(each).toBeGreaterThan(700);
    expect(each).toBeLessThan(1000);
    expect(JSON.stringify(tape).length).toBeLessThan(1500);
  });
});

describe('what parts cost', () => {
  it('is the sum along the asks, and what nobody offers is counted apart', () => {
    const f = at({ steel: { asks: [[1000, 10], [1500, 10]] } });
    expect(costs(f, 'steel', 15)).toEqual({ cash: 17_500, missing: 0, later: 0 });
    const some = costs(f, 'steel', 30);
    expect(some).toMatchObject({ cash: 25_000, missing: 10 });
    expect(some.later).toBeGreaterThan(10 * 1250);
    // Nobody has ever offered one of these.
    expect(usualCost(f, 'motor')).toBeGreaterThan(GOOD_INFO.motor.reference);
    expect(billCost(f, { steel: 15, motor: 1 })).toBeCloseTo(17_500 + usualCost(f, 'motor'), 5);
  });
  const ore: Ladder = [[200, 200]];
  const own = { iron: { bids: ore }, carbon: { bids: ore } };
  it('is paid only as far up the book as making them would cost', () => {
    const asks: Ladder = [[700, 6], [900, 6], [3000, 30]];
    const f = at({ ...own, steel: { bids: [[800, 60]], asks } }, { ship: { ...facts().ship, fabs: [1] } });
    f.depth!.machine = program(f).spare ?? 0;
    const stock = Object.fromEntries(GOODS.map((g) => [g, g === 'iron' || g === 'carbon' ? 200 : 0])) as Record<Good, number>;
    const limit = dearest({ stock }, f, 'steel', 20, [1], 0);
    expect(limit).toBeLessThan(3000);
    // The cheap ones it buys, and makes the rest.
    const { filled, left } = walk(asks, 0, 20, { most: Math.max(limit, 900) });
    expect(filled).toBe(12);
    expect(left).toBe(8);
    // Without a machine it has to buy all of them, and if rooms wait for them it pays more.
    expect(dearest({ stock }, f, 'steel', 20, [], 0)).toBeGreaterThan(limit);
    expect(dearest({ stock }, f, 'steel', 20, [1], 200)).toBeGreaterThan(limit);
  });
  it('is more for what it makes itself when its machines have better things to do, or when it has to dig for it first', () => {
    const f = at({ ...own, steel: { bids: [[800, 60]], asks: [[3000, 30]] } }, { ship: { ...facts().ship, fabs: [1] } });
    const full = Object.fromEntries(GOODS.map((g) => [g, 200])) as Record<Good, number>,
      none = Object.fromEntries(GOODS.map((g) => [g, 0])) as Record<Good, number>;
    const idle = dearest({ stock: full }, f, 'steel', 20, [1], 0);
    f.depth!.machine = 500;
    expect(dearest({ stock: full }, f, 'steel', 20, [1], 0)).toBeGreaterThan(idle);
    f.depth!.machine = 0;
    expect(dearest({ stock: none }, f, 'steel', 20, [1], 50)).toBeGreaterThan(idle);
  });
});

describe('selling now or later', () => {
  it('sells all of it when the book is as usual, and only what brings most when it is thin right now', () => {
    const usual = { steel: { bids: [[1000, 60]] as Ladder } };
    expect(sellNow(at(usual), 'steel', 40, 0)).toBe(40);
    const thin = at({ steel: { bids: [[1000, 8], [300, 60]] } }, {}, usual);
    expect(sellNow(thin, 'steel', 40, 0)).toBe(8);
    // Rooms that wait for the money change that.
    expect(sellNow(thin, 'steel', 40, 2000)).toBe(40);
  });
  it('does not wait for a buyer who never came before', () => {
    const f = at({ steel: { bids: [[500, 10], [450, 40]] } });
    expect(sellNow(f, 'steel', 50, 0)).toBe(50);
  });
  it('leaves less in the book when the bids behind it may be gone by then', () => {
    const TICK = 6000;
    const trades: BookView['trades'] = Array.from({ length: 12 }, (_, i) => [TICK - 2400 + i * 200, 1050, 5, 'buy', 0]);
    const view = marketOf({ steel: { bids: [[1000, 40]], asks: [[1100, 9, 0]], trades } }, TICK);
    const wait = { station: 0, seconds: STANDS, each: 0 };
    const stays = selling(view, 'steel', 30, 1, { ...wait, later: (_, n) => n * 1000 }),
      goes = selling(view, 'steel', 30, 1, { ...wait, later: (_, n) => n * 600 });
    expect(goes.better).toBeLessThanOrEqual(stays.better);
    expect(goes.rest).toBeLessThanOrEqual(stays.rest);
  });
  it('knows that its own offers come first, and never takes them for a price', () => {
    const order: OrderView = { kind: 'limit', side: 'sell', good: 'steel', station: 0, qty: 20, filled: 5, limit: 1200, stop: null, maxSpend: null, cash: 0, placed: 5000, state: 'open', why: null };
    const view = marketOf({ steel: { bids: [[1000, 20], [700, 40]], asks: [[1200, 15, 0]] } }, 6000, { 3: order });
    expect(offered(view)).toEqual({ steel: 15 });
    expect(withoutOwn(view).market.steel.asks).toEqual([]);
    const f = at({ steel: { bids: [[1000, 20], [700, 40]] } });
    const mine: Facts = { ...f, depth: { ...f.depth!, waits: offered(view) } };
    expect(root(model(mine)).sold[GOODS.indexOf('steel')]).toBe(15);
    expect(sells(mine, 'steel', 15, 20, 0)).toBeLessThan(sells(f, 'steel', 0, 20, 0));
  });
});

describe('goods for a trip', () => {
  const colony = { ...COLONY, y: 600 * CELL };
  it('are chosen by what the whole load brings, not by the best bid', () => {
    // One unit of wire for a lot of money, and many motors for a fair price.
    const books = { wire: { asks: [[900, 60]] as Ladder }, steel: { asks: [[1000, 60]] as Ladder } };
    const pays = { wire: [[9000, 1], [950, 60]] as Ladder, steel: [[1800, 40]] as Ladder };
    const f = at(books, { colony: { ...colony, bids: pays }, ship: { ...facts().ship, size: 4, slots: 4 } });
    const top = { ...f, depth: undefined };
    const [deep, flat] = [f, top].map((x) => {
      const m = model(x);
      return cargoFor(m, root(m))!;
    });
    expect(flat.wire ?? 0).toBeGreaterThan(20);
    expect(deep.steel ?? 0).toBeGreaterThan(deep.wire ?? 0);
    expect(deep.wire ?? 0).toBeLessThan(10);
  });
  it('are never more than somebody sells, buys, or than there is money for', () => {
    for (const cash of [3_000, 30_000, 300_000]) {
      const f = at({ steel: { asks: [[1000, 12], [1300, 9]] } }, { cash, colony: { ...colony, bids: { steel: [[1900, 15], [1200, 40]] } } });
      const m = model(f);
      const n = cargoFor(m, root(m))?.steel ?? 0;
      expect(n).toBeLessThanOrEqual(21);
      expect(walk(f.asks.steel, 0, n).cash).toBeLessThanOrEqual(cash);
      // A unit that costs 1300 and brings 1200 stays where it is.
      expect(n).toBeLessThanOrEqual(16);
    }
  });
  it('are sold in the planner for what the book takes by the time that the ship is there', () => {
    const f = at({ iron: { bids: [[800, 30]] } }, { aboard: { iron: 100 } }, { iron: { bids: [[300, 30]] } });
    const m = model(f);
    const sold = apply(m, root(m), { do: 'sell', station: 0 })!;
    expect(sold.cash).toBeLessThan(100 * 800 * 0.5);
    expect(sold.cash).toBeGreaterThan(0);
  });
});

describe('a match of rivals that reckon like that', () => {
  it('keeps every unit and every cent, and goes on the same after it was saved', () => {
    const state = colonyMatch({ seed: 2, minutes: 30, seats: 4, humans: 0 });
    for (const corp of state.corps.slice(0, 4)) corp.mind = newColonyMind('search', true, true);
    let other: State | null = null;
    while (state.tick < 2400) {
      step(state);
      if (other) step(other);
      if (state.tick === 1900) other = reopened(state);
      if (state.tick % 100 === 0) expect(problems(state)).toEqual([]);
    }
    expect(tallyProblems(state)).toEqual([]);
    expect(hashOf(other!)).toBe(hashOf(state));
  }, 120_000);
});
