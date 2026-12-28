import { afterEach, describe, expect, it, vi } from 'vitest';
import { FABRICATED, GOOD_INFO, RECIPES, RECIPE_LIST, expand, playBy, units, type Good, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { goBy, indexOf } from '../../src/games/belt-foundry/core/bag';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { goodPage } from '../../src/games/belt-foundry/ui/goods';
import { former } from './former';

vi.setConfig({ testTimeout: 180_000 });
afterEach(() => playBy());

const match = (mode: 'warp' | 'colony', seed: number) => newMatch({ match: 'recipes', seed, mode, players: ['A', 'B'].map((name) => ({ name, human: false })) });
const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) step(state);
  return state;
};

describe('a motor and a battery', () => {
  const steps = () => (['motor', 'battery', 'exchanger', 'radar', 'core', 'nav'] as const).map((g) => GOOD_INFO[g].step);
  const values = () => (['motor', 'battery', 'exchanger', 'radar', 'core', 'nav'] as const).map((g) => GOOD_INFO[g].reference / 100);
  it('are made of three basic goods each, one step after them', () => {
    expect(RECIPES.motor).toEqual({ good: 'motor', inputs: { steel: 2, wire: 8, wafer: 2 }, output: 4, seconds: 12, tier: 2 });
    expect(RECIPES.battery).toEqual({ good: 'battery', inputs: { steel: 3, polymer: 4, coolant: 2 }, output: 4, seconds: 14, tier: 2 });
    expect(steps()).toEqual([2, 2, 3, 3, 4, 4]);
    expect(values()).toEqual([29, 25, 45, 80, 207, 246]);
  });

  it('are what they were in a match from before, with the same values', () => {
    playBy({});
    expect(RECIPES.motor).toEqual({ good: 'motor', inputs: { steel: 4, wire: 4, control: 2 }, output: 4, seconds: 12, tier: 2 });
    expect(RECIPES.battery).toEqual({ good: 'battery', inputs: { wire: 4, polymer: 4, wafer: 2, coolant: 2 }, output: 4, seconds: 14, tier: 2 });
    expect(steps()).toEqual([3, 2, 4, 4, 5, 5]);
    expect(values()).toEqual([40, 29, 52, 88, 218, 262]);
  });

  it('are the only two that changed', () => {
    const now = { ...RECIPES };
    playBy({});
    expect(FABRICATED.filter((g) => now[g] !== RECIPES[g])).toEqual(['motor', 'battery']);
  });

  it('come out of whole batches together', () => {
    const both: Stock = { motor: 4, battery: 4 };
    const said = () => {
      const { raw, batches } = expand(both);
      return { raw, ore: units(raw), batches: Object.values(batches).reduce((a, b) => a + b, 0) };
    };
    expect(said()).toEqual({ raw: { iron: 6, copper: 4, silica: 6, ice: 4, carbon: 8 }, ore: 28, batches: 7 });
    playBy({});
    expect(said()).toEqual({ raw: { iron: 6, copper: 8, silica: 6, ice: 4, carbon: 8 }, ore: 32, batches: 9 });
  });
});

describe('a match', () => {
  it('begins with the latest recipes and keeps the ones it began with', () => {
    for (const mode of ['warp', 'colony'] as const) {
      const [fresh, old] = [match(mode, 4), former(match(mode, 4))];
      expect(fresh.project.recipes).toBe(RECIPE_LIST);
      /** What the neutral factory puts into its motors, by what the match says was used up. */
      for (const [state, goods] of [[fresh, { steel: 2, wire: 8, wafer: 2, control: 0 }], [old, { steel: 4, wire: 4, wafer: 0, control: 2 }]] as const) {
        const firm = state.firms!.find((f) => f.makes.includes(indexOf.motor))!;
        const machine = () => firm.hull.parts.find((p) => p.fab?.good === indexOf.motor && p.fab.left)?.fab;
        for (let i = 0; i < 1200 && !machine(); i++) step(state);
        expect(machine()).toBeTruthy();
        const view = viewFor(state, 0);
        expect(view.project.recipes).toBe(state.project.recipes);
        // The page shows what this match puts into one.
        const page = goodPage(view, 'motor', 4);
        for (const [good, n] of Object.entries(goods) as [Good, number][]) expect(page.slice(page.indexOf('<h3>Recipe</h3>'), page.indexOf('<h3>Used to make</h3>')).includes(`${GOOD_INFO[good].name}`), mode + good).toBe(n > 0);
        expect(RECIPES.motor.inputs.control).toBe(goods.control || undefined);
        expect(problems(state)).toEqual([]);
      }
    }
  });

  it('goes the same way when one with other recipes takes turns with it', () => {
    for (const mode of ['warp', 'colony'] as const) {
      const alone = [run(match(mode, 6), 400), run(former(match(mode, 6)), 400)].map(hashOf);
      const pair = [match(mode, 6), former(match(mode, 6))];
      for (let i = 0; i < 400; i++) for (const state of pair) step(state);
      expect(pair.map(hashOf)).toEqual(alone);
      expect(alone[0]).not.toBe(alone[1]);
    }
  });

  it('goes on the same after the app was ended in the middle of play', async () => {
    for (const mode of ['warp', 'colony'] as const)
      for (const state of [match(mode, 3), former(match(mode, 3))]) {
        const store = new MemoryStore();
        const slot = { match: state.match, title: '', names: ['A', 'B'], mode: 'solo' as const, updated: 0, tick: 0, phase: 'playing' as const, devices: [null, null] };
        const game = new Authority(state, slot.names.map(() => ({ last: 0, receipts: [] })), slot, store);
        while (state.tick < 440) {
          game.tick();
          if (state.tick % 10 === 0) await game.flush();
        }
        // Some of it is only in the list of what came after the last full copy, and is played once more.
        expect((await store.load(state.match))!.journal.length).toBeGreaterThan(5);
        const { state: again } = await Authority.restore(store, state.match);
        expect(hashOf(again)).toBe(hashOf(state));
        expect(again.project.recipes).toBe(state.project.recipes);
        expect(hashOf(run(again, 200))).toBe(hashOf(run(state, 200)));
      }
  });

  it('is looked at with its own recipes, whatever was played last', () => {
    const [fresh, old] = [match('warp', 8), former(match('warp', 8))];
    viewFor(old, 0);
    expect(GOOD_INFO.motor.reference).toBe(4000);
    viewFor(fresh, 0);
    expect(GOOD_INFO.motor.reference).toBe(2900);
    goBy(old);
    expect(RECIPES.motor.inputs.control).toBe(2);
    match('warp', 9);
    expect(RECIPES.motor.inputs.control).toBeUndefined();
  });
});
