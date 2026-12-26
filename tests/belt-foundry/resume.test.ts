import { expect, it } from 'vitest';
import { resumed } from './again';

it('plays a match between rivals to the same win, however often it is saved, also after a lost ship', () => {
  const { differs, tick, winners, relieved } = resumed(12, 2, 311, 6000);
  expect(differs).toBeNull();
  expect(winners).toHaveLength(1);
  expect(relieved).toBe(1);
  expect(tick).toBeGreaterThan(15_000);
}, 240_000);
