import { describe, expect, it } from 'vitest';
import { COLONY_PRICES, GOODS, GOOD_INFO, inspect, isBuildableIn, stackSize } from '../../../src/games/belt-foundry/shared';
import { OPTIONS, bundle, planOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import { FRESH, after, quality, rations } from '../../../src/games/belt-foundry/core/rivals/colony/people';
import { shipAfter } from '../../../src/games/belt-foundry/core/rivals/growth';
import { apply, cargoFor, earns, goOn, goodsFrom, greedy, model, outlook, plan, rate, resaleLimit, root } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { cost, proceeds } from '../../../src/games/belt-foundry/core/rivals/colony/prices';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { CARE, COLONY, facts } from './rivals-facts';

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
    const last = plan(model(facts({ ...full, left: 150 })), 0)!;
    expect(last.acts).toEqual([{ do: 'sell', station: 0 }]);
    // With less time than that it still sells a part of it.
    const part = plan(model(facts({ ...full, left: 90 })), 0)!;
    expect(part.acts).toEqual([{ do: 'sell', station: 0 }]);
    expect(part.seconds).toBeLessThanOrEqual(90);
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
  const party = { n: 4, ...FRESH };
  it('keeps them well with everything they need, and not without air', () => {
    const well = after(party, { ...CARE, stalls: 2, halls: 4 }, 240).party;
    expect(well.health).toBe(100);
    expect(well.happiness).toBeGreaterThan(70);
    expect(after(party, { ...CARE, air: 0 }, 240).party.health).toBe(0);
    expect(quality({ health: 0, happiness: 90 })).toBe(0);
    expect(quality({ health: 100, happiness: 100 })).toBe(1.5);
  });
  it('a short trip does without a counter and a bathroom, a long one does not', () => {
    const bare = { ...CARE, seats: 0, stalls: 0 };
    expect(after(party, bare, 90).party.health).toBe(100);
    expect(after(party, bare, 600).party.health).toBeLessThan(after(party, CARE, 600).party.health - 20);
  });
  it('uses up food and water as it goes, and no more than there is', () => {
    const { used } = after(party, CARE, 600);
    expect(used.food).toBeGreaterThan(20);
    expect(used.water).toBeGreaterThan(15);
    const little = after(party, CARE, 600, { food: 5, water: 6 }).used;
    expect(little.food).toBeLessThanOrEqual(5.001);
    expect(little.water).toBeLessThanOrEqual(6.001);
    expect(rations(party, CARE, 600).food).toBeGreaterThan(rations(party, CARE, 120).food);
  });
  const base = facts();
  const liner = facts({ ship: { ...base.ship, care: CARE }, stations: base.stations.map((s) => ({ ...s, waiting: 9 })), colony: COLONY, lodes: [] });
  it('fetches people, brings them over, and takes no more than it has beds for', () => {
    const best = plan(model(liner), 0)!;
    expect(best.acts.slice(0, 2).map((a) => a.do)).toEqual(['board', 'land']);
    expect(best.acts[0]).toMatchObject({ people: 4 });
  });
  it('takes nobody whom it has no air for, or who would come too late', () => {
    expect(plan(model({ ...liner, ship: { ...liner.ship, care: { ...CARE, air: 0 } } }), 0)).toBeNull();
    expect(plan(model({ ...liner, left: 100 }), 0)).toBeNull();
    // Whoever is aboard already is brought there as long as there is time.
    expect(plan(model({ ...liner, party: { n: 4, ...FRESH }, aboard: { food: 10, water: 10 } }), 0)!.acts[0].do).toBe('land');
  });
  it('reckons with fares that rise as long as nobody comes, and with a colony that takes nobody yet', () => {
    const trip = (colony: Partial<typeof COLONY>, begins = 0) => {
      const m = model({ ...liner, left: 2400, colony: { ...COLONY, ...colony } });
      return earns(m, goOn(m, 0, outlook(m, 400, begins), 7));
    };
    const still = trip({}),
      rising = { climbs: 500, grows: 0.05 };
    expect(trip(rising)).toBeGreaterThan(still * 1.03);
    // A ship that stands ten minutes later finds better fares.
    expect(trip(rising, 600)).toBeGreaterThan(trip(rising) * 1.2);
    // But they do not go up for ever, and others who bring people keep them down.
    expect(trip(rising, 1500)).toBeLessThan(still * 2.3);
    expect(trip({ ...rising, grows: 0 }, 600)).toBeLessThan(still * 1.03);
    expect(trip({ ...rising, opens: 900 })).toBeLessThan(still / 2);
  });
  it('fetches people out of a wreck when it has beds for them, and brings them over', () => {
    const wreck = { id: 7, x: 480 * 1000, y: 60_000, reach: 15_000, party: { n: 3, ...FRESH, health: 60 } };
    const none = { ...liner, stations: base.stations, lost: [wreck], aboard: { food: 5, water: 20 }, keeps: { food: 5, water: 20 } };
    expect(plan(model(none), 0)!.acts).toEqual([{ do: 'rescue', rock: 7 }, { do: 'land' }]);
    expect(plan(model({ ...none, ship: base.ship }), 0)).toBeNull();
    // There is no air without water.
    expect(plan(model({ ...none, aboard: {} }), 0)).toBeNull();
  });
  it('brings the colony what it pays more for, and takes along what sells for more at home', () => {
    const { wafer, lattice } = GOOD_INFO;
    const colony = { ...COLONY, fares: [], bids: { wafer: [[wafer.reference * 3, 100]] as const }, asks: { lattice: [[lattice.reference / 2, 10]] as const } };
    const m = model(facts({ lodes: [], colony, cash: 400_000 }));
    const best = plan(m, 0)!;
    expect(best.acts[0]).toMatchObject({ do: 'load', goods: { wafer: 100 } });
    expect(best.acts[1]).toEqual({ do: 'land' });
    const back = apply(m, apply(m, root(m), best.acts[0])!, { do: 'land' })!;
    // By then the colony has got some from others.
    expect(back.have[GOODS.indexOf('wafer')]).toBeGreaterThan(10);
    expect(back.have[GOODS.indexOf('lattice')]).toBe(10);
  });
  it('stops at the last profitable lot in both directions and skips exports it cannot sell in time', () => {
    const asks = [[500, 3], [700, 100]] as const;
    const bids = [[1000, 5], [600, 100]] as const;
    const colony = { ...COLONY, bids: { wafer: bids }, asks: { lattice: asks } };
    const f = facts({ colony, asks: { ...base.asks, wafer: asks }, bids: { ...base.bids, lattice: bids } });
    const m = model(f);
    const home = root(m);
    const away = { ...home, x: colony.x, y: colony.y };
    expect(cargoFor(m, home)).toEqual({ wafer: 5 });
    expect(resaleLimit(bids, 5)).toBeGreaterThan(700);
    expect(resaleLimit(bids, 6)).toBeLessThan(700);
    expect(resaleLimit([], 5)).toBe(0);
    expect(goodsFrom(m, away)).toEqual({ lattice: 5 });
    away.have[GOODS.indexOf('lattice')] = 2;
    expect(goodsFrom(m, away)).toEqual({ lattice: 3 });
    expect(goodsFrom(m, { ...away, t: f.left - 60 })).toEqual({});
  });
  it('fills no more slots than there are, and food and water take more of them', () => {
    expect(stackSize('water')).toBe(5);
    const { water } = GOOD_INFO;
    const colony = { ...COLONY, fares: [], bids: { water: [[water.reference * 20, 1000]] as const } };
    const act = plan(model(facts({ lodes: [], colony, asks: { ...base.asks, water: [[water.reference, 900]] } })), 0)!.acts[0];
    expect(act).toMatchObject({ do: 'load' });
    expect('goods' in act && act.goods.water).toBeLessThanOrEqual(5 * base.ship.size);
  });
});

