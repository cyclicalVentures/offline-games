import { describe, expect, it, vi } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { SHELF, indexOf } from '../../../src/games/belt-foundry/core/bag';
import { cargoOf } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { Hull, Part, State } from '../../../src/games/belt-foundry/core/state';
import { MODULES, type ModuleType, type OwnShipView } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { along, serve, shipAt } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });
const { food: FOOD, water: WATER } = indexOf;
const room = (hull: Hull, type: ModuleType) => hull.parts.find((p) => p.type === type)!;
const module = (state: State, hull: Hull, part: Part) => (viewFor(state, hull.owner).ships[hull.id] as OwnShipView).modules[part.id];
const FARM = along(['command', 'quarters', 'reactor', 'greenhouse', 'smallStorage', 'smallStorage']);
/** Full stores of energy all the time, so that only the greenhouse is on trial. */
const power = (state: State, part: Part) => {
  state.ledger.energyMade += MODULES.greenhouse.energy!.store - part.energy;
  part.energy = MODULES.greenhouse.energy!.store;
};

describe('a greenhouse', () => {
  it('grows 4 food a minute out of 2 water, and stops when its shelf is full', () => {
    const state = colonyMatch();
    // Nobody aboard carries anything away.
    const hull = shipAt(state, 0, along(['command', 'greenhouse', 'smallStorage']));
    const farm = room(hull, 'greenhouse');
    serve(state, hull);
    let first = 0,
      used = 0;
    for (let i = 1; i <= 600; i++) {
      power(state, farm);
      step(state);
      used += MODULES.greenhouse.energy!.store - farm.energy;
      if (!first && farm.output![FOOD]) first = i;
      if (i % 50 === 0) expect(problems(state)).toEqual([]);
    }
    expect(first).toBe(150);
    expect(farm.output![FOOD]).toBe(SHELF.greenhouse![FOOD]);
    // Two units took one barrel. Nothing grows and nothing is used once the shelf is full.
    expect([farm.input![WATER], farm.room!.opened, farm.room!.grown]).toEqual([0, 0, 0]);
    expect(used).toBe(MODULES.greenhouse.energy!.use * 30);
    expect(module(state, hull, farm).status.blockers.map((b) => b.code)).toContain('outputFull');
    expect(module(state, hull, farm).output).toEqual({ food: 2 });
    expect(tallyProblems(state)).toEqual([]);
  });

  it('waits for water and for energy, and keeps what it has grown', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, along(['command', 'greenhouse', 'smallStorage']));
    const farm = room(hull, 'greenhouse');
    pass(state, 50);
    expect(farm.room).toMatchObject({ opened: 0, grown: 0 });
    serve(state, hull);
    state.ledger.energyLost += farm.energy;
    farm.energy = 0;
    pass(state, 50);
    expect(farm.input![WATER]).toBe(1);
    power(state, farm);
    pass(state, 50);
    const { grown } = farm.room!;
    expect(grown).toBe(20_000);
    expect(perform(state, 0, { type: 'setActive', ship: hull.id, module: farm.id, on: false }).ok).toBe(true);
    pass(state, 100);
    expect(farm.room!.grown).toBe(grown);
  });

  it('is watered and harvested by bots, minute after minute', () => {
    const state = colonyMatch();
    // Nobody else drinks.
    state.colony!.town.people = 0;
    const hull = shipAt(state, 0, FARM, { water: 20 });
    const farm = room(hull, 'greenhouse');
    pass(state, 300);
    const [had, used] = [state.ledger.produced[FOOD], state.ledger.consumed[WATER]];
    pass(state, 3000);
    const food = state.ledger.produced[FOOD] - had,
      water = state.ledger.consumed[WATER] - used;
    // Five minutes at most make 20. Bots lose little of that.
    expect(food).toBeGreaterThanOrEqual(18);
    expect(food).toBeLessThanOrEqual(20);
    expect(Math.abs(food - 2 * water)).toBeLessThanOrEqual(2);
    expect(cargoOf(hull)[FOOD]).toBeGreaterThanOrEqual(state.ledger.produced[FOOD] - 4);
    expect(module(state, hull, farm).status.state).not.toBe('off');
    expect(state.corps[0].tally!.made[FOOD]).toBe(state.ledger.produced[FOOD]);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('feeds a cafeteria without a way through a storage room, and goes on the same after a save', () => {
    const state = colonyMatch();
    // The only storage room takes nothing but water.
    const hull = shipAt(state, 0, along(['command', 'quarters', 'reactor', 'greenhouse', 'cafeteria', 'smallStorage']), { water: 20 });
    expect(perform(state, 0, { type: 'setStorage', ship: hull.id, module: room(hull, 'smallStorage').id, allow: ['water'] }).ok).toBe(true);
    let copy = reopened(state);
    for (let i = 0; i < 20; i++) {
      pass(state, 97, 97);
      pass(copy, 97, 97);
      copy = reopened(copy);
    }
    expect(reopened(copy)).toEqual(reopened(state));
    expect(room(hull, 'cafeteria').input![FOOD]).toBeGreaterThan(5);
    // What is in the bin of a room for people is not free to take.
    expect(state.corps[0].bots.every((b) => !(b.job?.from && 'part' in b.job.from && b.job.from.part === room(hull, 'cafeteria').id))).toBe(true);
  });
});
