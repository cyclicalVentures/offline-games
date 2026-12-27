import { describe, expect, it, vi } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../../src/games/belt-foundry/core/bag';
import { quotesOf } from '../../../src/games/belt-foundry/core/colony/town';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { FULL, fareOf } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass } from './fixture';
import { EXPRESS, park, serve, shipAt, waiting } from './people-ships';

/** Passengers who really came aboard, lived there and walked into the colony, in place of made-up arrivals. */

vi.setConfig({ testTimeout: 60_000 });

const MIN = 600;
/** A ship with four people at the colony, a minute after it began to take them. */
function arrived(cargo = {}) {
  const state = colonyMatch();
  const ship = shipAt(state, 0, EXPRESS, { water: 10, ...cargo });
  serve(state, ship);
  const people = waiting(state, 4);
  pass(state, 5);
  expect(perform(state, 0, { type: 'board', ship: ship.id, count: 4 })).toMatchObject({ ok: true });
  pass(state, 250, 10);
  expect(people.every((p) => p.at.on === 'hull')).toBe(true);
  park(state, ship, state.colony!.station);
  // The trip itself takes no time here, and nobody gets older on it.
  state.tick = 11 * MIN;
  for (const p of people) p.due = state.tick;
  for (const bot of state.corps.flatMap((c) => c.bots)) bot.due = Math.max(bot.due, state.tick);
  pass(state, 320, 10);
  serve(state, ship);
  return { state, ship, people };
}
const clean = (state: State) => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);

describe('real passengers', () => {
  it('are paid for by how they really are, out of the money of the colony, while bots of the same ship sell', () => {
    const { state, ship, people } = arrived({ wafer: 10 });
    const { town } = state.colony!;
    expect(town.plan!.coming).toBe(4);
    const cash = state.accounts[0].cash,
      treasury = state.accounts[town.account].cash,
      others = state.accounts.map((a) => a.cash);
    const [[first]] = quotesOf(state, state.colony!).fares;
    expect(perform(state, 0, { type: 'disembark', ship: ship.id, people: null, least: null })).toMatchObject({ ok: true });
    expect(perform(state, 0, { type: 'deal', ship: ship.id, side: 'sell', good: 'wafer', qty: 10, limit: null })).toMatchObject({ ok: true });
    const tally = state.colony!.people.tallies[0];
    // Everybody is as well as at the moment in which they were paid for.
    const due: number[] = [];
    let got = 0;
    for (let i = 0; i < 400 && tally.delivered < 4; i++) {
      const before = tally.fares;
      pass(state, 1, 10);
      if (tally.fares > before) due.push((tally.fares - before) / (tally.delivered - got));
      got = tally.delivered;
    }
    // One lived there before.
    expect([tally.delivered, tally.dead, town.people]).toEqual([4, 0, 5]);
    for (const each of due) {
      expect(each).toBeLessThanOrEqual(fareOf(first, FULL, FULL));
      expect(each).toBeGreaterThan(0);
    }
    for (const p of people) expect(p).toMatchObject({ at: { on: 'colony' }, owner: null, berth: null });
    pass(state, 600, 10);
    const { earned, sold } = town.dealings[0];
    expect(sold[g.wafer]).toBe(10);
    expect(town.fares[0]).toBe(tally.fares);
    // Fares and sales are all that the company got, and all that the colony paid.
    expect(state.accounts[0].cash - cash).toBe(tally.fares + earned);
    expect(treasury - state.accounts[town.account].cash).toBe(tally.fares + earned);
    expect(state.accounts[1].cash).toBe(others[1]);
    expect(town.plan!.coming).toBe(0);
    clean(state);
  });

  it('come back aboard when their company wants more than the colony pays, and nobody has paid anything', () => {
    const { state, ship, people } = arrived();
    const { town } = state.colony!;
    const cash = state.accounts[0].cash;
    expect(perform(state, 0, { type: 'disembark', ship: ship.id, people: null, least: 9_000_000 })).toMatchObject({ ok: true });
    pass(state, 400, 10);
    expect(people.map((p) => p.at.on)).toEqual(['hull', 'hull', 'hull', 'hull']);
    expect(state.accounts[0].cash).toBe(cash);
    expect([town.people, town.fares[0], state.colony!.people.tallies[0].delivered]).toEqual([1, 0, 0]);
    // The colony still sees that they are near.
    expect(town.plan!.coming).toBe(4);
    clean(state);
  });
});
