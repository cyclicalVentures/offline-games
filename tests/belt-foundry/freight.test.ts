/** One order book for both stations: what lies at the other one is bought at the same prices, and a neutral freighter brings it. */
import { describe, expect, it } from 'vitest';
import { CELL, FREIGHT, GOODS, comingTo, freightDue, quote, type Good } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { runFreight } from '../../src/games/belt-foundry/core/freight';
import { cancelOrder, freeSpace } from '../../src/games/belt-foundry/core/market';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { below, streamSeed } from '../../src/games/belt-foundry/core/random';
import { MAP } from '../../src/games/belt-foundry/core/rules';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { reportOf } from '../../src/games/belt-foundry/core/tally';
import { former } from './former';
import { Scene } from './scene';
import { credits, endow, limit, quiet, settledDeal } from './settled';

// These fixtures also exercise pre-unification saves with two physical locations.
const PAIR = { ...MAP, stations: { ...MAP.stations!, three: false } };
const WAY = FREIGHT.load + FREIGHT.trip;
const clean = (state: State) => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
/** Two companies and nobody else who trades. Company 1 has goods at the first station, company 0 has money. */
function pair(good: Good = 'wire', n = 100) {
  const s = new Scene({ players: 2, plan: PAIR });
  quiet(s.state);
  endow(s.state, 1, good, n);
  s.state.accounts[0].cash += credits(5000);
  s.state.ledger.cashStart += credits(5000);
  return s;
}
const reload = (s: Scene) => Object.assign(Object.create(Scene.prototype) as Scene, { state: JSON.parse(JSON.stringify(s.state)) as State });
const stock = (s: Scene, good: Good, seat = 0) => s.state.accounts[seat].stock.map((here) => here[indexOf[good]]);

