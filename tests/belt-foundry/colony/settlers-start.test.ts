import { describe, expect, it } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { OPENING } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { settleArrivals, townView } from '../../../src/games/belt-foundry/core/colony/town';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { CELL, FULL, distance } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';

const cells = (state: State) => Math.round(distance(0, 0, state.world.stations.at(-1)!.x, state.world.stations.at(-1)!.y) / CELL);

describe('the first settler', () => {
  it('lives there when a match begins, for no fare and for no company', () => {
    const state = colonyMatch({ seed: 4 });
    const colony = state.colony!;
    expect(colony.town.people).toBe(1);
    expect(viewFor(state, 0).colony!.town).toMatchObject({ population: 1, healthy: 1, wanted: 0 });
    expect(Object.values(townView(state, colony).brought).every((n) => n === 0)).toBe(true);
    expect(colony.people.tallies.every((t) => t.delivered === 0 && t.fares === 0)).toBe(true);
    expect(state.accounts[colony.town.account].cash).toBe(5_000_000);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });
  it('eats and drinks out of the store and is still well after ten minutes without anybody', () => {
    const state = colonyMatch({ seed: 4 });
    const { town, station } = state.colony!;
    const has = () => state.accounts[town.account].stock[station];
    const [food, water] = [viewFor(state, 0).colony!.town.stock.food!, viewFor(state, 0).colony!.town.stock.water!];
    pass(state, 6000, 600);
    const now = viewFor(state, 0).colony!.town;
    expect(town).toMatchObject({ people: 1, strength: 10_000 });
    // One unit of food and half a barrel a minute. No farm runs for one person as long as there is food for an hour.
    expect(food - now.stock.food!).toBe(10);
    expect(water - now.stock.water!).toBeLessThanOrEqual(6);
    expect(has().every((n) => n >= 0)).toBe(true);
  }, 60_000);
  it('is counted with everybody who comes', () => {
    const state = colonyMatch({ seed: 4 });
    const colony = state.colony!;
    pass(state, 12 * 600, 600);
    settleArrivals(state, colony, [0, 1, 0].map((seat, person) => ({ seat, person, health: FULL, happiness: FULL / 2, least: null })));
    expect(colony.town.people).toBe(4);
  }, 60_000);
  it('is not in the first flight, where the player brings the first ones', () => {
    const state = newMatch({ match: 'lesson', seed: 1, mode: 'colony', practice: true, players: [{ name: 'A', human: true }] });
    expect(state.colony!.town.people).toBe(0);
    expect(cells(state)).toBe(900);
    expect(state.world.reach).toBeUndefined();
  });
  it('does not come to a match that was begun before', () => {
    // How a match of 0.22.2 begins: nobody there, and the longer way.
    const state = colonyMatch({ seed: 4 });
    const at = state.world.stations.at(-1)!;
    Object.assign(at, { x: at.x * 2, y: at.y * 2 });
    state.world.reach = 6800 * CELL;
    state.colony!.town.people = 0;
    const old = reopened(state);
    for (let i = 0; i < 700; i++) step(old);
    expect(old.colony!.town.people).toBe(0);
    expect(cells(old)).toBe(6000);
    expect(old.world.reach).toBe(6800 * CELL);
    expect(problems(old)).toEqual([]);
  });
  it('is one number in one place', () => {
    expect(OPENING.people).toBe(1);
  });
});
