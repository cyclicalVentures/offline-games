import { expect, it } from 'vitest';
import { playMatch } from './matches';

it('can be won without ever using the market', () => {
  const match = playMatch({ seed: 9, minutes: 80, noTrade: true });
  expect(match.audit).toEqual([]);
  expect(match.winners).toHaveLength(1);
  for (const corp of match.corps) expect([corp.bought, corp.sold]).toEqual([0, 0]);
}, 900_000);
