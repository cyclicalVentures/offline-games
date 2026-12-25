import { expect, it } from 'vitest';
import { materialsFor, type View } from '../src/games/belt-foundry/shared';
import { bill } from '../src/games/belt-foundry/ui/parts';

it('separates the distance to usable stock from what still has to be made', () => {
  const ship = (steel: number) => ({
    own: true,
    cargo: { stock: { steel }, held: {}, incoming: { steel: 2 } },
    near: { ships: [], depot: false },
  });
  const view = {
    ships: { 1: ship(3), 2: ship(1) },
    me: {
      owned: { steel: 6 },
      depot: { stock: {}, held: {} },
      orders: {},
      transfers: { 9: { from: 2, to: 1, carried: { steel: 2 } } },
    },
    bots: { 1: { carrying: { good: 'steel', n: 2 }, task: 'transfer', to: { ship: 1, module: 4 } } },
  } as unknown as View;
  expect(materialsFor(view, 1, { steel: 8 })).toEqual([
    { good: 'steel', needed: 8, available: 3, owned: 6, missing: 2, bring: 3 },
  ]);
  const html = bill(view, 1, { steel: 8 }, false);
  expect(html).toContain('Bring 3 · Buy or make 2');
  expect(html).toContain('short:steel:2');
  expect(materialsFor(view, 1, { steel: 5 })[0].missing).toBe(0);
  expect(bill(view, 1, { steel: 5 }, false)).not.toContain('short:');
});
