import { describe, expect, it } from 'vitest';
import { materialsFor, type Stock, type View } from '../../src/games/belt-foundry/shared';

/** Just the fields the table reads: one ship at hand, one far away, the depot out of reach. */
function view({ aboard, held = {}, owned, far = {} }: { aboard: Stock; held?: Stock; owned: Stock; far?: Stock }) {
  const ship = (stock: Stock, promised: Stock) => ({
    own: true,
    cargo: { stock, held: promised },
    near: { ships: [], station: null },
  });
  return {
    me: { owned, depot: { stations: [{ stock: far, held: {} }] } },
    ships: { 1: ship(aboard, held), 2: ship(far, {}) },
  } as unknown as View;
}

describe('Needed, Available, Owned and Missing', () => {
  it('counts what is owned elsewhere as owned, not as missing', () => {
    const [row] = materialsFor(view({ aboard: { steel: 3 }, owned: { steel: 6 } }), 1, { steel: 8 });
    expect(row).toEqual({ good: 'steel', needed: 8, available: 3, owned: 6, missing: 2, bring: 3 });
  });
  it('has nothing missing when everything only has to be brought', () => {
    const [row] = materialsFor(view({ aboard: {}, owned: { wire: 9 } }), 1, { wire: 6 });
    expect(row).toMatchObject({ available: 0, owned: 9, missing: 0, bring: 6 });
  });
  it('does not offer goods that are promised to a job', () => {
    const [row] = materialsFor(
      view({ aboard: { steel: 10 }, held: { steel: 4 }, owned: { steel: 6 } }),
      1,
      { steel: 8 },
    );
    expect(row).toMatchObject({ available: 6, owned: 6, missing: 2, bring: 0 });
  });
  it('leaves nothing to do when enough is in reach', () => {
    const [row] = materialsFor(view({ aboard: { steel: 20 }, owned: { steel: 20 } }), 1, { steel: 8 });
    expect(row).toMatchObject({ missing: 0, bring: 0 });
  });
});
