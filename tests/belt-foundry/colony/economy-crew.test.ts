import { describe, expect, it, vi } from 'vitest';
import { CELL, type Good, type Side } from '../../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { bag, indexOf as g } from '../../../src/games/belt-foundry/core/bag';
import { stockOf } from '../../../src/games/belt-foundry/core/colony/economy/accounts';
import { dealingsOf, quotesOf } from '../../../src/games/belt-foundry/core/colony/town';
import { hurt } from '../../../src/games/belt-foundry/core/damage';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { put, stored } from '../../../src/games/belt-foundry/core/store';
import { countGift } from '../../../src/games/belt-foundry/core/tally';
import { colonyMatch, reopened } from './fixture';
import { cashIn, endow, hereOf } from './economy-hands';

/** Real ships at the colony, and real bots that carry every unit across. Nobody has to fly for this. */

vi.setConfig({ testTimeout: 60_000 });

const shipOf = (state: State, seat = 0) => state.hulls.find((h) => h.owner === seat)!;
const clean = (state: State) => [...problems(state), ...tallyProblems(state)];
/** Puts a ship beside the colony, on its own side for each company, or far away from it. */
function dock(state: State, seat = 0, cells = 14) {
  const at = state.world.stations[state.colony!.station];
  const ship = shipOf(state, seat);
  Object.assign(ship, { x: at.x, y: at.y + (seat % 2 ? -1 : 1) * (at.radius + cells * CELL), vx: 0, vy: 0, route: [] });
  return ship;
}
/** Goods aboard as if the ship had brought them from the start. */
function stow(state: State, ship: Hull, good: Good, n: number) {
  let left = n;
  for (const part of ship.parts) if (part.store) left -= put(part, g[good], left);
  expect(left).toBe(0);
  state.ledger.start[g[good]] += n;
  countGift(state.corps[ship.owner], bag({ [good]: n }));
}
const aboard = (ship: Hull, good: Good) => ship.parts.reduce((sum, p) => sum + (p.store ? stored(p, g[good]) : 0), 0);
const inHands = (state: State, seat: number, good: Good) => state.corps[seat].bots.reduce((sum, b) => sum + (b.good === g[good] ? b.n : 0), 0);
const deal = (state: State, seat: number, side: Side, good: Good, qty: number, limit: number | null = null) => perform(state, seat, { type: 'deal', ship: shipOf(state, seat).id, side, good, qty, limit });
/** Lets time pass until something is so, and looks at every unit and cent of it on the way. */
function until(state: State, so: () => boolean, most = 1500, each: () => void = () => {}) {
  for (let i = 0; i < most && !so(); i++) {
    step(state);
    each();
    if (state.tick % 5 === 0) expect(clean(state)).toEqual([]);
  }
  expect(so()).toBe(true);
  expect(clean(state)).toEqual([]);
}
const open = (state: State, seat = 0) => state.corps[seat].transfers.length > 0;
const told = (state: State, seat = 0) => state.corps[seat].notices.filter((n) => n.code === 'dealDone');
const start = (seats = 2) => {
  const state = colonyMatch({ seats });
  // Its second plan is made after half a minute, and wants stellium, which is worth fetching from the start.
  for (let i = 0; i < 620; i++) step(state);
  return state;
};
/** Money of the company that comes from the match itself. */
const lend = (state: State, seat: number, cents: number) => {
  // From those who buy at the exchanges, so that the sum stays the same.
  const rich = state.accounts.reduce((a, b) => (b.kind !== 'colony' && b.cash - b.cashHeld > a.cash - a.cashHeld ? b : a));
  rich.cash -= cents;
  state.accounts[seat].cash += cents;
};

