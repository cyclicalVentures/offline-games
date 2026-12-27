import { expect, it, vi } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { isProtected } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

// Whole matches with rivals in them.
vi.setConfig({ testTimeout: 600_000 });

it('keeps every unit and every cent over a whole match with rivals, and goes on with new pirates after an extension', () => {
  const state = colonyMatch({ seats: 2, humans: 0, minutes: 30 });
  const raider = state.corps.at(-1)!;
  const came: number[] = [];
  const known = new Set<number>();
  let struck = 0;
  const play = (until: number) => {
    while (state.tick < until && !state.result) {
      step(state);
      const fleet = state.hulls.filter((h) => h.owner === raider.seat);
      expect(fleet.length).toBeLessThanOrEqual(4);
      for (const hull of fleet)
        if (!known.has(hull.id) && !hull.name.endsWith('piece')) {
          known.add(hull.id);
          if (came.at(-1) !== state.tick / 600) came.push(state.tick / 600);
        }
      for (const shot of state.shots) if (shot.fired === state.tick && fleet.some((h) => h.id === shot.from.hull)) {
        struck++;
        expect(isProtected(state.world, shot.from)).toBe(false);
      }
      if (state.tick % 1200 === 0) expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
    }
  };
  play(18_000);
  expect(state.result).toMatchObject({ reason: 'cash' });
  expect(state.result!.winners).not.toContain(raider.seat);
  expect(Object.keys(viewFor(state, 0).report!.companies)).toEqual(['0', '1']);
  expect(came).toEqual([6, 14, 22]);
  expect(state.accounts[raider.seat].cash).toBe(0);
  expect(perform(state, 0, { type: 'extend' })).toMatchObject({ ok: true });
  play(23_400);
  expect(came).toEqual([6, 14, 22, 38]);
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  console.log('shots of pirates', struck);
});
