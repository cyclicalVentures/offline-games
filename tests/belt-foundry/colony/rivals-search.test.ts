import { describe, expect, it } from 'vitest';
import { chance } from '../../../src/games/belt-foundry/core/rivals/colony/chance';
import type { Facts, Ladder } from '../../../src/games/belt-foundry/core/rivals/colony/facts';
import { newDrafts } from '../../../src/games/belt-foundry/core/rivals/colony/inventor';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { foundBy } from '../../../src/games/belt-foundry/core/rivals/colony/packages';
import { apply, model, root, type Model } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { strainOf } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { WORK, season } from '../../../src/games/belt-foundry/core/rivals/colony/season';
import { complete, invent, layOut } from '../../../src/games/belt-foundry/core/rivals/colony/shapes';
import { manifest, voyages } from '../../../src/games/belt-foundry/core/rivals/colony/voyage';
import { CELL, COLONY_STARTER, GOODS, GOOD_INFO, MODULES, RAW, inspect, stackSize, type Good, type ModuleDef, type ModuleType, type Placed } from '../../../src/games/belt-foundry/shared';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch } from './fixture';
import { CARE, COLONY, facts } from './rivals-facts';

/** Rivals that put their trips and their ships together by themselves, on made up facts. `rivals-search-match.test.ts` has whole matches. */

const base = facts();
const at = (over: Partial<Facts> = {}): Facts =>
  facts({
    ship: { ...base.ship, x: 270 * CELL, y: 0, fabs: [1], care: { ...CARE, seats: 0, stalls: 0 }, size: 16, slots: 16 },
    stations: base.stations.map((s) => ({ ...s, waiting: 9 })),
    colony: { ...COLONY, y: 600 * CELL },
    ...over,
  });
/** An exchange that only buys ore, and no rocks. Then nothing but the trip itself can pay. */
const ore = Object.fromEntries(GOODS.map((g) => [g, RAW.includes(g as never) ? base.bids[g] : []])) as unknown as Facts['bids'];
const quiet = (f: Facts): Facts => ({ ...f, bids: ore, lodes: [] });
const priced = (good: Good, share: number, qty: number): Partial<Record<Good, Ladder>> => ({ [good]: [[Math.round(GOOD_INFO[good].reference * share), qty]] });
/** What a colony would buy: steel for a good price, and nothing else. */
const wantsSteel = (share: number) => at({ colony: { ...COLONY, y: 600 * CELL, bids: priced('steel', share, 40) } });
const from = (m: Model) => root(m);
/** The best trip that it finds, or nothing. */
const voyageNow = (m: Model, seed = 1) => voyages(m, from(m), { pace: 50, work: { left: 90 }, luck: chance(seed) })[0];
const units = (goods: Partial<Record<Good, number>>) => GOODS.reduce((n, g) => n + (goods[g] ?? 0), 0);

describe('a trip that a rival puts together', () => {
  it('has people, goods and work for its machines on it when all of that pays', () => {
    const m = model(quiet(wantsSteel(2)));
    const best = voyageNow(m);
    expect(best.acts.map((a) => a.do)).toEqual(expect.arrayContaining(['load', 'board', 'land']));
    // The steel for it costs less as ore.
    const load = best.acts.find((a) => a.do === 'load')!;
    expect(load.do === 'load' && (load.goods.iron ?? 0)).toBeGreaterThan(0);
    expect(best.voyage.makes.map((k) => k.good)).toContain('steel');
    const [alone] = voyages(m, from(m), { pace: 50, work: { left: 90 } }).filter((t) => t.voyage.people && !Object.keys(t.voyage.goods).length);
    expect(best.gain).toBeGreaterThan(alone.gain);
  });
  it('has no goods on it when they bring less than they cost', () => {
    const m = model(quiet(wantsSteel(0.5)));
    const goods = manifest(m, from(m), 0, 0, 50);
    expect(goods).toEqual({ goods: {}, makes: [] });
    const best = voyageNow(m);
    expect(best.acts.some((a) => a.do === 'load')).toBe(false);
  });
  it('is not made at all when neither people nor goods pay for the time', () => {
    const poor = quiet(at({ colony: { ...COLONY, y: 600 * CELL, fares: [[500, 8]] } }));
    const m = model(poor);
    const best = voyageNow(m);
    expect(best?.score ?? -1).toBeLessThan(0);
  });
  it('never takes more than somebody wants, sells, or has room or money for', () => {
    for (const cash of [2_000, 20_000, 200_000])
      for (const size of [4, 8, 16, 48])
        for (const people of [0, 4]) {
          const f = wantsSteel(2);
          const m = model({ ...f, cash, ship: { ...f.ship, size, slots: size } });
          const { goods, makes } = manifest(m, from(m), 0, people, 50);
          const slots = GOODS.reduce((n, g) => n + Math.ceil((goods[g] ?? 0) / stackSize(g)), 0);
          expect(slots).toBeLessThan(size);
          const price = GOODS.reduce((n, g) => n + (goods[g] ?? 0) * (m.facts.asks[g][0]?.[0] ?? 0), 0);
          expect(price).toBeLessThanOrEqual(cash);
          for (const g of GOODS) expect(goods[g] ?? 0).toBeLessThanOrEqual(m.facts.asks[g].reduce((n, [, k]) => n + k, 0));
          expect(makes.reduce((n, k) => n + (k.good === 'steel' ? k.n : 0), 0) + (goods.steel ?? 0)).toBeLessThanOrEqual(40);
          // With that aboard there is still room and money for the people and all that they eat and breathe.
          if (!people || !units(goods)) continue;
          const loaded = apply(m, from(m), { do: 'load', station: 0, goods })!;
          expect(loaded).not.toBeNull();
          expect(apply(m, loaded, { do: 'board', station: 0, people })).not.toBeNull();
        }
  });
  it('takes a bounded number of steps to find, and the same chance finds the same trip', () => {
    const m = model(wantsSteel(2));
    const work = { left: 40 };
    voyages(m, from(m), { pace: 50, work, luck: chance(3) });
    expect(work.left).toBeGreaterThanOrEqual(0);
    const twice = [0, 1].map(() => JSON.stringify(voyageNow(model(wantsSteel(2)), 3)));
    expect(twice[0]).toBe(twice[1]);
  });
  it('follows the prices: other goods as soon as the colony wants others', () => {
    const wants = (good: Good) => {
      const f = at({ colony: { ...COLONY, y: 600 * CELL, bids: priced(good, 2.5, 40) } });
      const m = model(f);
      const { goods, makes } = manifest(m, from(m), 0, 0, 50);
      return [...Object.keys(goods), ...makes.map((k) => k.good)];
    };
    expect(wants('wafer')).toContain('wafer');
    expect(wants('truss')).toEqual(['truss']);
    expect(wants('polymer')).not.toContain('truss');
  });
});

