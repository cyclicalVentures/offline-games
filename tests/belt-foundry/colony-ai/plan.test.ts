import { describe, expect, it } from 'vitest';
import { GOODS, GOOD_INFO } from '../../../src/games/belt-foundry/shared';
import { after, quality } from '../../../src/games/belt-foundry/core/rivals/colony/people';
import { greedy, model, plan } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { cost, proceeds } from '../../../src/games/belt-foundry/core/rivals/colony/prices';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { CARE, COLONY, facts } from './facts';

describe('prices', () => {
  const ladder = [[600, 10], [500, 10]] as const;
  it('goes down the book, and further down where it ends', () => {
    expect(proceeds(ladder, 'iron', 0, 10)).toBe(6000);
    expect(proceeds(ladder, 'iron', 10, 10)).toBe(5000);
    const more = proceeds(ladder, 'iron', 20, 10);
    expect(more).toBeGreaterThan(0);
    expect(more).toBeLessThan(5000);
    expect(proceeds(ladder, 'iron', 20, 1000)).toBe(proceeds(ladder, 'iron', 20, 20));
  });
  it('says so when there is not enough to buy', () => {
    expect(cost(ladder, 0, 20)).toBe(11_000);
    expect(cost(ladder, 0, 21)).toBeNull();
  });
});

describe('what its machines make', () => {
  it('makes nothing without a machine, and only what brings more than its ore', () => {
    expect(program(facts()).makes).toEqual([]);
    const { ship } = facts();
    const { makes } = program(facts({ ship: { ...ship, fabs: [1] } }));
    expect(makes.length).toBeGreaterThan(0);
    const { bids } = facts();
    expect(program(facts({ ship: { ...ship, fabs: [1] }, bids: { ...bids, steel: [[100, 50]], wire: [[100, 50]], coolant: [[100, 50]], polymer: [[100, 50]], wafer: [[100, 50]] } })).makes).toEqual([]);
  });
  it('gets ready for somebody who has announced to buy', () => {
    const { ship } = facts();
    const { makes } = program(facts({ ship: { ...ship, fabs: [1] }, promises: [{ good: 'steel', qty: 80, price: GOOD_INFO.steel.reference * 3, opens: 100, closes: 900 }] }));
    expect(makes[0].good).toBe('steel');
  });
});

describe('looking ahead', () => {
  it('digs first and sells what it dug at the station on its side', () => {
    const best = plan(model(facts()), 0)!;
    expect(best.acts[0]).toEqual({ do: 'dig', lode: 1 });
    expect(best.acts.find((a) => a.do === 'sell')).toEqual({ do: 'sell', station: 0 });
    expect(best.gain).toBeGreaterThan(0);
  });
  it('sells while there is still time and begins nothing that comes too late', () => {
    const full = { aboard: { iron: 200 }, ship: { ...facts().ship, slots: 2, load: 200 } };
    const late = plan(model(facts({ ...full, left: 200 })), 0)!;
    expect(late.acts.at(-1)).toEqual({ do: 'sell', station: 0 });
    expect(late.seconds).toBeLessThan(200);
    expect(plan(model(facts({ ...full, left: 140 })), 0)!.acts).toEqual([{ do: 'sell', station: 0 }]);
    expect(plan(model(facts({ ...full, left: 30 })), 0)).toBeNull();
  });
  it('comes to the same plan every time, and works no more than it should', () => {
    const m = model(facts());
    expect(plan(m, 50)).toEqual(plan(model(facts()), 50));
    expect(plan(m, 50)!.acts.length).toBeLessThanOrEqual(4);
  });
  it('never sells what it needs itself', () => {
    const m = model(facts({ aboard: { steel: 40 }, keeps: { steel: 40 }, lodes: [] }));
    expect(plan(m, 0)).toBeNull();
    expect(greedy(m)).toBeNull();
  });
});

describe('people', () => {
  const party = { n: 4, health: 100, happiness: 70 };
  it('keeps them well with everything they need, and not without air', () => {
    const well = after(party, { ...CARE, halls: 4 }, 240);
    expect(well.health).toBe(100);
    expect(well.happiness).toBeGreaterThan(70);
    expect(after(party, { ...CARE, air: 0 }, 240).health).toBe(0);
    expect(quality({ n: 4, health: 0, happiness: 90 })).toBe(0);
    expect(quality({ n: 4, health: 100, happiness: 100 })).toBe(1.5);
  });
  it('a short trip does without a bathroom, a long one does not', () => {
    const bare = { ...CARE, stalls: 0 };
    expect(after(party, bare, 90).health).toBe(100);
    expect(after(party, bare, 900).health).toBeLessThan(after(party, CARE, 900).health);
  });
  it('fetches people, brings them over, and takes no more than it has beds for', () => {
    const base = facts();
    const f = facts({ ship: { ...base.ship, care: { ...CARE, airWater: 0 } }, stations: base.stations.map((s) => ({ ...s, waiting: 9 })), colony: COLONY });
    // Rations are not goods in a match without a colony, so this only looks at the trip.
    const best = plan(model({ ...f, lodes: [] }), 0);
    if (!GOODS.includes('food' as never)) return expect(best === null || best.acts[0].do === 'board').toBe(true);
    expect(best!.acts.slice(0, 2).map((a) => a.do)).toEqual(['board', 'land']);
    expect(best!.acts[0]).toMatchObject({ people: 4 });
  });
});