describe('real bots sell at the colony', () => {
  it('carry every unit across, are paid for each load, and say what it came to', () => {
    const state = start();
    const ship = dock(state);
    stow(state, ship, 'carbon', 20);
    const had = { goods: aboard(ship, 'carbon'), colony: stockOf(hereOf(state), g.carbon), cash: state.accounts[0].cash, all: cashIn(state) };
    expect(deal(state, 0, 'sell', 'carbon', 20)).toMatchObject({ ok: true, made: { type: 'transfer' } });
    expect(Object.values(viewFor(state, 0).me.transfers)).toMatchObject([{ to: 'depot', from: ship.id, deal: { side: 'sell', limit: null, cash: 0 }, moved: 0, state: 'moving' }]);
    let paid = 0;
    until(state, () => !open(state), 1500, () => (paid = Math.max(paid, state.corps[0].transfers[0]?.deal!.cash ?? 0)));
    const [note] = told(state);
    expect(note).toMatchObject({ good: g.carbon, n: 20, ship: ship.id });
    expect(note.price).toBeGreaterThanOrEqual(paid);
    expect(paid).toBeGreaterThan(0);
    // The colony may already have used some of it.
    expect(state.ledger.stations[state.colony!.station].brought[g.carbon]).toBe(20);
    expect(dealingsOf(state, state.colony!, 0)).toMatchObject({ earned: note.price });
    expect(dealingsOf(state, state.colony!, 0).sold[g.carbon]).toBe(20);
    expect(viewFor(state, 0).volumes!.colonyBuys).toEqual({ carbon: 20 });
    // Nobody else buys there. The makers fetch no NIUs where automation is free.
    expect(viewFor(state, 0).volumes!.colonySells).toEqual({});
    expect(aboard(ship, 'carbon') + inHands(state, 0, 'carbon')).toBeLessThanOrEqual(had.goods - 20);
    expect(state.corps[0].tally!.sold[g.carbon]).toBe(20);
    expect(state.corps[0].tally!.earned[g.carbon]).toBe(note.price);
    expect(state.accounts[0].cash).toBe(had.cash + note.price!);
    expect(cashIn(state)).toBe(had.all);
    expect(state.accounts[0].stock[state.colony!.station].every((n) => !n)).toBe(true);
  });

  it('wait when the colony wants no more, without carrying anything back and forth, and go on when it does', () => {
    const state = start();
    const ship = dock(state);
    stow(state, ship, 'stellium', 120);
    // It is given so much that it wants no more.
    expect(deal(state, 0, 'sell', 'stellium', 120)).toMatchObject({ ok: true });
    until(state, () => Object.values(viewFor(state, 0).me.transfers)[0]?.state === 'noDeal', 3000);
    const { moved } = state.corps[0].transfers[0];
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(120);
    until(state, () => !inHands(state, 0, 'stellium'));
    for (let i = 0; i < 100; i++) {
      step(state);
      if (state.corps[0].transfers[0].moved === moved) expect(inHands(state, 0, 'stellium')).toBe(0);
    }
    // Builders come for some of it.
    const { town, station } = state.colony!;
    const gone = Math.min(60, state.accounts[town.account].stock[station][g.stellium]);
    state.accounts[town.account].stock[station][g.stellium] -= gone;
    state.ledger.stations[station].taken[g.stellium] += gone;
    state.ledger.consumed[g.stellium] += gone;
    until(state, () => !open(state) || state.corps[0].transfers[0].moved > moved, 2000);
  });

  it('never sell below the limit, and the deal ends when the ship leaves', () => {
    const state = start();
    const ship = dock(state);
    stow(state, ship, 'stellium', 40);
    const [[price]] = quotesOf(state, state.colony!).bids.stellium!;
    expect(deal(state, 0, 'sell', 'stellium', 40, price + 5000)).toMatchObject({ ok: true });
    for (let i = 0; i < 60; i++) step(state);
    expect(Object.values(viewFor(state, 0).me.transfers)).toMatchObject([{ state: 'noDeal', moved: 0 }]);
    expect(inHands(state, 0, 'stellium')).toBe(0);
    Object.assign(ship, { y: ship.y + 200 * CELL });
    until(state, () => !open(state), 100);
    // Nothing was sold, so there is nothing to tell.
    expect(told(state)).toEqual([]);
  });

  it('are paid the price of the moment also when two companies come at once', () => {
    const state = start();
    for (const seat of [0, 1]) {
      const ship = dock(state, seat);
      stow(state, ship, 'stellium', 60);
      expect(deal(state, seat, 'sell', 'stellium', 60)).toMatchObject({ ok: true });
    }
    const all = cashIn(state);
    for (let i = 0; i < 900; i++) {
      step(state);
      if (state.tick % 5 === 0) expect(clean(state)).toEqual([]);
    }
    const sold = [0, 1].map((seat) => dealingsOf(state, state.colony!, seat).sold[g.stellium]);
    expect(Math.min(...sold)).toBeGreaterThan(0);
    expect(state.ledger.stations[state.colony!.station].brought[g.stellium]).toBe(sold[0] + sold[1]);
    expect(viewFor(state, 1).volumes!.colonyBuys.stellium).toBe(sold[0] + sold[1]);
    expect(viewFor(state, 1).volumes).toEqual(viewFor(state, 0).volumes);
    expect(cashIn(state)).toBe(all);
  });
});

