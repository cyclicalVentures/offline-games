import { expect, it } from 'vitest';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { playMatch } from './matches';

it('lets a rival that loses its whole ship start again and still finish the project', () => {
  let shot = 0;
  const match = playMatch({
    seed: 12,
    seats: 1,
    minutes: 80,
    meddle(state) {
      if (state.tick < 6000 || shot > 60) return;
      shot++;
      const hull = state.hulls.find((h) => h.owner === 0);
      for (const part of hull ? [...hull.parts] : []) if (hull!.parts.includes(part)) hurt(state, hull!, part, 999, partCentre(hull!, part));
    },
  });
  expect(match.audit).toEqual([]);
  expect(match.winners).toEqual([0]);
  expect(match.corps[0].lost).toBeGreaterThan(30);
  // It takes longer than without the loss, but less than starting from nothing twice.
  expect(match.tick / 600).toBeGreaterThan(30);
  expect(match.tick / 600).toBeLessThan(65);
}, 600_000);