describe('the ship it can become', () => {
  const prices = { bom: { warpCore: {}, manifold: {}, warpGnc: {} }, prices: COLONY_PRICES };
  it.each(OPTIONS.map((o) => o.name))('works with "%s" and nothing but what that needs', (name) => {
    const ship = shipAfter(planOf(bundle([name], new Set())));
    expect(inspect(ship, prices).issues).toEqual([]);
    expect(ship.filter((m) => !isBuildableIn('colony', m.type))).toEqual([]);
  });
  it('works in whatever order the rooms come', () => {
    const all = OPTIONS.map((o) => o.name);
    for (let turn = 0; turn < all.length; turn++) {
      const names: string[] = [];
      for (const name of [...all.slice(turn), ...all.slice(0, turn)]) {
        names.push(...bundle([name], new Set(names)));
        expect(inspect(shipAfter(planOf(names)), prices).issues).toEqual([]);
      }
    }
  });
  it('is worth more with a second drill beside a rich rock', () => {
    const m = facts({ lodes: [{ id: 1, x: 480 * 1000, y: 40_000, reach: 15_000, ores: { stellium: 4000 }, rich: 1, calm: 1 }] });
    expect(rate(model({ ...m, ship: { ...m.ship, cuts: 3, carries: 4 } }), 50, 600)).toBeGreaterThan(rate(model(m), 50, 600));
  });
});
