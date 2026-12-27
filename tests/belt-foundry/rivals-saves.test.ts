import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { begin, playedAlong } from './lab/saves';

vi.setConfig({ testTimeout: 3_000_000 });

describe('a match of rivals that is closed and opened again in the middle of things', () => {
  it('ends exactly like one without a break, with two new ones', async () => {
    const { differs, winners, saves, memory } = await playedAlong('nn', 10062);
    expect(differs).toBeNull();
    expect(winners).toHaveLength(1);
    for (const moment of ['on the way somewhere', 'a batch half made', 'at the depot', 'no order left', 'an order waits']) expect(saves[moment] ?? 0, moment).toBeGreaterThan(2);
    // The memory of each one stays small enough to be sent and stored all the time.
    expect(memory).toBeLessThan(6000);
  });
  it('ends exactly like one without a break, with one that began in 0.15.0 against a new one', async () => {
    const { differs, winners, saves } = await playedAlong('nr', 10063);
    expect(differs).toBeNull();
    expect(winners).toHaveLength(1);
    for (const moment of ['in a fight', 'shots in the air', 'on the way home', 'rooms planned', 'no order left', 'an order waits']) expect(saves[moment] ?? 0, moment).toBeGreaterThan(0);
  });
  it('ends exactly like one without a break, with four of both kinds', async () => {
    const { differs, winners, saves } = await playedAlong('nnrn', 10061);
    expect(differs).toBeNull();
    expect(winners).toHaveLength(1);
    expect(saves['on the way somewhere']).toBeGreaterThan(4);
  });
});

describe('a match that began with the rivals of 0.15.0', () => {
  /**
   * Recorded with the original hulls and rival minds under directional flight. Both ships
   * must turn to brake. Count every memory in the match, leaving out the end-of-match
   * totals and the sign of what bots last went by.
   */
  const played = (state: State) =>
    hashOf({
      ...state,
      corps: state.corps.map(({ tally: _, ...corp }) => corp),
      hulls: state.hulls.map(({ seen: _, ...hull }) => hull),
    });
  it.each([
    [42, 39068, '9947df79c777ee82', '6dd72313f4c421a6'],
    [7, 37768, '32c52cc072d661bd', '3af93273e7d36695'],
  ])('goes on with them as without the new ones, seed %i', (seed, end, half, last) => {
    const state = begin('rr', seed);
    for (const hull of state.hulls) {
      expect(hull.parts.filter((p) => p.type === 'storage')).toHaveLength(1);
      expect(hull.parts.filter((p) => p.type === 'thruster').map((p) => p.rot)).toEqual([2, 2]);
    }
    expect(problems(state)).toEqual([]);
    while (state.tick < 12_000) step(state);
    expect(played(state)).toBe(half);
    // They stay what they are. Nobody gets a new kind of memory on the way.
    expect(state.corps.every(({ mind }) => !('brain' in (mind as object)))).toBe(true);
    while (!state.result && state.tick < end + 1000) step(state);
    expect([state.tick, state.result?.winners.length, played(state)]).toEqual([end, 1, last]);
    expect(problems(state)).toEqual([]);
  });
});
