import { expect, it } from 'vitest';
import { playMatch } from './matches';

// Whole matches between rivals. `balance.ts` plays many more of them.

it('ends when a rival has all three project modules running, without anybody standing still for long', () => {
  const match = playMatch({ seed: 9, minutes: 60 });
  expect(match.audit).toEqual([]);
  expect(match.winners).toHaveLength(1);
  expect(match.tick / 600).toBeGreaterThan(25);
  expect(match.tick / 600).toBeLessThan(50);
  for (const s of match.stalls) expect(s.to - s.from).toBeLessThan(6000);
}, 90_000);
