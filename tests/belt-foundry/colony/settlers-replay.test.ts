import { expect, it } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony';
import { Authority, goesBack, RULES } from '../../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../../src/games/belt-foundry/net/store';
import { CELL } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

it.each(['15.34', '16.35'])('finishes the %s Colony journal before changing how rivals plan', async (rules) => {
  const state = colonyMatch({ seed: 7, humans: 1 });
  const { match, world, colony } = state;
  const station = world.stations[colony!.station];
  station.x *= 2;
  station.y *= 2;
  world.reach = 6800 * CELL;
  colony!.town.people = 0;
  state.schema = Number(rules.split('.')[0]);
  const store = new MemoryStore();
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
    checkpoint: { state: JSON.stringify(state), tick: 0, rules, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
    journal: [{ n: 1, tick: 140, action: null }],
  });
  const saved = (await store.load(match))!;
  expect(goesBack(saved)).toBe(0);
  const game = await Authority.restore(store, match);
  expect(await store.load(match)).toEqual(saved);
  expect(game.state.tick).toBe(140);
  expect(game.state.world).toEqual(world);
  expect(game.state.colony!.town.people).toBe(0);
  const rival = (game.state.corps[1].mind as ColonyMind).colony;
  // The new planner records the minutes spent carrying people, even when the list is empty.
  expect(rival.sold).toBeDefined();
  expect(rival.sold!.away).toBeUndefined();
  for (let i = 0; i < 50; ++i) game.tick();
  expect(rival.sold!.away).toEqual([]);
  await game.flush();
  expect(await store.load(match)).toMatchObject({ checkpoint: { rules: RULES, tick: 190 }, journal: [] });
  const reopened = await Authority.restore(store, match);
  expect(JSON.stringify(reopened.state)).toEqual(JSON.stringify(game.state));
  expect([...problems(reopened.state), ...tallyProblems(reopened.state)]).toEqual([]);
});
