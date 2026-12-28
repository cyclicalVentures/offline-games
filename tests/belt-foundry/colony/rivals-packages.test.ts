import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { OPTIONS, bundle, optionBy, planOf, shipOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import { layOut } from '../../../src/games/belt-foundry/core/rivals/colony/shapes';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { foundBy, isFound, isGuard } from '../../../src/games/belt-foundry/core/rivals/colony/packages';
import { step } from '../../../src/games/belt-foundry/core/step';
import { COLONY_STARTER, inspect } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, reopened } from './fixture';

vi.setConfig({ testTimeout: 60_000 });

/** Rooms that rivals of a colony find places for by themselves, beside the steps of their plan. */

const grown = (steps: readonly string[]) => bundle(steps, new Set());

describe('packages of rooms', () => {
  it('are found again by their name, and other names are no package', () => {
    const [name] = layOut(COLONY_STARTER.modules, ['drill'])!.slice(-1);
    expect(isFound(name)).toBe(true);
    expect(planOf([name]).at(-1)!.modules).toEqual(foundBy(name)!.modules);
    expect(foundBy('@nothing:1,2,0')).toBeNull();
    expect(foundBy('@drill:1,2')).toBeNull();
    expect(foundBy('second drill')).toBeNull();
    // A name that this version does not know is left out, as it always was.
    expect(planOf(['more bunks', 'gone', '@drill:1']).map((s) => s.name)).toEqual(['the first ship', 'more bunks']);
    expect(isGuard('a gun') && isGuard('@cannon:1,2,0') && !isGuard(name)).toBe(true);
  });
  it('do not change the plan of a ship without them', () => {
    for (const o of OPTIONS) {
      const names = grown([o.name]);
      expect(planOf(names).map((s) => s.name)).toEqual(['the first ship', ...names]);
      expect(inspect(shipOf(names)).buildable, o.name).toBe(true);
      expect(optionBy(o.name)).toBe(o);
    }
  });
});

describe('a package in a match', () => {
  it('is bought at the exchange, carried and built like any other room, and a save in the middle changes nothing', () => {
    const state = colonyMatch({ seed: 5, minutes: 30, humans: 0, seats: 1 });
    while (state.tick < 600) step(state);
    const { colony, ship } = state.corps[0].mind as ColonyMind;
    // The money comes from the colony, so that no cent appears from nowhere.
    state.accounts[0].cash += 300_000;
    state.accounts[state.colony!.town.account].cash -= 300_000;
    const chosen = grown(['second drill']).filter((n) => !colony.chosen.includes(n));
    const all = [...colony.chosen, ...chosen];
    const more = layOut(shipOf(all), ['bigDrill'])!;
    colony.chosen.push(...chosen, ...more);
    colony.since = state.tick;
    const has = () => state.hulls.find((h) => h.id === ship)!.parts.some((p) => p.type === 'bigDrill');
    let twin: ReturnType<typeof reopened> | null = null;
    while (state.tick < 6000 && !has()) {
      step(state);
      if (state.tick === 1200) twin = reopened(state);
      else if (twin) step(twin);
      // No unit and no cent appears from nowhere.
      if (state.tick % 100 === 0) expect(problems(state)).toEqual([]);
    }
    expect(has()).toBe(true);
    expect(hashOf(twin!)).toBe(hashOf(state));
  });
});
