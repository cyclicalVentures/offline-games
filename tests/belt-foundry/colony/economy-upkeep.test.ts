import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { UPKEEP } from '../../../src/games/belt-foundry/core/colony/economy/upkeep';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch, reopened } from './fixture';

vi.setConfig({ testTimeout: 120_000 });
const GAME = UPKEEP.budget;
afterEach(() => {
  UPKEEP.budget = GAME;
});
const all = (state: State) => state.accounts.reduce((sum, a) => sum + a.cash, 0);

describe('parts for homes and farms', () => {
  it('are paid out of the treasury, brought by freighter and used up, and no cent or unit comes from nowhere', () => {
    UPKEEP.budget = 400_00;
    const state = colonyMatch({ seats: 2, humans: 0, seed: 3 });
    const { town, station } = state.colony!;
    const cash = all(state);
    const treasury = state.accounts[town.account].cash;
    let copy: State | null = null;
    let onTheWay = 0;
    for (let i = 1; i <= 6000; i++) {
      step(state);
      if (copy) step(copy);
      if (i === 3000) copy = reopened(state);
      for (const trip of state.freight.trips) if (trip.to === station && !trip.landed) onTheWay++;
      if (i % 200) continue;
      expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
      expect(all(state)).toBe(cash);
    }
    expect(hashOf(copy!)).toBe(hashOf(state));
    const { used, spent } = town.upkeep!;
    expect(used).toBeGreaterThan(20);
    expect(onTheWay).toBeGreaterThan(0);
    // Nobody but companies, traders and factories was paid, and never more than it may spend.
    expect(treasury - state.accounts[town.account].cash).toBeGreaterThanOrEqual(spent);
    expect(spent).toBeGreaterThan(0);
    expect(spent).toBeLessThanOrEqual(UPKEEP.budget * 10);
  });
  it('are not bought with money that the colony does not have', () => {
    UPKEEP.budget = 400_00;
    const state = colonyMatch({ seats: 1 });
    const account = state.accounts[state.colony!.town.account];
    // All of it but a little goes to somebody else.
    state.accounts[0].cash += account.cash - 60_00;
    account.cash = 60_00;
    for (let i = 0; i < 3000; i++) {
      step(state);
      expect(account.cash).toBeGreaterThanOrEqual(0);
      expect(account.cashHeld).toBeLessThanOrEqual(account.cash);
    }
    expect(problems(state)).toEqual([]);
  });
  it('are nothing that the game has yet, nor a warp race ever', () => {
    expect(GAME).toBe(0);
    const state = colonyMatch({ seats: 1 });
    for (let i = 0; i < 100; i++) step(state);
    expect(state.colony!.town).not.toHaveProperty('upkeep');
  });
  it('leave a warp race as it was', () => {
    const race = () => {
      const state = newMatch({ match: 'race', seed: 5, players: [{ name: 'A', human: false }, { name: 'B', human: false }] });
      for (let i = 0; i < 1500; i++) step(state);
      return hashOf(state);
    };
    const before = race();
    UPKEEP.budget = 400_00;
    expect(race()).toBe(before);
  });
});
