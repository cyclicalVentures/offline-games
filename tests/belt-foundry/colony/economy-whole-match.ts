import { expect, it, vi } from 'vitest';
import { MINUTE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { extend } from '../../../src/games/belt-foundry/core/colony/clock';
import { townView } from '../../../src/games/belt-foundry/core/colony/town';
import { busy, cashIn, match, wrong } from './economy-hands';

vi.setConfig({ testTimeout: 120_000 });

/** Each length has a file of its own, so that they run side by side. */
export function wholeMatch(minutes: 30 | 40 | 50) {
  it(`of ${minutes} minutes and 20 more keeps every cent and every unit`, () => {
    const state = match(4, minutes);
    const all = cashIn(state);
    const check = () => {
      expect(wrong(state)).toEqual([]);
      expect(cashIn(state)).toBe(all);
      for (const account of state.accounts) {
        expect(account.cash).toBeGreaterThanOrEqual(0);
        for (const here of account.stock) for (const n of here) expect(n).toBeGreaterThanOrEqual(0);
      }
    };
    for (let at = 5; at <= minutes; at += 5) {
      busy(state, at * MINUTE);
      check();
    }
    const before = structuredClone(state.colony!.town);
    const cash = state.accounts.map((a) => a.cash);
    // Twenty minutes more: nothing changes but the clock.
    state.result = { tick: state.tick, winners: [0], reason: 'cash' };
    extend(state, state.colony!);
    expect(state.colony!.town).toEqual(before);
    expect(state.accounts.map((a) => a.cash)).toEqual(cash);
    expect(state.colony!.clock).toMatchObject({ minutes, ends: (minutes + 20) * MINUTE, extended: [minutes * MINUTE] });
    busy(state, (minutes + 20) * MINUTE);
    check();
    const { town } = state.colony!;
    expect(town.people).toBeGreaterThan(20);
    expect(town.dealings.reduce((sum, d) => sum + d.earned, 0)).toBeGreaterThan(0);
    expect(townView(state, state.colony!)).toMatchObject({ population: town.people, homes: town.homes });
  });
}
