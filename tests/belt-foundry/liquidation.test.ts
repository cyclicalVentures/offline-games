import { describe, expect, it } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { runFreight } from '../../src/games/belt-foundry/core/freight';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import { holdings } from '../../src/games/belt-foundry/core/tally';
import { toStock } from '../../src/games/belt-foundry/core/bag';
import { sellBook, type Command, type GameMode, type Good, type Side } from '../../src/games/belt-foundry/shared';
import { Exchange, orders, sweep } from '../../src/games/belt-foundry/ui/exchange';
import { inventory } from '../../src/games/belt-foundry/ui/goods';
import { Liquidation, neededForConstruction } from '../../src/games/belt-foundry/ui/liquidation';
import { instruments } from '../../src/games/belt-foundry/ui/presentation';
import { stops } from '../../src/games/belt-foundry/ui/station';
import { park } from './colony/people-ships';
import { endow } from './settled';

function setup(mode: GameMode) {
  const state = newMatch({ match: 'value', seed: 7, mode, players: ['A', 'B', 'C'].map((name) => ({ name, human: true })) });
  const ship = state.hulls.find((h) => h.owner === 0)!;
  const send = (seat: number, command: Command) => {
    expect(perform(state, seat, command)).toMatchObject({ ok: true });
  };
  const order = (seat: number, side: Side, qty: number, limit: number | null, station = 0, good: Good = 'steel') =>
    send(seat, { type: 'placeOrder', side, kind: limit === null ? 'market' : 'limit', good, station, qty, limit, stop: null, maxSpend: null });
  const model = new Liquidation();
  const view = (seat = 0) => viewFor(state, seat);
  const estimate = (seat = 0) => model.estimate(view(seat))!;
  const check = () => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  return { state, ship, view, send, order, estimate, model, check };
}