describe('goods that are fetched at the other station', () => {
  it('80 steel bought at 10 are on the way, saved there, collected, and 30 of them sold at 14: earned 420, profit 120, 500 still in goods, 380 less money', () => {
    const { s, change } = settledDeal(
      (s) => {
        s.strip(s.hull());
        s.state.corps[0].tally!.aboard[indexOf.steel] = [];
        // Two freighters of 40. Until they are there the goods are counted once and nobody can use them.
        expect(stock(s, 'steel')).toEqual([0, 0, 0]);
        expect(comingTo(s.view(), 1)).toEqual({ steel: 80 });
        s.run(150);
        s.state.result = { tick: s.state.tick, winners: [0], reason: 'project' };
        const mine = reportOf(s.state)!.companies[0];
        expect(mine.goods.steel).toBe(80);
        expect(mine.tally).toMatchObject({ bought: { steel: 80 }, paid: { steel: credits(800) }, sold: {}, open: { steel: 80 }, openCost: { steel: credits(800) } });
        s.state.result = null;
        clean(s.state);
        const again = reload(s);
        again.run(FREIGHT.load + WAY);
        s.run(FREIGHT.load + WAY);
        expect(hashOf(again.state)).toBe(hashOf(s.state));
        expect(stock(again, 'steel')).toEqual([0, 80, 0]);
        return again;
      },
      1,
      1,
    );
    expect(change).toBe(credits(-380));
    clean(s.state);
    s.state.result = { tick: s.state.tick, winners: [0], reason: 'project' };
    const { tally, goods } = reportOf(s.state)!.companies[0];
    expect(tally).toMatchObject({ bought: { steel: 80 }, paid: { steel: credits(800) }, sold: { steel: 30 }, earned: { steel: credits(420) } });
    expect(tally).toMatchObject({ resold: { steel: 30 }, basis: { steel: credits(300) }, proceeds: { steel: credits(420) }, open: { steel: 50 }, openCost: { steel: credits(500) }, used: {} });
    expect(goods.steel).toBe(50);
  });

  it('a freighter takes 40 units, and the next one leaves ten seconds later', () => {
    const s = pair('wire', 100);
    limit(s, 1, 'sell', 'wire', 100, 10);
    const { tick } = s.state;
    const view = s.view();
    expect(freightDue(view, 1, 100) - view.tick, 'said before the order').toBe(3 * FREIGHT.load + FREIGHT.trip);
    limit(s, 0, 'buy', 'wire', 100, 10, 1);
    expect(s.state.freight.trips.map(({ from, to, left, due, loads }) => [from, to, left - tick, due - tick, loads[0].n])).toEqual([
      [0, 1, 100, 400, 40],
      [0, 1, 200, 500, 40],
      [0, 1, 300, 600, 20],
    ]);
    // What is bought in time goes along, wherever there is room.
    endow(s.state, 1, 'steel', 15);
    limit(s, 1, 'sell', 'steel', 15, 10);
    limit(s, 0, 'buy', 'steel', 15, 10, 1);
    expect(s.state.freight.trips).toHaveLength(3);
    s.run(399);
    expect(stock(s, 'wire')).toEqual([0, 0]);
    s.run(1);
    expect(stock(s, 'wire')).toEqual([0, 40]);
    s.run(200);
    expect([stock(s, 'wire'), stock(s, 'steel')]).toEqual([[0, 100], [0, 15]]);
    clean(s.state);
    s.run(FREIGHT.shown);
    expect(s.state.freight.trips).toEqual([]);
  });

  it('at the same price those that lie there come first, and a cheaper one from afar before all', () => {
    const s = pair('wire', 30);
    endow(s.state, 1, 'wire', 30, 1);
    limit(s, 1, 'sell', 'wire', 10, 10, 0);
    limit(s, 1, 'sell', 'wire', 10, 10, 1);
    limit(s, 1, 'sell', 'wire', 5, 9, 0);
    const book = s.view().market.wire;
    expect(quote(book, 'buy', 1, 20)).toMatchObject({ filled: 20, apart: 10, cash: credits(5 * 9 + 15 * 10) });
    expect(quote(book, 'buy', 0, 20)).toMatchObject({ filled: 20, apart: 5 });
    limit(s, 0, 'buy', 'wire', 12, 10, 1);
    expect(stock(s, 'wire')).toEqual([0, 7]);
    expect(comingTo(s.view(), 1)).toEqual({ wire: 5 });
    s.run(WAY);
    expect(stock(s, 'wire')).toEqual([0, 12]);
    clean(s.state);
  });

  it('an order that waits is filled from both stations, and what is on the way stays bought when the rest is cancelled', () => {
    const s = pair('wire', 30);
    endow(s.state, 1, 'wire', 30, 1);
    const [mine] = s.state.accounts;
    const before = mine.cash;
    const space = freeSpace(s.state, 0);
    limit(s, 0, 'buy', 'wire', 50, 12, 1);
    limit(s, 1, 'sell', 'wire', 10, 11, 0);
    limit(s, 1, 'sell', 'wire', 5, 11, 1);
    expect([mine.cashHeld, mine.incoming, stock(s, 'wire')[1]]).toEqual([credits(35 * 12), 45, 5]);
    const [id] = Object.keys(s.view().me.orders);
    s.ok({ type: 'cancelOrder', order: +id });
    // It pays what it had offered, because its order was there first.
    expect([before - mine.cash, mine.cashHeld, mine.incoming, freeSpace(s.state, 0)]).toEqual([credits(15 * 12), 0, 10, space - 15]);
    clean(s.state);
    s.run(WAY);
    expect([mine.incoming, stock(s, 'wire')[1]]).toEqual([0, 15]);
    clean(s.state);
  });

  it('they need room at the depot from the moment of the order, and cannot be sold, fetched or bought twice on the way', () => {
    const s = pair('wire', 100);
    limit(s, 1, 'sell', 'wire', 100, 10);
    const [mine] = s.state.accounts;
    limit(s, 0, 'buy', 'wire', 100, 10, 1);
    expect(freeSpace(s.state, 0)).toBe(mine.capacity - 100);
    for (const station of [0, 1]) expect(s.do({ type: 'placeOrder', kind: 'limit', side: 'sell', good: 'wire', station, qty: 1, limit: 1, stop: null, maxSpend: null })).toEqual({ ok: false, code: 'noGoods' });
    const hull = s.hull();
    const at = s.state.world.stations[1];
    Object.assign(hull, { x: at.x + at.radius + 12 * CELL, y: at.y, vx: 0, vy: 0, route: [] });
    s.run(1);
    expect(s.do({ type: 'transfer', from: 'depot', to: hull.id, goods: { wire: 1 } })).toEqual({ ok: false, code: 'noGoods' });
    clean(s.state);
  });

  it('everybody sees the freighter, only the buyer what is in it, and the buyer hears when it is there', () => {
    const s = pair('wire', 20);
    limit(s, 1, 'sell', 'wire', 20, 10);
    limit(s, 0, 'buy', 'wire', 20, 10, 1);
    s.run(5);
    const [mine, other] = [s.view(0), s.view(1)];
    expect(Object.values(other.freighters!)).toEqual(Object.values(mine.freighters!));
    expect(Object.values(mine.freighters!)).toMatchObject([{ from: 0, to: 1 }]);
    expect(Object.values(mine.me.freight!)).toMatchObject([{ good: 'wire', qty: 20, to: 1 }]);
    expect(other.me.freight).toBeUndefined();
    s.run(WAY);
    expect(s.view(1).freighters).toBeUndefined();
    expect(Object.values(s.view(0).me.freight!)).toMatchObject([{ ready: true }]);
    expect(Object.values(s.view(0).feed)).toContainEqual(expect.objectContaining({ code: 'freightIn', good: 'wire', n: 20, station: 1 }));
    s.run(FREIGHT.shown);
    expect(s.view(0).me.freight).toBeUndefined();
  });

  it('a company that gives up with goods on the way leaves nothing behind that does not add up', () => {
    const s = pair('wire', 60);
    limit(s, 1, 'sell', 'wire', 60, 10);
    limit(s, 0, 'buy', 'wire', 60, 10, 1);
    s.run(20);
    s.ok({ type: 'concede' });
    s.state.result = null;
    s.run(WAY + FREIGHT.load + FREIGHT.shown);
    clean(s.state);
  });

  it('nobody trades with itself, also not from one station to the other', () => {
    const s = pair('wire', 40);
    limit(s, 1, 'sell', 'wire', 20, 10, 0);
    expect(s.ok({ type: 'placeOrder', kind: 'limit', side: 'buy', good: 'wire', station: 1, qty: 5, limit: credits(10), stop: null, maxSpend: null }, 1)).toMatchObject({ filled: 0, open: 0, why: 'ownOrder' });
    clean(s.state);
  });

  it('adds up with 1,500 random orders of four companies at all three stations, among the traders', () => {
    const state = newMatch({ match: 'm', seed: 8, practice: false, players: [0, 1, 2, 3].map((i) => ({ name: 'P' + i, human: true })) });
    const s = Object.assign(Object.create(Scene.prototype) as Scene, { state });
    for (const seat of [0, 1, 2, 3]) for (const good of ['iron', 'steel', 'wire'] as const) for (const station of [0, 1, 2]) endow(state, seat, good, 20, station);
    const streams = { dice: streamSeed(8, 'dice') };
    const dice = (n: number) => below(streams, 'dice', n);
    let apart = 0;
    for (let i = 0; i < 1500; i++) {
      const seat = dice(4),
        good = (['iron', 'steel', 'wire'] as const)[dice(3)];
      const open = [...state.books[indexOf[good]].bids, ...state.books[indexOf[good]].asks].filter((o) => o.owner === seat);
      if (open.length && !dice(3)) cancelOrder(state, seat, open[dice(open.length)].id);
      else {
        const last = state.books[indexOf[good]].last?.price ?? 1000;
        const price = Math.max(5, Math.round((last * (80 + dice(41))) / 500) * 5);
        const market = !dice(4);
        s.do({ type: 'placeOrder', kind: market ? 'market' : 'limit', side: dice(2) ? 'buy' : 'sell', good, station: dice(3), qty: 1 + dice(12), limit: market ? null : price, stop: null, maxSpend: null }, seat);
      }
      s.run(1 + dice(4));
      apart = Math.max(apart, state.freight.trips.length);
      if (i % 25 === 0) clean(state);
    }
    s.run(3 * WAY);
    clean(state);
    expect(apart).toBeGreaterThan(2);
  });
});

