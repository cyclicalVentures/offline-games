import { describe, expect, it } from 'vitest';
import { inspect, ticks, type Command } from '../../src/games/belt-foundry/shared';
import { COLONY_LESSON_SEED, GENERATOR, PROVISIONS, SHUTTLE } from '../../src/games/belt-foundry/shared/colony-practice';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { START_CASH } from '../../src/games/belt-foundry/core/rules';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { openFixture, openTable } from '../../src/games/belt-foundry/net/fixture';
import { ColonyLesson } from '../../src/games/belt-foundry/ui/expedition/lesson';

const options = { mode: 'colony', practice: true, rivals: 4 } as const;
const setup = { match: 'lesson', seed: 42, players: [{ name: 'Lou', human: true }], ...options };

describe('Colony practice', () => {
  it('reserves the prepared course for solo practice, even when the map seed matches', async () => {
    const lesson = newMatch(setup);
    expect(lesson.seed).toBe(COLONY_LESSON_SEED);
    expect(hashOf(newMatch({ ...setup, seed: 9 }))).toBe(hashOf(lesson));
    expect(inspect(SHUTTLE.modules).issues).toEqual([]);
    expect(inspect([...SHUTTLE.modules, GENERATOR]).issues).toEqual([]);
    expect(lesson.corps).toHaveLength(1);
    expect(lesson.firms).toBeUndefined();
    expect(lesson.accounts[0].cash).toBe(0);
    expect(viewFor(lesson, 0).me.depot.stations[0].stock).toEqual(PROVISIONS);
    expect(problems(lesson)).toEqual([]);

    const ordinary = newMatch({ ...setup, seed: lesson.seed, practice: false });
    expect(ordinary.corps.some((c) => c.raider)).toBe(true);
    expect(ordinary.tick).toBe(0);
    expect(ordinary.accounts[0].cash).toBe(START_CASH);
    expect(viewFor(ordinary, 0).me.depot.stations[0].stock).toEqual({});
    expect(ordinary.hulls[0].name).not.toBe(SHUTTLE.name);

    const table = openTable();
    await table.start({ ...options, seed: lesson.seed, rivals: 0 });
    for (const seat of [table.host, table.guest]) {
      expect(seat.view).toMatchObject({ mode: 'colony', practice: false, me: { cash: START_CASH } });
    }
  });

  it('waits for real bot deliveries, boarding, flight and both settlements, with ordinary host commands', async () => {
    let state!: State;
    const { session, advance } = await openFixture(options, (s) => { state = s; });
    expect(state.corps).toHaveLength(1);
    const ship = state.hulls[0].id;
    let lesson = new ColonyLesson();
    const current = () => {
      const v = session.view!;
      const s = v.ships[ship];
      if (!s.own) throw Error('The shuttle must belong to the player');
      return { v, s, step: lesson.step(v, ship, s) };
    };
    const act = (key: string) => {
      const { v, s } = current();
      return lesson.act(key, v, ship, s);
    };
    const send = async (key: Command['type']) => {
      const command = act(key);
      expect(command?.type).toBe(key);
      expect((await session.send(command!)).ok).toBe(true);
      expect(act(key)).toBeUndefined();
    };
    const until = async (ready: () => boolean, seconds: number) => {
      const end = state.tick + ticks(seconds);
      while (!ready() && state.tick < end) await advance(2);
      expect(ready(), current().step.title).toBe(true);
    };
    const start = state.tick;
    expect(act('board')).toBeUndefined();
    act('prepare');
    await send('refit');
    expect(current().s.life?.air.people).toBe(0);
    await send('transfer');
    expect(act('board')).toBeUndefined();
    await until(() => Object.values(current().v.bots).some(({ carrying }) => carrying && carrying !== 'energy' && carrying.good === 'food'), 20);
    lesson = new ColonyLesson();
    await until(() => !!act('board'), 45);
    expect(current().s.life?.air.people).toBe(2);
    expect(current().v.me.transfers).toEqual({});
    await send('board');
    expect(act('visitDepot')).toBeUndefined();
    await until(() => !!act('visitDepot'), 10);
    expect(current().s.life?.people).toBe(2);
    await send('visitDepot');
    expect(act('disembark')).toBeUndefined();
    await advance(30);
    lesson = new ColonyLesson();
    expect(current().step.action).toBe('check');
    await until(() => !!act('disembark'), 90);
    expect(current().s.near.station).toBe(state.colony!.station);
    expect(current().s.life?.health).toBe(100);
    await send('disembark');
    expect(current().step.action).not.toBe('exit');
    expect(current().v.me.cash).toBe(0);
    await until(() => current().step.action === 'exit', 30);
    const { fares } = state.colony!.people.tallies[0];
    expect(fares).toBeGreaterThan(0);
    expect(state.colony!.town.fares[0]).toBe(fares);
    expect(state.colony!.people.tallies[0]).toMatchObject({ boarded: 2, delivered: 2, dead: 0 });
    expect(current().v.me.cash).toBe(fares);
    expect(state.tick - start).toBeLessThan(ticks(150));
    expect(problems(state)).toEqual([]);
    await session.close();
  }, 20_000);

  it('never awards a competitive result for waiting out the lesson', () => {
    const lesson = newMatch(setup);
    const match = newMatch({ ...setup, practice: false });
    for (const s of [lesson, match]) {
      s.colony!.clock.ends = s.tick + 1;
      step(s);
    }
    expect(lesson.result).toBeNull();
    expect(match.result?.reason).toBe('cash');
  });
});
