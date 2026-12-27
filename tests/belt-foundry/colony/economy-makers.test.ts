import { expect, it, vi } from 'vitest';
import { GOODS, type Good } from '../../../src/games/belt-foundry/shared';
import { hashOf } from '../../../src/games/belt-foundry/core/audit';
import { MARKET } from '../../../src/games/belt-foundry/core/colony/market';
import { usual } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { runFreight } from '../../../src/games/belt-foundry/core/freight';
import { cancelOrder, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { runTraders } from '../../../src/games/belt-foundry/core/traders';
import { g, match, wrong } from './economy-hands';

vi.setConfig({ testTimeout: 120_000 });

/** The exchanges of a colony match, and companies with far more money than anybody will ever have. */
const RICH = 1_000_000_00;
const HOME = 0;
function exchanges(): State {
  const state = match(2);
  for (const seat of [0, 1]) {
    state.accounts[seat].cash += RICH;
    state.ledger.cashIn += RICH;
  }
  run(state, 200);
  return state;
}
/** Only the exchanges and the freighters between them run. Nothing else has a part in this. */
const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    state.tick++;
    runFreight(state);
    runTraders(state);
  }
};
const held = (state: State, seat: number, good: number) => state.accounts[seat].stock.reduce((n, here) => n + here[good], 0);
const cash = (state: State) => state.accounts[0].cash + state.accounts[1].cash;
/** Takes what is there at once, and leaves nothing in the book. */
function now(state: State, seat: number, side: 'buy' | 'sell', good: number, qty: number, limit: number) {
  const placed = placeOrder(state, seat, { kind: 'limit', side, good, station: HOME, qty, limit, stop: null, maxSpend: null });
  if (placed.ok) cancelOrder(state, seat, placed.order.id);
}
const offered = (state: State, good: number, side: 'asks' | 'bids') => state.books[good][side].filter((o) => o.owner > 1).reduce((n, o) => n + o.qty - o.filled, 0);
/** Buys until it has so many or nobody offers any more. */
function buyUp(state: State, seat: number, good: number, most: number) {
  const has = () => held(state, seat, good) + state.accounts[seat].incoming;
  for (let idle = 0; idle < 12 && has() < most; idle++) {
    const there = offered(state, good, 'asks'),
      had = has();
    if (there) now(state, seat, 'buy', good, Math.min(there, most - had), usual(good) * 20);
    if (has() > had) idle = 0;
    run(state, 10);
  }
}
/** Sells to the best bid, again and again, until all is gone or nobody wants any more. */
function sellOut(state: State, seat: number, good: number, least = 0) {
  for (let idle = 0; idle < 40 && held(state, seat, good) > least; idle++) {
    const [best] = state.books[good].bids.filter((o) => o.owner > 1);
    const lies = state.accounts[seat].stock[HOME][good];
    if (best && lies) now(state, seat, 'sell', good, Math.min(lies, best.qty - best.filled, held(state, seat, good) - least), best.limit!);
    if (state.accounts[seat].stock[HOME][good] < lies) idle = 0;
    run(state, 5);
  }
}

const COLONY_GOODS = ['food', 'water', 'ice', 'cultures', 'lattice'] as const satisfies readonly Good[];
it.each(COLONY_GOODS)('never pays anybody to buy %s and sell it straight back', (name) => {
  const good = g[name];
  const start = exchanges();
  const copy = () => JSON.parse(JSON.stringify(start)) as State;

  // Everything at once.
  let state = copy();
  let before = cash(state);
  buyUp(state, 0, good, Infinity);
  const all = held(state, 0, good) + state.accounts[0].incoming;
  expect(all).toBeGreaterThan(30);
  sellOut(state, 0, good);
  expect(cash(state)).toBeLessThan(before);
  expect(wrong(state)).toEqual([]);

  // In parts, with time for the makers in between, and back in parts.
  state = copy();
  before = cash(state);
  for (let part = 1; part <= 3; part++) {
    buyUp(state, 0, good, Math.floor((all * part) / 3));
    run(state, 150);
  }
  for (let part = 2; part >= 0; part--) {
    sellOut(state, 0, good, Math.floor((all * part) / 4));
    run(state, 100);
  }
  expect(cash(state)).toBeLessThan(before);

  // Two companies together: one buys half, then they sell each other a few again and again for far too much, for everybody to see.
  state = copy();
  before = cash(state);
  buyUp(state, 0, good, Math.floor(all / 2));
  run(state, 300);
  for (let round = 0; round < 15; round++) {
    const price = usual(good) * 5;
    const seller = held(state, 0, good) ? 0 : 1;
    const placed = placeOrder(state, seller, { kind: 'limit', side: 'sell', good, station: HOME, qty: 4, limit: price, stop: null, maxSpend: null });
    // Whatever the makers ask less for goes to the second company first.
    if (placed.ok) now(state, 1 - seller, 'buy', good, 4 + (round ? 0 : offered(state, good, 'asks')), price);
    if (placed.ok) cancelOrder(state, seller, placed.order.id);
    run(state, 12);
  }
  sellOut(state, 0, good);
  sellOut(state, 1, good);
  expect(cash(state)).toBeLessThan(before);
  expect(wrong(state)).toEqual([]);
});

it('makes the last food and water dear, and the first cheap', () => {
  const price = (bought: number) => {
    const state = exchanges();
    buyUp(state, 0, g.food, bought);
    return (cash(exchanges()) - cash(state)) / 100;
  };
  const [some, half, all] = [60, 120, 240].map(price);
  expect(some).toBeLessThan(60 * 6);
  expect(half).toBeLessThan(120 * 7);
  expect(all).toBeGreaterThan(240 * 8.5);
});

it('goes on the same after it was saved while somebody buys, and has no such prices in a warp race', () => {
  let state = exchanges();
  const plain = JSON.parse(JSON.stringify(state)) as State;
  for (const good of [g.food, g.ice, g.lattice])
    for (const s of [state, plain]) now(s, 0, 'buy', good, Math.floor(offered(s, good, 'asks') / 2), usual(good) * 4);
  run(state, 1);
  run(plain, 1);
  state = JSON.parse(JSON.stringify(state)) as State;
  for (const s of [state, plain]) {
    run(s, 120);
    now(s, 1, 'buy', g.food, 50, usual(g.food) * 4);
    run(s, 200);
  }
  expect(hashOf(state)).toBe(hashOf(plain));
  const makers = (s: State) => s.accounts.filter((a) => a.kind === 'maker').map((a) => (a.memory as { steep?: Record<number, number> }).steep);
  for (const steep of makers(state)) expect(steep).toEqual(Object.fromEntries(Object.entries(MARKET.steep).map(([name, k]) => [GOODS.indexOf(name as Good), k])));
  const race = newMatch({ match: 'race', seed: 5, players: [{ name: 'A', human: true }, { name: 'B', human: true }] });
  for (const steep of makers(race)) expect(steep).toBeUndefined();
  expect(JSON.stringify(race)).not.toContain('steep');
});