describe('whether it buys something for a trip or makes it', () => {
  // The colony pays well for steel. One steel takes one iron and a third of a carbon.
  const steel = (asks: Partial<Record<Good, number>>, over: Partial<Facts> = {}) => {
    const f = quiet(wantsSteel(3));
    const m = model({ ...f, asks: { ...f.asks, ...Object.fromEntries(Object.entries(asks).map(([g, share]) => [g, priced(g as Good, share, 150)[g as Good]!])) }, ...over });
    const { goods, makes } = manifest(m, from(m), 0, 0, 5);
    return { bought: goods.steel ?? 0, made: makes.find((k) => k.good === 'steel')?.n ?? 0, iron: goods.iron ?? 0 };
  };
  it('goes by what both would cost it at that moment', () => {
    const dear = steel({ steel: 1.5, iron: 0.8, carbon: 0.8 });
    const cheap = steel({ steel: 0.6, iron: 1.5, carbon: 1.5 });
    expect(dear.made).toBeGreaterThan(0);
    expect(cheap).toMatchObject({ made: 0, iron: 0 });
    expect(cheap.bought).toBeGreaterThan(0);
  });
  it('makes only as much as its machines have time for on the way, and buys the rest', () => {
    const { made, bought } = steel({ steel: 1.5, iron: 0.8, carbon: 0.8 });
    expect(made).toBeLessThan(36);
    expect(bought).toBeGreaterThan(0);
    // Without a machine there is no choice.
    expect(steel({ steel: 1.5, iron: 0.8, carbon: 0.8 }, { ship: { ...at().ship, fabs: [] } })).toMatchObject({ made: 0, iron: 0 });
  });
  it('counts ore that it has already at what somebody would pay for it', () => {
    const aboard = { iron: 60, carbon: 20 };
    const f = quiet(wantsSteel(3));
    const sells = (share: number) => ({ ...f.bids, iron: priced('iron', share, 150).iron!, carbon: priced('carbon', share, 150).carbon! });
    const asks = { steel: 1.1, iron: 9, carbon: 9 };
    // Nobody wants the ore, so steel of it costs next to nothing.
    expect(steel(asks, { aboard, bids: sells(0.3) })).toMatchObject({ iron: 0, made: expect.any(Number) });
    expect(steel(asks, { aboard, bids: sells(0.3) }).made).toBeGreaterThan(0);
    // Somebody pays three times the usual price for it. Then it sells the ore and buys the steel.
    expect(steel(asks, { aboard, bids: sells(3) })).toMatchObject({ iron: 0, made: 0 });
    expect(steel(asks, { aboard, bids: sells(3) }).bought).toBeGreaterThan(0);
  });
});

describe('the rest of a match in its head', () => {
  it('brings more with beds when people wait and pay, and not when nobody pays for them', () => {
    const none = { ...base.ship.care };
    const gain = (fares: Ladder, beds: boolean) => {
      const f = at({ colony: { ...COLONY, y: 600 * CELL, fares } });
      return season(model({ ...f, ship: { ...f.ship, care: beds ? f.ship.care : none } }), 0).gain;
    };
    expect(gain([[20_000, 20]], true)).toBeGreaterThan(gain([[20_000, 20]], false) * 1.1);
    expect(gain([], true)).toBeCloseTo(gain([], false), -3);
  });
  it('takes a bounded number of steps, brings nothing after the end, and says what the ship is short of', () => {
    const f = at();
    const look = season(model(f), 0);
    expect(look.work).toBeLessThanOrEqual(WORK);
    expect(look.trips).toBeGreaterThan(0);
    expect(look.strains.beds).toBeGreaterThan(0);
    expect(season(model({ ...f, left: 60 }), 0).gain).toBeLessThan(look.gain / 4);
  });
});