describe('a match from before, with a book for each station', () => {
  /** Two stations, as 0.16.0 to 0.17.0 saved them: an order only met those at its own station. */
  function before() {
    const s = pair('wire', 40);
    endow(s.state, 1, 'steel', 20);
    endow(s.state, 0, 'steel', 10);
    endow(s.state, 0, 'wire', 10);
    const book = s.state.books[indexOf.wire];
    // Each of them waits alone. Then they are put into one list, though they would meet now.
    const waits: (typeof book.bids)[] = [];
    const wait = (...order: [number, 'buy' | 'sell', Good, number, number, number]) => {
      const { bids, asks } = s.state.books[indexOf[order[2]]];
      limit(s, ...order);
      waits.push([...bids.splice(0), ...asks.splice(0)]);
    };
    wait(1, 'sell', 'wire', 20, 9, 0);
    wait(0, 'buy', 'wire', 12, 10, 1);
    wait(0, 'buy', 'wire', 6, 11, 1);
    wait(0, 'sell', 'steel', 10, 14, 0);
    wait(0, 'buy', 'steel', 5, 15, 1);
    for (const order of waits.flat()) {
      const { bids, asks } = s.state.books[order.good];
      const side = order.side === 'buy' ? bids : asks;
      side.push(order);
      side.sort((a, b) => (order.side === 'buy' ? b.limit! - a.limit! : a.limit! - b.limit!) || a.sequence - b.sequence);
    }
    const old = JSON.parse(JSON.stringify(s.state)) as State;
    delete (old as Partial<State>).freight;
    for (const { tally } of old.corps) delete (tally as { way?: unknown }).way;
    old.schema = 11;
    return old;
  }
  it('gets one book: those who want to buy get what is cheaper at the other station, the first one first, and nothing is lost', () => {
    const state = before();
    // The ledger of a match knows how much of everything there is.
    const all = inventory({ ...state, freight: { next: 1, trips: [] } }),
      cash = state.accounts.reduce((sum, a) => sum + a.cash, 0);
    upgrade(state);
    clean(state);
    expect(inventory(state)).toEqual(all);
    expect(state.accounts.reduce((sum, a) => sum + a.cash, 0)).toBe(cash);
    const s = Object.assign(Object.create(Scene.prototype) as Scene, { state });
    // Both orders for wire are filled at 9, though they had offered 10 and 11. Two more units stay on offer.
    expect(comingTo(s.view(), 1)).toEqual({ wire: 18 });
    expect(state.books[indexOf.wire].asks.map((o) => o.qty - o.filled)).toEqual([2]);
    expect(state.accounts[0].fills.map((f) => [f.qty, f.price])).toEqual([[12, credits(9)], [6, credits(9)]]);
    // It wanted to buy its own steel. That order is cancelled, and it hears of it.
    expect(state.books[indexOf.steel].bids).toEqual([]);
    expect(state.accounts[0].cashHeld).toBe(0);
    expect(Object.values(s.view().feed).filter((n) => n.code === 'orderCut')).toMatchObject([{ good: 'steel', n: 5 }]);
    s.run(WAY);
    expect(stock(s, 'wire')).toEqual([10, 18]);
    clean(state);
    // It is of today now, and opens like that.
    const now = JSON.stringify(state);
    upgrade(state);
    expect(JSON.stringify(state)).toBe(now);
  });
  it('traders offer everything again within seconds', () => {
    const state = former(newMatch({ match: 'm', seed: 5, practice: false, players: [0, 1].map((i) => ({ name: 'P' + i, human: true })) }, PAIR));
    for (let i = 0; i < 300; i++) step(state);
    // Of the traders. What a factory wants changes from one minute to the next.
    const some = (list: readonly { owner: number }[]) => list.some((o) => state.accounts[o.owner].kind !== 'firm');
    const offers = () => state.books.map(({ bids, asks }) => (some(bids) ? 1 : 0) + (some(asks) ? 2 : 0));
    const had = offers();
    expect(had.filter((n) => n === 3).length).toBeGreaterThan(5);
    // Nothing was on the way anywhere in those days. What the factories bought is there already.
    const { tick } = state;
    runFreight(Object.assign(state, { tick: 1e6 }));
    state.tick = tick;
    delete (state as Partial<State>).freight;
    state.schema = 11;
    upgrade(state);
    clean(state);
    expect(offers()).toEqual(GOODS.map(() => 0));
    for (let i = 0; i < 100; i++) step(state);
    expect(offers()).toEqual(had);
    clean(state);
  });
});
