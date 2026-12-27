import { expect, it } from 'vitest';
import { atBids } from './trade-value';

it('tells what goods are worth on paper from what can be sold right now', () => {
  const bids = [
    { limit: 9, qty: 50, filled: 0, owner: 0 },
    { limit: 8, qty: 20, filled: 0, owner: 5 },
    { limit: 5, qty: 45, filled: 5, owner: 6 },
  ];
  // 100 steel, 30 of them at the exchange. Its own bid is nobody's money, and part of another one is filled.
  expect(atBids(bids, 100)).toEqual({ cash: 360, unsold: 40 });
  expect(atBids(bids, 30)).toEqual({ cash: 210, unsold: 0 });
  expect(atBids([], 3)).toEqual({ cash: 0, unsold: 3 });
});
