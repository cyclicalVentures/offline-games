import { expect, it } from 'vitest';
import { materialsFor, type OwnShipView, type View } from '../src/games/belt-foundry/shared';
import { bill, outstanding } from '../src/games/belt-foundry/ui/parts';

it('separates the distance to usable stock from what still has to be made', () => {
  const ship = (steel: number) => ({
    own: true,
    cargo: { stock: { steel }, held: {}, incoming: { steel: 2 } },
    near: { ships: [], station: null },
  });
  const view = {
    ships: { 1: ship(3), 2: ship(1) },
    me: {
      owned: { steel: 6 },
      depot: { stations: [{ stock: {}, held: {} }] },
      orders: {},
      transfers: { 9: { from: 2, to: 1, carried: { steel: 2 } } },
    },
    bots: { 1: { carrying: { good: 'steel', n: 2 }, task: 'transfer', to: { ship: 1, module: 4 } } },
  } as unknown as View;
  expect(materialsFor(view, 1, { steel: 8 })).toEqual([
    { good: 'steel', needed: 8, available: 3, owned: 6, missing: 2, bring: 3 },
  ]);
  const html = bill(view, 1, { steel: 8 });
  expect(html).toContain('Bring 3 · Buy or make 2');
  expect(html).not.toContain('short:');
  view.me.freight = { 1: { good: 'steel', qty: 2, to: 0, due: 5 } };
  expect(bill(view, 1, { steel: 8 })).toContain('Bring 3 · 2 on order or in transit');
  expect(materialsFor(view, 1, { steel: 5 })[0].missing).toBe(0);
  expect(bill(view, 1, { steel: 5 })).not.toContain('short:');
});

it('counts each inbound construction delivery once before looking for free stock', () => {
  const s = {
    own: true,
    ghosts: {
      1: { wanting: { steel: 7 }, incoming: { steel: 2 } },
      2: { wanting: { steel: 2 }, incoming: {} },
    },
    modules: { 3: { lacks: { steel: 1 } }, 4: { lacks: { steel: 2 }, leaving: true } },
    shortfall: { steel: 5 },
    cargo: { stock: { steel: 3 }, held: {} },
    near: { ships: [], station: null },
  } as unknown as OwnShipView;
  const v = { ships: { 1: s }, me: { owned: { steel: 6 } } } as unknown as View;
  expect(outstanding(s)).toEqual({ steel: 8 });
  expect(materialsFor(v, 1, outstanding(s))[0]).toEqual({
    good: 'steel',
    needed: 8,
    available: 3,
    owned: 6,
    missing: 2,
    bring: 3,
  });
});
