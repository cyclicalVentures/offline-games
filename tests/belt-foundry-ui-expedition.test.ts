import { describe, expect, it } from 'vitest';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { extend, runClock } from '../src/games/belt-foundry/core/colony/clock';
import { EXTRA_MINUTES, MATCH_MINUTES, ticks, type MatchMinutes } from '../src/games/belt-foundry/shared';
import { guide, timeLeft } from '../src/games/belt-foundry/ui/expedition/guide';
import { headline, outcome } from '../src/games/belt-foundry/ui/outcome';

const start = (minutes: MatchMinutes = 40) => newMatch({
  match: 'expedition', mode: 'colony', minutes, seed: 7,
  players: [{ name: 'Pilot', human: true }, { name: 'Engineer', human: true }],
});

describe('Colony cash deadline', () => {
  it.each(MATCH_MINUTES)('uses the %i minute host clock, including the last fraction of a second', (minutes) => {
    const state = start(minutes);
    const v = viewFor(state, 0);
    expect(timeLeft(v)).toEqual(minutes * 60);
    expect(guide(v).body).toContain('Most cash wins');
    expect(guide(v).body).not.toMatch(/warp/i);
    state.tick = v.colony!.clock.ends - 1;
    expect(timeLeft(viewFor(state, 0))).toBe(1);
  });

  it('keeps both winners, shows only cash for ranking and allows only the host to extend', () => {
    const state = start();
    state.tick = state.colony!.clock.ends;
    runClock(state, state.colony!);
    const host = viewFor(state, 0);
    expect(headline(host).title).toContain('Tie');
    const result = outcome(host, 'overall', true);
    expect(result).toContain('Extend +20 min');
    expect(result).not.toMatch(/warp|all together/i);
    expect(outcome(host, 'colony')).toContain('Delivered alive');
    expect(outcome(viewFor(state, 1), 'overall', true)).not.toContain('data-do="extend"');
    expect(outcome(host, 'overall', false)).not.toContain('data-do="extend"');
    extend(state, state.colony!);
    expect(timeLeft(viewFor(state, 0))).toBe(EXTRA_MINUTES * 60);
    state.tick += ticks(EXTRA_MINUTES * 60);
    runClock(state, state.colony!);
    expect(outcome(viewFor(state, 0), 'overall', true)).toContain('Extend +20 min');
  });
});
