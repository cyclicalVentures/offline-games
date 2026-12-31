import { describe, expect, it } from 'vitest';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import type { Command, GameMode, Good, Receipt, View } from '../../src/games/belt-foundry/shared';
import { Plan, intended } from '../../src/games/belt-foundry/ui/plan';
import { onOrder } from '../../src/games/belt-foundry/ui/parts';
import { checkoutPanel, orderFor, purchase, purchaseButton, purchaseSummary, review, shortages, type Checkout } from '../../src/games/belt-foundry/ui/procurement';
import { endow } from './settled';
import { park } from './colony/people-ships';

function setup(mode: GameMode) {
  const state = newMatch({ match: 'parts', mode, seed: 7, players: ['A', 'B'].map(name => ({ name, human: true })) });
  const ship = state.hulls[0].id;
  const view = () => viewFor(state, 0);
  const s = view().ships[ship];
  if (!s.own) throw Error('Own ship missing');
  const draft = new Plan(view(), ship, 'refit', intended(s));
  draft.edit([...draft.pieces, { type: 'heavyCannon', x: 10, y: 0, rot: 0 }]);
  const market = (good: Good, qty: number, limit: number, station = 0, seat = 1, side: 'sell' | 'buy' = 'sell') => {
    if (side === 'sell') endow(state, seat, good, qty, station);
    const r = perform(state, seat, { type: 'placeOrder', kind: 'limit', side, good, qty, limit, station, stop: null, maxSpend: null });
    expect(r.ok).toBe(true);
  };
  const sent: Command[] = [];
  const submit = async (c: Command): Promise<Receipt> => {
    sent.push(c);
    return { ...perform(state, 0, c), id: 'buy-' + sent.length, tick: state.tick, seq: sent.length };
  };
  const audit = () => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  const cart = (station = 0): Checkout => review(view(), ship, draft, station);
  return { state, ship, draft, view, market, sent, submit, cart, audit };
}