describe('real bots buy at the colony', () => {
  it('pay when they have the goods, never more than there is money, and never for more than was asked', () => {
    const state = start();
    endow(state, { cultures: 60 });
    const ship = dock(state);
    until(state, () => !!quotesOf(state, state.colony!).asks.cultures, 600);
    const cash = state.accounts[0].cash;
    expect(deal(state, 0, 'buy', 'cultures', 50)).toMatchObject({ ok: true });
    let least = Infinity;
    // At about 100 credits each it cannot pay for all of them, and six bots go at the same time.
    for (let i = 0; i < 500; i++) {
      step(state);
      least = Math.min(least, state.accounts[0].cash - state.accounts[0].cashHeld);
      if (state.tick % 5 === 0) expect(clean(state)).toEqual([]);
    }
    const mine = dealingsOf(state, state.colony!, 0);
    expect(least).toBeGreaterThanOrEqual(0);
    expect(mine.bought[g.cultures]).toBeGreaterThan(0);
    expect(viewFor(state, 0).volumes!.colonySells.cultures).toBe(mine.bought[g.cultures]);
    expect(viewFor(state, 0).volumes!.colonyBuys).toEqual({});
    expect(mine.bought[g.cultures]).toBeLessThan(50);
    expect(mine.paid).toBe(state.corps[0].tally!.paid[g.cultures]);
    expect(state.accounts[0].cash).toBe(cash - mine.paid);
    expect(aboard(ship, 'cultures') + inHands(state, 0, 'cultures')).toBe(mine.bought[g.cultures]);
    expect(Object.values(viewFor(state, 0).me.transfers)).toMatchObject([{ state: 'noDeal', deal: { side: 'buy' } }]);
    // With more money it goes on, and stops at exactly what was asked for.
    lend(state, 0, 700_000);
    until(state, () => !open(state), 3000);
    expect(mine.bought[g.cultures]).toBe(50);
    expect(told(state)).toMatchObject([{ good: g.cultures, n: 50, price: mine.paid }]);
    until(state, () => !inHands(state, 0, 'cultures'));
    expect(aboard(ship, 'cultures')).toBe(50);
  });

  it('do not pay twice when there is no room for what they bought', () => {
    const state = start();
    endow(state, { cultures: 60 });
    lend(state, 0, 700_000);
    const ship = dock(state);
    until(state, () => !!quotesOf(state, state.colony!).asks.cultures, 600);
    expect(deal(state, 0, 'buy', 'cultures', 20)).toMatchObject({ ok: true });
    // As soon as the first bots have some, every stack aboard is taken.
    until(state, () => inHands(state, 0, 'cultures') > 0);
    for (const part of ship.parts)
      if (part.store) {
        const n = put(part, g.iron, 100_000);
        state.ledger.start[g.iron] += n;
        countGift(state.corps[0], bag({ iron: n }));
      }
    for (let i = 0; i < 900; i++) {
      step(state);
      if (state.tick % 5 === 0) expect(clean(state)).toEqual([]);
    }
    const { bought } = dealingsOf(state, state.colony!, 0);
    expect(bought[g.cultures]).toBeLessThanOrEqual(20);
    const loose = state.piles.reduce((sum, p) => sum + (p.good === g.cultures ? p.n : 0), 0);
    expect(aboard(ship, 'cultures') + inHands(state, 0, 'cultures') + loose).toBe(bought[g.cultures]);
  });
});

