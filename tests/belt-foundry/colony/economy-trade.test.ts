import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOODS, RECIPES, type FabGood, type Good } from '../../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { MARKET } from '../../../src/games/belt-foundry/core/colony/market';
import { usual } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { runFreight } from '../../../src/games/belt-foundry/core/freight';
import { cancelOrder, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { runTraders } from '../../../src/games/belt-foundry/core/traders';
import { colonyMatch, reopened } from './fixture';
import { g } from './economy-hands';

vi.setConfig({ testTimeout: 240_000 });

/**
 * What the makers of a colony match do with parts: their price goes along with what the ingredients cost, and they want more of them
 * than they begin with. Everything is real orders with real money behind them.
 */
const PARTS = ['control', 'truss', 'motor', 'exchanger', 'battery', 'radar', 'powerAssembly'] as const satisfies readonly FabGood[];
const NOW = { follows: MARKET.follows, wants: MARKET.wants };
afterEach(() => void Object.assign(MARKET, NOW));

type Memory = { anchor: number[]; target: number[]; follows?: number };
const makersOf = (state: State) => state.accounts.filter((a) => a.kind === 'maker');
const memoryOf = (account: State['accounts'][number]) => account.memory as Memory;
const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    state.tick++;
    runFreight(state);
    runTraders(state);
  }
};
/** The exchanges alone, with a company that has far more money than anybody will ever have. */
const RICH = 1_000_000_00;
function exchanges(): State {
  const state = colonyMatch({ seats: 1 });
  state.accounts[0].cash += RICH;
  state.accounts[0].capacity = 100_000;
  state.ledger.cashIn += RICH;
  run(state, 200);
  return state;
}
const held = (state: State, good: number) => state.accounts[0].stock.reduce((n, here) => n + here[good], state.accounts[0].incoming);
const others = (state: State, good: number, side: 'asks' | 'bids') => state.books[good][side].filter((o) => o.owner !== 0);
function now(state: State, side: 'buy' | 'sell', good: number, qty: number, limit: number) {
  const placed = placeOrder(state, 0, { kind: 'limit', side, good, station: 0, qty, limit, stop: null, maxSpend: null });
  if (placed.ok) cancelOrder(state, 0, placed.order.id);
}
/** Buys whatever is offered, again and again, until nobody offers any more. */
function buyUp(state: State, good: number) {
  for (let idle = 0; idle < 12; idle++) {
    const asks = others(state, good, 'asks'),
      had = held(state, good);
    if (asks.length) now(state, 'buy', good, asks.reduce((n, o) => n + o.qty - o.filled, 0), asks.at(-1)!.limit!);
    if (held(state, good) > had) idle = 0;
    run(state, 10);
  }
}
function sellOut(state: State, good: number) {
  for (let idle = 0; idle < 60 && held(state, good); idle++) {
    const [best] = others(state, good, 'bids');
    const lies = state.accounts[0].stock[0][good];
    if (best && lies) now(state, 'sell', good, Math.min(lies, best.qty - best.filled), best.limit!);
    if (state.accounts[0].stock[0][good] < lies) idle = 0;
    run(state, 5);
  }
}
/** Cents for so many units at the prices of the moment. Null when there are not so many. */
function price(state: State, good: number, side: 'asks' | 'bids', n: number): number | null {
  let cash = 0;
  for (const o of state.books[good][side]) {
    const k = Math.min(n, o.qty - o.filled);
    cash += k * o.limit!;
    if (!(n -= k)) return cash;
  }
  return null;
}
it('pays for parts what goes into them, also when that has become dear', () => {
  const dear = (follows: number) => {
    MARKET.follows = follows;
    const state = exchanges();
    // Everybody builds with steel and wire, and pays twice as much for them.
    for (const maker of makersOf(state)) for (const good of [g.steel, g.wire]) memoryOf(maker).anchor[good] = usual(good) * 2;
    run(state, 120);
    return Object.fromEntries((['truss', 'motor', 'exchanger'] as const).map((good) => [good, price(state, g[good], 'bids', RECIPES[good].output)!]));
  };
  const before = dear(0),
    after = dear(NOW.follows);
  // Twice the price of steel is a third to a half more for what is mostly steel.
  for (const good of ['truss', 'motor', 'exchanger']) expect(after[good]).toBeGreaterThan(before[good] * 1.15);
});

it('never pays one company to buy parts and sell them back, also not after it has bought up what goes into them', () => {
  const start = exchanges();
  for (const name of PARTS) {
    const good = g[name];
    const inputs = Object.keys(RECIPES[name].inputs).map((input) => g[input as Good]);
    for (const first of [[], inputs]) {
      const state = reopened(start);
      const cash = state.accounts[0].cash;
      buyUp(state, good);
      expect(held(state, good), name).toBeGreaterThan(5);
      for (const input of first) buyUp(state, input);
      run(state, 200);
      sellOut(state, good);
      for (const input of first) sellOut(state, input);
      expect(state.accounts[0].cash, name).toBeLessThan(cash);
      expect(problems(state)).toEqual([]);
    }
  }
});

it('has the makers pay with their own money, and stop when it is gone', () => {
  const state = exchanges();
  const total = () => state.accounts.reduce((sum, a) => sum + a.cash, 0);
  const all = total(),
    had = makersOf(state).reduce((sum, a) => sum + a.cash, 0);
  // Far more parts than anybody will ever make.
  for (const name of PARTS) {
    state.accounts[0].stock[0][g[name]] += 400;
    state.ledger.arrived[g[name]] += 400;
    state.ledger.stations[0].brought[g[name]] += 400;
    sellOut(state, g[name]);
  }
  expect(total()).toBe(all);
  for (const maker of makersOf(state)) {
    expect(maker.cash).toBeGreaterThanOrEqual(0);
    expect(maker.cashHeld).toBeLessThanOrEqual(maker.cash);
  }
  // What they pay for one good is a part of what they have, so the first parts do not take all of it.
  expect(makersOf(state).reduce((sum, a) => sum + a.cash, 0)).toBeLessThan(had);
});

describe('in a whole match', () => {
  it('moves money and never makes any, and goes on the same after it was saved', () => {
    const state = colonyMatch({ seats: 4, humans: 0, seed: 3 });
    const total = (s: State) => s.accounts.reduce((sum, a) => sum + a.cash, 0);
    const all = total(state);
    let copy: State | null = null;
    for (let i = 1; i <= 7200; i++) {
      step(state);
      if (copy) step(copy);
      if (i === 6000) copy = reopened(state);
      if (i % 600) continue;
      expect(total(state)).toBe(all);
      expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
      expect(state.accounts.every((a) => a.cash >= 0)).toBe(true);
    }
    expect(hashOf(copy!)).toBe(hashOf(state));
  });

  it('is what it was before with the two numbers at nothing, and a warp race has neither', () => {
    Object.assign(MARKET, { follows: 0, wants: {} });
    for (const maker of makersOf(colonyMatch())) {
      expect(maker.memory).not.toHaveProperty('follows');
      const { target } = memoryOf(maker);
      expect(target).toEqual(GOODS.map((_, good) => maker.stock.reduce((n, here) => n + here[good], 0)));
    }
    Object.assign(MARKET, NOW);
    const race = newMatch({ match: 'race', seed: 5, players: [{ name: 'A', human: true }, { name: 'B', human: true }] });
    for (const maker of makersOf(race)) {
      expect(maker.memory).not.toHaveProperty('follows');
      expect(memoryOf(maker).target).toEqual(GOODS.map((_, good) => maker.stock.reduce((n, here) => n + here[good], 0)));
    }
  });
});
