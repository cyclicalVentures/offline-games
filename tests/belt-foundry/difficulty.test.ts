import { describe, expect, it, vi } from 'vitest';
import { DIFFICULTIES, difficultyOf, rivalLevels, type BeltSession, type RivalDifficulty } from '../../src/games/belt-foundry/shared';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { step } from '../../src/games/belt-foundry/core/step';
import { decisionDue } from '../../src/games/belt-foundry/core/rivals/purse';
import { model, options, plan, root } from '../../src/games/belt-foundry/core/rivals/colony/plan';
import { openFixture, openTable } from '../../src/games/belt-foundry/net/fixture';
import { readGuest, readHost } from '../../src/games/belt-foundry/net/wire';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { CARE, COLONY, facts } from './colony/rivals-facts';

vi.setConfig({ testTimeout: 60_000 });
const stateOf = (host: BeltSession) => (host as unknown as { authority: Authority }).authority.state;
const mixed = ['relaxed', 'expert', 'standard', 'relaxed'] as const;

describe.each(['warp', 'colony'] as const)('%s rival levels', (mode) => {
  const game = (levels: readonly RivalDifficulty[] = []) => newMatch({
    match: 'difficulty', seed: 37, mode, players: DIFFICULTIES.map((_, i) => ({ name: 'Seat ' + i, human: false, difficulty: levels[i] })),
  });

  it('keeps the original state and orders for Standard, including an old save with no setting', () => {
    const original = game(), standard = game(['standard', 'standard', 'standard']);
    expect(standard.corps.every((c) => !('difficulty' in c))).toBe(true);
    const saved = JSON.parse(JSON.stringify(original));
    upgrade(saved);
    for (let i = 0; i < 100; i++) {
      step(standard);
      step(saved);
    }
    expect(JSON.stringify(saved)).toBe(JSON.stringify(standard));
  });

  it('only changes the policy at setup and continues every level deterministically through a save', () => {
    const match = game(DIFFICULTIES);
    const setup = structuredClone(match);
    for (const corp of setup.corps) delete corp.difficulty;
    expect(JSON.stringify(setup)).toBe(JSON.stringify(game()));
    for (let i = 0; i < 100; i++) step(match);
    const saved = JSON.parse(JSON.stringify(match));
    upgrade(saved);
    for (let i = 0; i < 120; i++) {
      step(match);
      step(saved);
    }
    expect(JSON.stringify(saved)).toBe(JSON.stringify(match));
    expect(problems(match)).toEqual([]);
    expect(tallyProblems(match)).toEqual([]);
  });

  it('assigns the same slots in solo, without a setting on people or pirates', async () => {
    const { session } = await openFixture({ mode, rivals: 4, difficulties: mixed });
    const { corps } = stateOf(session);
    expect(corps.filter((c) => !c.human && !c.raider).map((c) => difficultyOf(c.difficulty))).toEqual(mixed);
    expect(corps.filter((c) => c.human || c.raider).every((c) => c.difficulty === undefined)).toBe(true);
    await session.close();
  });

  it('only accepts host choices before start and keeps them on the host after reopening', async () => {
    const table = openTable();
    const { host, guest } = table;
    const levels = [...mixed];
    host.configure({ mode, rivals: 4, seed: 321, difficulties: levels });
    levels[0] = 'expert';
    await table.pair();
    (guest as BeltSession).configure({ difficulties: ['expert'] });
    host.setReady(true);
    guest.setReady(true);
    await table.advance(3);
    expect(guest.lobby.options).toMatchObject({ seed: null, difficulties: mixed });
    await host.start();
    host.configure({ difficulties: ['expert'] });
    await table.advance(3);
    const assigned = () => stateOf(table.host).corps.filter((c) => !c.human && !c.raider).map((c) => difficultyOf(c.difficulty));
    expect(assigned()).toEqual(mixed);
    await host.close();
    await table.reopenHost();
    expect(table.host.lobby.options.difficulties).toEqual(mixed);
    expect(assigned()).toEqual(mixed);
    await table.host.close();
    await guest.close();
  });
});

it('accepts old lobby frames and rejects unbounded, invalid and guest-authored levels', () => {
  const frame = (difficulties?: unknown) => ({ t: 'table', epoch: 1, table: {
    phase: 'lobby', saved: 0, lobby: { seats: [], options: { difficulties } },
  } });
  expect(readHost(frame())).not.toBeNull();
  expect(readHost(frame(mixed))).not.toBeNull();
  expect(readHost(frame(['fast']))).toBeNull();
  expect(readHost(frame([...mixed, 'expert']))).toBeNull();
  expect(readGuest(frame(mixed))).toBeNull();
  expect(rivalLevels(['expert', null, 'fast'])).toEqual(['expert', 'standard', 'standard', 'standard']);
});

it('gives Relaxed more time to think and gives Expert no extra turns', () => {
  const ticks = Array.from({ length: 600 }, (_, i) => i + 1);
  expect(DIFFICULTIES.map((d) => ticks.filter((tick) => decisionDue(tick, 1, d)).length)).toEqual([15, 30, 30]);
});

it('considers a smaller paying party on Expert and bounds the horizon', () => {
  const base = facts();
  const f = facts({ colony: COLONY, lodes: [], ship: { ...base.ship, care: CARE },
    stations: base.stations.map((s) => ({ ...s, waiting: 4 })) });
  const standard = model(f), expert = model(f, undefined, true);
  const small = { do: 'board', station: 0, people: 2 };
  expect(options(standard, root(standard))).not.toContainEqual(small);
  expect(options(expert, root(expert))).toContainEqual(small);
  expect(plan(expert, 0)!.acts.length).toBeLessThanOrEqual(5);
});