describe('a deal that does not go as planned', () => {
  const busy = () => {
    const state = start();
    const ship = dock(state);
    stow(state, ship, 'stellium', 60);
    expect(deal(state, 0, 'sell', 'stellium', 60)).toMatchObject({ ok: true });
    until(state, () => inHands(state, 0, 'stellium') > 0 && state.corps[0].transfers[0].moved > 0);
    return { state, ship };
  };
  const all = (state: State) =>
    state.hulls.filter((h) => h.owner === 0).reduce((sum, h) => sum + aboard(h, 'stellium'), 0) + inHands(state, 0, 'stellium') + state.piles.reduce((sum, p) => sum + (p.good === g.stellium ? p.n : 0), 0) + dealingsOf(state, state.colony!, 0).sold[g.stellium];
  it('sells nothing more after it was cancelled, and what bots hold comes home', () => {
    const { state } = busy();
    const before = all(state);
    const { sold } = dealingsOf(state, state.colony!, 0);
    const [n, cash] = [sold[g.stellium], state.accounts[0].cash];
    expect(perform(state, 0, { type: 'cancelTransfer', transfer: state.corps[0].transfers[0].id })).toMatchObject({ ok: true });
    until(state, () => !inHands(state, 0, 'stellium'));
    expect([sold[g.stellium], state.accounts[0].cash]).toEqual([n, cash]);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(60);
    expect(viewFor(state, 0).volumes!.colonyBuys).toEqual({ stellium: n });
    expect(all(state)).toBe(before);
  });
  it('ends when the ship flies off, with every unit in one place', () => {
    const { state, ship } = busy();
    const before = all(state);
    Object.assign(ship, { y: ship.y + 400 * CELL });
    until(state, () => !open(state) && !inHands(state, 0, 'stellium'), 3000);
    expect(all(state)).toBe(before);
    const { sold, earned } = dealingsOf(state, state.colony!, 0);
    expect(told(state)).toMatchObject([{ good: g.stellium, n: sold[g.stellium], price: earned }]);
  });
  it('ends when the ship is shot to pieces, and what was paid before stays paid', () => {
    const { state, ship } = busy();
    const { sold, earned } = dealingsOf(state, state.colony!, 0);
    const [n, paid, cash] = [sold[g.stellium], earned, state.accounts[0].cash];
    expect(state.corps[0].bots.some((b) => b.at.on !== 'hull' && b.home === ship.id)).toBe(true);
    // Nobody can shoot there, so the test does it.
    for (const part of [...ship.parts]) if (ship.parts.includes(part)) hurt(state, ship, part, 1e6, { x: ship.x, y: ship.y }, 1);
    until(state, () => !state.hulls.includes(ship) && !open(state), 50);
    for (let i = 0; i < 300; i++) {
      step(state);
      if (state.tick % 5 === 0) expect(clean(state)).toEqual([]);
    }
    const after = dealingsOf(state, state.colony!, 0);
    expect(after.sold[g.stellium]).toBeGreaterThanOrEqual(n);
    expect(state.accounts[0].cash - cash).toBe(after.earned - paid);
  });
  it('goes on in the same way after a save in the middle', () => {
    const { state } = busy();
    let other = reopened(state);
    for (let i = 0; i < 400; i++) {
      step(state);
      step(other);
      if (i % 40 === 0) other = reopened(other);
    }
    expect(hashOf(other)).toBe(hashOf(state));
    expect(clean(other)).toEqual([]);
  });
  it('is refused away from the colony, for goods it does not trade, and for more than is aboard', () => {
    const state = start();
    expect(deal(state, 0, 'sell', 'stellium', 1)).toMatchObject({ ok: false, code: 'notAtColony' });
    const ship = dock(state);
    stow(state, ship, 'cultures', 2);
    expect(deal(state, 0, 'sell', 'cultures', 1)).toMatchObject({ ok: false, code: 'noTarget' });
    expect(deal(state, 0, 'buy', 'steel', 1)).toMatchObject({ ok: false, code: 'noTarget' });
    expect(deal(state, 0, 'sell', 'food', 5)).toMatchObject({ ok: false, code: 'noCargo' });
    // Nothing can be left there without a price, or taken from there.
    expect(perform(state, 0, { type: 'transfer', from: ship.id, to: 'depot', goods: { cultures: 1 } })).toMatchObject({ ok: false, code: 'noTarget' });
    expect(perform(state, 0, { type: 'transfer', from: 'depot', to: ship.id, goods: { cultures: 1 } })).toMatchObject({ ok: false, code: 'noTarget' });
    // Somebody else's ship.
    expect(perform(state, 1, { type: 'deal', ship: ship.id, side: 'sell', good: 'stellium', qty: 1, limit: null })).toMatchObject({ ok: false, code: 'noShip' });
    expect(state.corps.every((c) => !c.transfers.length)).toBe(true);
  });
});