const defOf = (type: ModuleType) => MODULES[type] as ModuleDef;
const STRAINS = { beds: 1, hold: 0.5, fly: 0.5, dig: 0.5, hands: 0.3, power: 0.2, make: 0.4, care: 0.2 };
/** Ships that come out when a rival goes on changing its own lists. */
function dreams(seed: number, rounds: number) {
  const pool: ModuleType[][] = [];
  const found: { rooms: ModuleType[]; names: string[] }[] = [];
  for (let i = 0; i < rounds; i++) {
    const luck = chance(seed * 1000 + i);
    const rooms = complete(COLONY_STARTER.modules, invent(pool, STRAINS, i % 5 === 0, luck));
    const names = rooms.length ? layOut(COLONY_STARTER.modules, rooms) : null;
    if (!names) continue;
    found.push({ rooms, names });
    pool.unshift(rooms);
    pool.length = Math.min(pool.length, 6);
  }
  return found;
}
describe('ships that a rival makes up', () => {
  const all = [1, 2, 3].flatMap((seed) => dreams(seed, 40));
  it('can be built and fly after every single step', () => {
    expect(all.length).toBeGreaterThan(60);
    for (const { names } of all) {
      const ship: Placed[] = [...COLONY_STARTER.modules];
      for (const name of names) {
        ship.push(...foundBy(name)!.modules);
        const layout = inspect(ship);
        expect(layout.issues, names.join(' + ')).toEqual([]);
        expect(layout.operational && layout.mobile, names.join(' + ')).toBe(true);
      }
    }
  });
  it('have air for every bed, and power and hands for what is in them, as far as the list goes', () => {
    const before = strainOf(COLONY_STARTER.modules);
    for (const { rooms, names } of all) {
      const ship = [...COLONY_STARTER.modules, ...names.flatMap((n) => foundBy(n)!.modules)];
      const sum = (of: (d: ModuleDef) => number) => ship.reduce((n, m) => n + of(defOf(m.type)), 0);
      if (rooms.length >= 14) continue;
      expect(sum((d) => d.air?.people ?? 0)).toBeGreaterThanOrEqual(sum((d) => d.berths ?? 0));
      expect(strainOf(ship).power).toBeGreaterThanOrEqual(Math.min(0.95, before.power) - 1e-9);
    }
  });
  it('are many different ones, with rooms and mixtures that no plan has, and the same chance makes the same', () => {
    const mixes = new Set(all.map(({ rooms }) => [...rooms].sort().join()));
    expect(mixes.size).toBeGreaterThan(40);
    expect(new Set(all.flatMap(({ rooms }) => rooms)).size).toBeGreaterThan(12);
    expect(dreams(2, 25).map(({ names }) => names.join('+'))).toEqual(dreams(2, 25).map(({ names }) => names.join('+')));
  });
  it('begin with a machine if the ship has none, for that makes the parts of the others', () => {
    const names = layOut(COLONY_STARTER.modules, complete(COLONY_STARTER.modules, ['cabin', 'cabin', 'fab1']))!;
    expect(foundBy(names[0])!.modules.some((m) => m.type === 'fab1')).toBe(true);
    // Beds and the air for them come together.
    const beds = names.filter((n) => foundBy(n)!.modules.some((m) => m.type === 'cabin'));
    expect(beds).toHaveLength(2);
    for (const n of beds) expect(foundBy(n)!.modules.some((m) => m.type === 'oxygen')).toBe(true);
  });
});

describe('rooms that it has decided on', () => {
  it('are dropped when they do not pay any more, but not after one bad look', () => {
    const state = colonyMatch({ seed: 1, minutes: 30, seats: 2, humans: 0 });
    const mind = newColonyMind('search');
    state.corps[0].mind = mind;
    state.corps[1].mind = newColonyMind('search');
    // It begins anew once it has seen its ship.
    while (state.tick < 100) step(state);
    // Nobody sells enough for a machine of that kind, and it could never pay for one.
    Object.assign(mind.colony, { chosen: layOut(COLONY_STARTER.modules, ['fab3']), drafts: newDrafts(), since: state.tick });
    const doubts: number[] = [];
    while (!mind.colony.drafts!.dropped && state.tick < 3000) {
      step(state);
      const n = mind.colony.drafts!.doubts ?? 0;
      if (n && n !== doubts.at(-1)) doubts.push(n);
    }
    expect(doubts).toEqual([1, 2]);
    expect(mind.colony.drafts!.dropped).toBe(1);
    expect(mind.colony.chosen).toEqual([]);
  }, 30_000);
});
