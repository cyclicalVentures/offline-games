import { afterEach, describe, expect, it, vi } from 'vitest';
import { FULL, GOODS, fareOf } from '../../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { fareAfter, reserve } from '../../../src/games/belt-foundry/core/colony/economy/offers';
import { UPKEEP, runUpkeep, spare, wearing } from '../../../src/games/belt-foundry/core/colony/economy/upkeep';
import { ordersOf } from '../../../src/games/belt-foundry/core/market';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch, reopened } from './fixture';

vi.setConfig({ testTimeout: 120_000 });
const GAME = UPKEEP.budget;
afterEach(() => {
  UPKEEP.budget = GAME;
  UPKEEP.lived = false;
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
  it('are worn out only where somebody lives and works and where something grows, when that is asked for', () => {
    UPKEEP.budget = 400_00;
    UPKEEP.lived = true;
    const state = colonyMatch({ seats: 1 });
    const { town, station } = state.colony!;
    const here = { state, town, station };
    const food = state.accounts[town.account].stock[station];
    // Nobody lives there, and there is food enough for the farms to stand still.
    for (let i = 0; i < 1200; i++) step(state);
    expect(town.people).toBe(0);
    expect(wearing(here)).toBe(0);
    expect(town.upkeep).toMatchObject({ used: 0, missed: 0, spent: 0, purse: 0 });
    // Ten live there now, one of them too weak to work.
    town.people = 10;
    town.strength = 9000;
    expect(wearing(here)).toBe(9);
    // The farms run while food is short.
    const at = GOODS.indexOf('food');
    state.ledger.consumed[at] += food[at] - 10;
    state.ledger.stations[station].taken[at] += food[at] - 10;
    food[at] = 10;
    expect(wearing(here)).toBe(9 + town.farms);
  });
  it('never get money that the colony needs for food, water and the fares of those who may come soon', () => {
    UPKEEP.budget = 4000_00;
    UPKEEP.lived = true;
    const state = colonyMatch({ seats: 1, minutes: 50 });
    const { town, station } = state.colony!;
    const account = state.accounts[town.account];
    const here = { state, town, station };
    for (let i = 0; i < 6600; i++) step(state);
    town.people = 12;
    const least = () => reserve(town) + UPKEEP.guests * fareOf(fareAfter(here, 0), FULL, FULL);
    expect(spare(here)).toBeGreaterThan(0);
    expect(spare(here)).toBeLessThanOrEqual(account.cash - least());
    // It has only a little more than that: it buys and bids for no more than the little.
    account.cash = least() + 200_00;
    const little = spare(here);
    expect(little).toBeLessThan(account.cash);
    const has = account.cash;
    const bids = () => has - account.cash + [...ordersOf(state, town.account)].reduce((sum, o) => sum + o.qty * o.limit!, 0);
    state.tick = Math.ceil(state.tick / UPKEEP.every) * UPKEEP.every;
    runUpkeep(here);
    expect(bids()).toBeGreaterThan(0);
    expect(bids()).toBeLessThanOrEqual(little);
    // And with less than that it asks for nothing.
    account.cash = 3000_00;
    state.tick += UPKEEP.every;
    runUpkeep(here);
    expect(spare(here)).toBe(0);
    expect(account.cash).toBe(3000_00);
    expect([...ordersOf(state, town.account)]).toEqual([]);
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
