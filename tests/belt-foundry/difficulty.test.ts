import { describe, expect, it, vi } from 'vitest';
import { DIFFICULTIES, difficultyOf, rivalLevels, type BeltSession, type RivalDifficulty } from '../../src/games/belt-foundry/shared';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { step } from '../../src/games/belt-foundry/core/step';
import { decisionDue } from '../../src/games/belt-foundry/core/rivals/purse';
import { newMind, survey } from '../../src/games/belt-foundry/core/rivals/survey';
import { newColonyMind } from '../../src/games/belt-foundry/core/rivals/colony';
import { sales } from '../../src/games/belt-foundry/core/rivals/colony/desk';
import { colonySurvey } from '../../src/games/belt-foundry/core/rivals/colony/survey';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { openFixture, openTable } from '../../src/games/belt-foundry/net/fixture';
import { readGuest, readHost } from '../../src/games/belt-foundry/net/wire';
import type { Authority } from '../../src/games/belt-foundry/net/authority';

vi.setConfig({ testTimeout: 60_000 });
const stateOf = (host: BeltSession) => (host as unknown as { authority: Authority }).authority.state;
const mixed = ['relaxed', 'standard', 'standard', 'relaxed'] as const;

describe.each(['warp', 'colony'] as const)('%s rival levels', (mode) => {
  const game = (levels: readonly RivalDifficulty[] = []) => newMatch({
    match: 'difficulty', seed: 37, mode, players: DIFFICULTIES.map((_, i) => ({ name: 'Seat ' + i, human: false, difficulty: levels[i] })),
  });

  it('keeps the original state and orders for Standard, including an old save with no setting', () => {
    const original = game(), standard = game(['standard', 'standard']);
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
    levels[0] = 'standard';
    await table.pair();
    (guest as BeltSession).configure({ difficulties: ['standard'] });
    host.setReady(true);
    guest.setReady(true);
    await table.advance(3);
    expect(guest.lobby.options).toMatchObject({ seed: null, difficulties: mixed });
    await host.start();
    host.configure({ difficulties: ['standard'] });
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
  expect(readHost(frame([...mixed, 'standard']))).toBeNull();
  expect(readGuest(frame(mixed))).toBeNull();
  expect(rivalLevels(['relaxed', null, 'fast'])).toEqual(['relaxed', 'standard', 'standard', 'standard']);
});

it('gives Relaxed three Warp reviews a minute and keeps the normal thirty on Standard', () => {
  const ticks = Array.from({ length: 600 }, (_, i) => i + 1);
  expect(DIFFICULTIES.map((d) => ticks.filter((tick) => decisionDue(tick, 1, d)).length)).toEqual([3, 30]);
});

it('shortens the Relaxed refit queue without dropping expensive rooms from its ship', () => {
  const state = newMatch({ match: 'refit', seed: 37, players: [{ name: 'Rival', human: false }] });
  const view = viewFor(state, 0);
  const relaxed = survey(view, newMind(), 'relaxed')!;
  const standard = survey(view, newMind())!;
  expect(relaxed.plan).toEqual(standard.plan);
  expect(relaxed.steps).toHaveLength(2);
  expect(relaxed.whole).toEqual(standard.whole);
});

it('checks the market less often on Relaxed but makes room and cashes out promptly', () => {
  const state = newMatch({ match: 'trade', seed: 3, mode: 'colony', players: DIFFICULTIES.map((name) => ({ name, human: false })) });
  const s = colonySurvey(viewFor(state, 1), newColonyMind())!;
  const { view } = s;
  view.me.depot.stations[0].stock = { iron: 20, copper: 20 };
  view.market.iron.bids = [[600, 20]];
  view.market.copper.bids = [[900, 20]];
  view.tick = 53;
  expect(sales(s, 600)).toHaveLength(2);
  s.difficulty = 'relaxed';
  expect(sales(s, 600)).toEqual([]);
  expect(sales(s, 90)).toHaveLength(2);
  view.tick = 293;
  expect(sales(s, 600)).toMatchObject([{ good: 'copper', qty: 20 }]);
  view.tick = 353;
  view.me.depot.capacity = 45;
  expect(sales(s, 600)).toHaveLength(2);
});
