import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { step } from '../../src/games/belt-foundry/core/step';
import { begin, playedAlong } from './lab/saves';

vi.setConfig({ testTimeout: 3_000_000 });

describe('a match of rivals that is closed and opened again in the middle of things', () => {
  it('ends exactly like one without a break, with two new ones', async () => {
    const { differs, winners, saves, memory } = await playedAlong('nn', 10061);
    expect(differs).toBeNull();
    expect(winners).toHaveLength(1);
    for (const moment of ['on the way somewhere', 'a batch half made', 'at the depot', 'no order left', 'an order waits']) expect(saves[moment] ?? 0, moment).toBeGreaterThan(2);
    // The memory of each one stays small enough to be sent and stored all the time.
    expect(memory).toBeLessThan(6000);
  });
  it('ends exactly like one without a break, with one that began in 0.15.0 against a new one', async () => {
    const { differs, winners, saves } = await playedAlong('nr', 10062);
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
   * Played with nothing of the new rivals in the tree, 0.15.3 (f0ad3b9) with 13b7d8d, and written down: the whole match,
   * every memory in it, as one number. The second one, without a shot, is the same in 0.15.0, e37830b. The first has
   * fights, and since then bots mend ships that were cut in two and do not wait in a fight.
   */
  it.each([
    [42, 26078, 'f8bb0f64e2ab91a3', 'b6cf6ab910b6f4dc'],
    [7, 23304, '367799ed429e6513', '55fd58bac74d89b2'],
  ])('goes on with them as it would have there, seed %i', (seed, end, half, last) => {
    const state = begin('rr', seed);
    while (state.tick < 12_000) step(state);
    expect(hashOf(state)).toBe(half);
    // They stay what they are. Nobody gets a new kind of memory on the way.
    expect(state.corps.every(({ mind }) => !('brain' in (mind as object)))).toBe(true);
    while (!state.result && state.tick < end + 1000) step(state);
    expect([state.tick, state.result?.winners.length, hashOf(state)]).toEqual([end, 1, last]);
    expect(problems(state)).toEqual([]);
  });
});