describe.each(['warp', 'colony'] as const)('%s builder purchases', mode => {
  it('sweeps executable tiers in cents, prefers the selected depot and counts outstanding purchases only once', async () => {
    const { state, ship, draft, view, market, submit, sent, cart, audit } = setup(mode);
    endow(state, 0, 'motor', 1, 0);
    market('motor', 1, 1, 0, 0, 'buy');
    market('motor', 2, 120, 0);
    market('motor', 1, 120, 1);
    market('motor', 7, 233, 1);
    market('radar', 2, 101, 1);
    const buy = cart(1);
    expect(buy.rows.find(r => r.good === 'motor')).toMatchObject({ incoming: 1, need: 4, filled: 4, cash: 593, apart: 2, best: 120, worst: 233 });
    expect(buy).toMatchObject({ total: 795, units: 6, short: 8 });
    const panel = checkoutPanel(view(), buy, false);
    expect(panel.body).toContain('2 by freighter');
    expect(panel.body).toContain('No more offers');
    expect(panel.foot).toContain('Confirm · 7.95 cr');
    const cash = view().me.cash;
    await Promise.all([purchase(buy, view, submit), purchase(buy, view, submit)]);
    expect(sent).toHaveLength(2);
    expect(purchaseSummary(buy)).toBe('Partial 6/14 · 7.95 cr');
    expect(view().me.cash).toBe(cash - 795);
    expect(view().me.depot.stations[1].stock.motor).toBe(2);
    expect(onOrder(view()).motor).toBe(3);
    expect(shortages(view(), ship, draft).find(r => r.good === 'motor')?.need).toBe(0);
    expect(cart().units).toBe(0);
    expect(state.hulls[0].parts.some(p => p.type === 'heavyCannon')).toBe(false);
    audit();
  });

  it('shares unheld cash across orders, reports partial coverage and respects the last depot spaces', async () => {
    const { state, market, view, cart, submit, audit } = setup(mode);
    market('truss', 4, 120);
    market('motor', 6, 150);
    // Leave exactly 781 cents free, independent of the starting balance.
    market('iron', 1, view().me.cash - 781, 0, 0, 'buy');
    const cash = cart();
    expect(cash.total).toBe(780);
    expect(cash.units).toBe(6);
    expect(checkoutPanel(view(), cash, false).body).toContain('Insufficient cash');
    endow(state, 0, 'water', 1996);
    const space = cart();
    expect(space.units).toBe(3);
    expect(checkoutPanel(view(), space, false).body).toContain('Depot full');
    await purchase(cash, view, submit);
    expect(Object.values(cash.results!).reduce((n, r) => n + r.filled, 0)).toBe(3);
    expect(cart().units).toBe(0);
    audit();
  });

  it('uses the host barrier at an own ask and never retries a rejected or interrupted checkout automatically', async () => {
    const { market, view, cart, submit, sent, audit } = setup(mode);
    market('truss', 2, 101);
    market('truss', 1, 111, 0, 0);
    market('truss', 4, 121);
    market('motor', 5, 120);
    const buy = cart();
    expect(buy.rows.find(r => r.good === 'truss')).toMatchObject({ filled: 2, why: 'Your own ask is next' });
    expect(orderFor(view(), buy, buy.rows[0])).toMatchObject({ maxSpend: 202, qty: 2 });
    await purchase(buy, view, async c => {
      const r = await submit(c);
      if (r.ok) throw Error('receipt interrupted');
      return r;
    });
    expect(buy.stopped).toMatch(/interrupted/);
    expect(purchaseSummary(buy)).toBeUndefined();
    await purchase(buy, view, submit);
    expect(sent).toHaveLength(1);
    const retry = cart();
    expect(retry.units).toBe(5);
    await purchase(retry, view, submit);
    expect(sent).toHaveLength(2);
    audit();
  });

  it('rechecks live need before sending, caps slippage and reports actual host fills', async () => {
    const { state, view, market, cart, submit, audit } = setup(mode);
    market('motor', 6, 123);
    const buy = cart();
    endow(state, 0, 'motor', 3, 0);
    await purchase(buy, view, async command => {
      expect(command).toMatchObject({ good: 'motor', qty: 3, maxSpend: 369 });
      expect(perform(state, 1, { type: 'cancelOrder', order: 1 }).ok).toBe(true);
      market('motor', 6, 124);
      return submit(command);
    });
    expect(buy.results?.motor).toMatchObject({ filled: 2, cash: 248 });
    expect(cart().units).toBe(1);
    audit();
  });

  it('prices a single selected room against the remaining budget and stops the basket on rejection', async () => {
    const { cart, market, view, draft, ship, audit } = setup(mode);
    market('motor', 10, 117);
    market('truss', 4, 98);
    const one = review(view(), ship, draft, 0, { type: 'cannon', included: false });
    expect(one.rows.map(r => [r.good, r.need])).toEqual([['motor', 4]]);
    expect(one.total).toBe(468);
    expect(cart().units).toBe(10);
    const basket = cart();
    let attempted = 0;
    await purchase(basket, view, async () => {
      attempted++;
      return { ok: false, code: 'depotFull', tick: 1, seq: 1, id: 'full' };
    });
    expect(attempted).toBe(1);
    expect(basket.stopped).toBeTruthy();
    expect(purchaseSummary(basket)).toBeUndefined();
    expect(basket.results).toEqual({});
    audit();
  });

  it('does not rebuy a reserved depot pickup or unload, including cancellation and the last bot load', async () => {
    const { state, ship, view, submit, market, cart, audit } = setup(mode);
    park(state, state.hulls[0], 0);
    endow(state, 0, 'motor', 4);
    market('motor', 6, 100);
    const check = (need = 2) => {
      const line = cart().rows.find(r => r.good === 'motor');
      expect(line).toMatchObject({ need, filled: need });
    };
    const until = (carrying: boolean) => {
      for (let i = 0; i < 600; i++) {
        state.tick++;
        countPosts(state);
        runCrew(state);
        if (carrying ? state.corps[0].bots.some(b => b.n && b.job?.transfer) : !state.corps[0].transfers.length) return;
      }
      throw Error('Transfer did not progress');
    };
    check();
    const pickup = { type: 'pickup', ship, station: 0, good: 'motor', qty: 4 } as const;
    expect((await submit(pickup)).ok).toBe(true);
    expect(view().me.owned.motor).toBeUndefined();
    check();
    expect((await submit({ type: 'cancelTransfer', transfer: 1 })).ok).toBe(true);
    check();
    expect((await submit(pickup)).ok).toBe(true);
    check();
    until(true);
    check();
    until(false);
    check();
    expect((await submit({ type: 'unload', station: 0, loads: [{ ship, goods: { motor: 4 } }] })).ok).toBe(true);
    check();
    until(true);
    check();
    until(false);
    check();
    // Earlier saves can carry an ordinary transfer already included in owned.
    expect((await submit({ type: 'transfer', from: 'depot', to: ship, goods: { motor: 4 } })).ok).toBe(true);
    check();
    until(false);
    expect((await submit({ type: 'sellCargo', ship, good: 'motor', station: 0, qty: 4, aboard: 4, limit: 500, stop: null })).ok).toBe(true);
    check(6);
    audit();
  });

  it('counts host build shares, repairs and freight in transit once and leaves ready freight in owned stock', () => {
    const { ship, view } = setup(mode);
    const v = view();
    const s = v.ships[ship];
    if (!s.own) throw Error('Ship missing');
    const supply = { available: { steel: 1 }, owned: { steel: 2 } };
    Object.assign(s.ghosts, { 100: { wanting: { steel: 8 }, incoming: { steel: 2 }, supply } });
    Object.assign(Object.values(s.modules)[0], { lacks: { steel: 4 }, repairSupply: supply });
    v.me.freight = { 1: { good: 'steel', qty: 50, to: 0, due: 0, ready: true }, 2: { good: 'steel', qty: 4, to: 1, due: 25 } };
    expect(shortages(v, ship)).toEqual([{ good: 'steel', need: 2, incoming: 4 }]);
    expect(purchaseButton(v, ship, false)).toContain('Buy missing');
    v.me.freight[2].qty = 6;
    expect(purchaseButton(v, ship, false)).toContain('on order');
    expect(shortages({ ...v, practice: true } as View, ship)).toEqual([]);
  });
});