describe.each(['warp', 'colony'] as const)('%s liquidation', (mode) => {
  it('prefills the common ticket with an executable maximum, respecting station priority and our own ask', () => {
    const { state, ship, view, order, send, check } = setup(mode);
    endow(state, 0, 'steel', 2, 1);
    endow(state, 1, 'steel', 12, 0);
    order(0, 'sell', 2, 202, 1);
    order(1, 'sell', 4, 201);
    order(1, 'sell', 8, 202);
    const v = view(), stopsHere = stops(v, ship.id), m = new Exchange();
    const steel = m.item(instruments(v));
    expect(m.depth(steel)).toContain('level:buy:202');
    expect(m.depth(steel)).toContain('10 units offered');
    m.open(steel, 'ticket', true, 12, 600);
    m.at = 0;
    expect(m.maximum(steel, 600, 50, stopsHere)).toBe(12);
    expect(m.maximum(steel, 600, 7, stopsHere)).toBe(7);
    expect(m.maximum(steel, 10.05, 50, stopsHere)).toBe(4);
    expect(m.ticket(steel, 600, 50, stopsHere)).toContain('24.2 cr · avg 2.02 cr');
    m.at = 1;
    expect(m.maximum(steel, 600, 50, stopsHere)).toBe(4);
    expect(m.ticket(steel, 600, 50, stopsHere)).toContain('Your ask stops the purchase');
    expect(Object.keys(v.me.orders)).toEqual(['1']);
    send(0, m.command(steel, stopsHere));
    expect(view().me.orders[2]).toMatchObject({ cash: 804, filled: 4, why: 'ownOrder' });
    check();
  });

  it('sweeps past ten ask tiers and caps limit quantity by credit and ship sales by space', () => {
    const { state, order, view, ship, check } = setup(mode);
    park(state, ship, 0);
    endow(state, 1, 'steel', 12);
    for (let i = 1; i <= 12; i++) order(1, 'sell', 1, i * 100);
    const v = view(), at = stops(v, ship.id), m = new Exchange(), steel = m.item(instruments(v));
    expect(steel.asks).toHaveLength(10);
    m.open(steel, 'ticket', true, 12, 600);
    expect(m.maximum(steel, 600, 2000, at)).toBe(12);
    expect(m.preview(steel, 600, 2000, at).p).toMatchObject({ size: 12, avg: 6.5, cost: 78 });
    m.budget = 67;
    expect(m.maximum(steel, 600, 2000, at)).toBe(11);
    m.kind = 'limit';
    m.price = 2.05;
    expect(m.maximum(steel, 10.24, 2000, at)).toBe(4);
    m.buy = false;
    m.source(steel, at, ship.id, 0);
    expect(m.maximum(steel, 600, 7, at)).toBe(7);
    expect(m.ticket(steel, 600, 7, at)).toContain('quantity:7');
    expect(m.maximum(steel, 600, 0, at)).toBe(0);
    check();
  });

  it('uses outstanding rooms only and never subtracts supplies once per ship', () => {
    const { view, ship } = setup(mode);
    const v = view();
    const s = v.ships[ship.id];
    if (!s.own) throw Error('Missing own ship');
    s.ghosts[777] = { type: 'corridor', x: 1, y: 1, rot: 0, wanting: { iron: 20, steel: 50 }, delivered: {}, incoming: { iron: 2 }, core: { iron: 1 }, waits: 'materials' };
    v.ships[888] = structuredClone(s);
    v.me.freight = { 1: { good: 'iron', qty: 6, to: 1, due: 100 }, 2: { good: 'iron', qty: 3, to: 1, due: 1, ready: true } };
    v.me.owned.iron = 3;
    expect(neededForConstruction(v)).toMatchObject({ steel: 20, iron: 25 });
    const listing = inventory(v, 'steel', { craft: 1, opened: false, map: true }, new Liquidation(), 'needed').split('<section class="detail"')[0];
    expect(listing).toContain('Need 25');
    expect(listing).toContain('trade:buy:iron');
    expect(listing).toContain('trade:sell:steel');
    expect(listing).not.toContain('trade:buy:wire');
    expect(listing).not.toContain('trade:sell:iron');
  });

  it('shows physical pickup progress alongside one open order and replaces only its final unfilled amount', () => {
    const { state, ship, view, order, send, check } = setup(mode);
    park(state, ship, 0);
    endow(state, 0, 'steel', 16);
    order(0, 'sell', 12, 123);
    order(1, 'buy', 3, 123);
    send(0, { type: 'pickup', station: 0, ship: ship.id, qty: 2, good: 'steel' });
    const html = orders(view(), true);
    expect(html).toContain('cancelTransfer:1');
    expect(html).toContain('replaceOrder:1');
    expect(html).toContain('Filled 3/12');
    order(2, 'buy', 2, 123);
    send(0, { type: 'cancelOrder', order: 1 });
    const v = view(), at = stops(v, ship.id), m = new Exchange(), steel = m.item(instruments(v));
    m.replaceOrder(steel, v.me.orders[1], 600);
    expect(m.command(steel, at)).toMatchObject({ kind: 'limit', qty: 7, side: 'sell', station: 0, limit: 123 });
    expect(state.accounts[0].nextOrder).toBe(2);
    expect(state.accounts[0].held[0].every((n) => n === 0)).toBe(true);
    check();
  });

  it('uses one sweep for all three depots and matches real multi-tier partial proceeds in cents', () => {
    const { state, view, order, estimate, check } = setup(mode);
    endow(state, 0, 'steel', 3);
    endow(state, 0, 'steel', 3, 1);
    endow(state, 0, 'steel', 2, 2);
    order(1, 'buy', 2, 501, 1);
    order(2, 'buy', 4, 477);
    order(1, 'buy', 1, 375);
    order(2, 'buy', 2, 81, 1, 'wire');
    const v = view();
    const before = hashOf(state);
    const stats = estimate();
    const steel = stats.rows.get('steel')!;
    expect(steel).toMatchObject({ owned: 88, ready: 8, near: 0, away: 80, free: 88 });
    expect(steel.now).toMatchObject({ filled: 7, cash: 3285, left: 1 });
    expect(steel.all).toMatchObject({ filled: 7, cash: 3285, left: 81 });
    expect([stats.immediate, stats.proceeds, stats.cash + stats.proceeds]).toEqual([3285, 3447, 103447]);
    const html = inventory(v, 'steel', { craft: 1, opened: false, map: true });
    expect(html).toContain('≈ 1,034.47 cr');
    expect(html).toContain('81 unfilled');
    expect(html).toContain('7/8 · 32.85 cr');
    expect(hashOf(state)).toBe(before);
    order(0, 'sell', 3, null);
    order(0, 'sell', 3, null, 1);
    order(0, 'sell', 2, null, 2);
    expect(state.accounts[0].cash - stats.cash).toBe(stats.immediate);
    expect(estimate().rows.get('steel')!.all.cash).toBe(0);
    check();
  });

  it('stops inside a price tier at our own bid and never prices lower tiers behind it', () => {
    const { state, view, order, estimate, check } = setup(mode);
    endow(state, 0, 'steel', 8);
    order(1, 'buy', 2, 101);
    order(0, 'buy', 3, 101);
    order(2, 'buy', 4, 101);
    order(1, 'buy', 10, 100);
    const v = view(), guest = view(2);
    expect(v.market.steel.bids).toEqual([[101, 9], [100, 10]]);
    expect(guest.market.steel).toEqual(v.market.steel);
    expect(sellBook(v, 'steel').bids).toEqual([[101, 2]]);
    expect(sellBook(guest, 'steel').bids).toEqual([[101, 5]]);
    expect(estimate(1).rows.get('steel')!.all.filled).toBe(0);
    expect(estimate(2).rows.get('steel')!.owned).toBe(80);
    expect(estimate().rows.get('steel')!.now).toMatchObject({ cash: 202, filled: 2, left: 6 });
    expect(sweep(instruments(v).find((i) => i.id === 'steel')!, false, 8, 0)).toMatchObject({ size: 2, cost: 2.02, reason: expect.stringContaining('Your bid') });
    order(0, 'sell', 8, null);
    expect(state.accounts[0].closed.at(-1)).toMatchObject({ filled: 2, cash: 202, why: 'ownOrder' });
    expect(estimate().cashHeld).toBe(303);
    const ownFirst = view(), exchange = new Exchange();
    const steel = exchange.item(instruments(ownFirst));
    exchange.open(steel, 'ticket', false, 1);
    exchange.kind = 'limit';
    exchange.price = 1.01;
    expect(exchange.ticket(steel, 0, 50)).toContain('Your bid stops the sale');
    exchange.price = 1.02;
    expect(exchange.ticket(steel, 0, 50)).toContain('Remainder stays open');
    expect(exchange.ticket(steel, 0, 50)).not.toContain('Your bid stops the sale');
    check();
  });

  it('values executable tiers beyond the ten public levels and reuses unchanged estimates across frames', () => {
    const { state, view, estimate, order, model } = setup(mode);
    endow(state, 0, 'steel', 12);
    for (let i = 0; i < 12; i++) order(1, 'buy', 1, 200 - i);
    const first = estimate().rows.get('steel')!;
    expect(view().market.steel.bids).toHaveLength(10);
    expect(first.now).toMatchObject({ filled: 12, cash: 2334, left: 0 });
    state.tick++;
    expect(estimate().rows.get('steel')).toBe(first);
    order(2, 'buy', 2, 501);
    const next = estimate().rows.get('steel')!;
    expect(next).not.toBe(first);
    expect(next.now.cash).toBe(2957);
    const v = view();
    v.me.liquidation!.bids.steel!.levels[0][1]--;
    expect(model.estimate(v)!.rows.get('steel')!.now.cash).toBeLessThan(next.now.cash);
    order(0, 'sell', 12, null);
    expect(state.accounts[0].closed.at(-1)?.cash).toBe(next.now.cash);
  });

  it('separates holds, distance and available space from total ownership and bounds the Sell ticket', () => {
    const { state, ship, view, order, send, estimate, check } = setup(mode);
    endow(state, 0, 'steel', 5);
    endow(state, 0, 'iron', 1992, 1);
    order(0, 'sell', 2, 1000);
    order(1, 'buy', 10, 345);
    expect(estimate().rows.get('steel')!).toMatchObject({ owned: 85, free: 83, ready: 3, fits: 0, away: 80 });
    park(state, ship, 0);
    expect(estimate().rows.get('steel')!).toMatchObject({ near: 68, away: 12, fits: 3, now: { cash: 1035 }, delivered: { cash: 2070 } });
    const m = new Exchange(), v = view();
    const steel = m.item(instruments(v));
    m.open(steel, 'ticket', false, 8);
    m.source(steel, stops(v, ship.id), ship.id, 0);
    const ticket = m.ticket(steel, 600, 3, stops(v, ship.id));
    expect(ticket).toContain('Depot now · 3/3 for 10.35 cr');
    expect(ticket).toContain('After delivery · ≈ 6/8 for 20.7 cr · 2 unfilled');
    send(0, { type: 'sellCargo', station: 0, ship: ship.id, good: 'steel', qty: 6, aboard: 3, limit: 900, stop: null });
    expect(estimate().rows.get('steel')!).toMatchObject({ owned: 85, free: 77, ready: 0, fits: 0 });
    while (state.tick < 200 && !state.corps[0].bots.some((b) => b.job?.transfer && b.n)) {
      state.tick++;
      countPosts(state);
      runCrew(state);
    }
    expect(state.corps[0].bots.some((b) => b.job?.transfer && b.n)).toBe(true);
    expect(estimate().rows.get('steel')!).toMatchObject({ owned: 85, free: 77, ready: 0, now: { cash: 0 } });
    expect(view().me.liquidation!.total).toEqual(toStock(holdings(state, state.corps[0])));
    check();
  });

  it('keeps paid freight and pickup reservations out of saleable stock, and handles zero demand', () => {
    const { state, ship, order, send, estimate, check } = setup(mode);
    expect(estimate().proceeds).toBe(0);
    expect(estimate().rows.get('steel')!.all).toMatchObject({ filled: 0, left: 80, cash: 0 });
    expect(estimate().rows.has('iron')).toBe(false);
    endow(state, 1, 'iron', 4, 1);
    order(1, 'sell', 4, 123, 1, 'iron');
    order(0, 'buy', 4, 123, 0, 'iron');
    order(2, 'buy', 4, 110, 0, 'iron');
    expect(estimate().rows.get('iron')).toMatchObject({ owned: 4, free: 0, now: { cash: 0 } });
    state.tick = state.freight.trips[0].due;
    runFreight(state);
    expect(estimate().rows.get('iron')).toMatchObject({ owned: 4, free: 4, now: { cash: 440 } });
    park(state, ship, 0);
    send(0, { type: 'pickup', station: 0, ship: ship.id, qty: 3, good: 'iron' });
    expect(estimate().rows.get('iron')).toMatchObject({ owned: 4, free: 1, now: { cash: 110 } });
    check();
  });
});
