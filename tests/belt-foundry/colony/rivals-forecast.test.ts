import { afterEach, describe, expect, it } from 'vitest';
import { GOODS, type Good } from '../../../src/games/belt-foundry/shared';
import { SUPPLY, ahead, usesOf, type Receipt } from '../../../src/games/belt-foundry/core/colony/economy/supply';
import type { Ladder } from '../../../src/games/belt-foundry/core/rivals/colony/facts';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony';
import { ladderAt, later, needOf, type Need } from '../../../src/games/belt-foundry/core/rivals/colony/forecast';
import { apply, cargoFor, model, options, plan, root, trip } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { read } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { colonyMatch } from './fixture';
import { COLONY, facts } from './rivals-facts';

const on = { ...SUPPLY };
afterEach(() => void Object.assign(SUPPLY, on));
const W = GOODS.indexOf('water');
/** 10 barrels go in a minute, and it has money. The exchange sells for 10 cr. */
const need = (stock: number, over: Partial<Need> = {}): Need => ({ good: W, stock, use: { must: 10, more: 0, floor: 0 }, base: 1000, urgent: 1, most: 8000, purse: 2_000_000, coming: [], others: 0, ...over });
const base = facts();
const scene = (what: Need | null, bids: Ladder, left = 2400) =>
  facts({ left, cash: 200_000, lodes: [], asks: { ...base.asks, water: [[1000, 60]] }, colony: { ...COLONY, y: far, fares: [], bids: { water: bids }, ...(what && { needs: [what] }) } });
/** As far out as a full ship needs for about ten minutes, from here by way of the exchange. */
const far = (() => {
  let y = 1_000_000;
  for (; y < 40_000_000; y += 200_000) {
    const m = model(facts({ colony: { ...COLONY, y } }));
    const n = apply(m, root(m), { do: 'sell', station: 0 }) ?? root(m);
    const at = { ...n, ...m.facts.stations[0], have: n.have.map((k, i) => (i === W ? 55 : k)) };
    if (trip(m, root(m), m.facts.stations[0]) + 12 + 55 / 2.5 + trip(m, at, m.facts.colony!) >= 600) break;
  }
  return y;
})();

const facts1 = (view: ReturnType<typeof viewFor>) => {
  const mind = newColonyMind();
  const s = colonySurvey(view, mind)!;
  return read(view, mind, s.ship, s, 2000).colony!.needs!;
};

describe('what is left when a ship arrives', () => {
  it('goes minute by minute, so that what comes late does not hide the time without', () => {
    const use = { must: 10, more: 0, floor: 0 };
    const at = (minute: number): Receipt[] => [{ at: minute, n: 45 }];
    expect(ahead(28, use, 6, at(1))).toEqual({ stock: 13, dry: 0, out: null });
    const late = ahead(28, use, 6, at(5));
    expect(late.stock).toBeCloseTo(35);
    expect(late.dry).toBeCloseTo(2.2);
    expect(late.out).toBeCloseTo(2.8);
    // The sum of all that comes and goes would say 13 both times.
  });
  it('counts what people drink, what farms take for their food and what is made for sale once each', () => {
    const folk = { people: 20, workers: 20, farms: 4, food: 1000, water: 1000, makes: false };
    // 10 to drink. The farms grow what is eaten, 12 food, no more than that, and take half as much water.
    const eats = usesOf(W, folk);
    expect(eats.must).toBeGreaterThan(10);
    expect(eats.must).toBeLessThanOrEqual(10 + 4 * 2);
    expect(eats.more).toBe(0);
    const makes = usesOf(W, { ...folk, makes: true });
    expect(makes.must).toBe(eats.must);
    expect(makes.more).toBeCloseTo(20 * 1.2);
    // That stops while there is still a store for people.
    expect(ahead(makes.floor + 5, makes, 1).stock).toBeGreaterThan(makes.floor - makes.must);
    expect(usesOf(W, { ...folk, people: 0 }).must).toBeLessThan(eats.must);
  });
});

describe('a rival that thinks of carrying water', () => {
  it('looks at it although today nobody pays enough: 90 barrels, 10 a minute, ten minutes away', () => {
    const today: Ladder = [[1100, 60]];
    const m = model(scene(need(90), today));
    const goods = cargoFor(m, root(m));
    expect(goods?.water).toBeGreaterThan(20);
    // The same planner gets to compare it with everything else, and here it pays.
    expect(options(m, root(m)).some((a) => a.do === 'load' && a.goods.water)).toBe(true);
    const loaded = apply(m, root(m), { do: 'load', station: 0, goods: goods! })!;
    const there = apply(m, loaded, { do: 'land' })!;
    expect(there.t).toBeGreaterThan(500);
    expect(there.t).toBeLessThan(750);
    expect(there.cash).toBeGreaterThan(50_000);
    expect(plan(m, 0)!.acts.map((a) => a.do)).toEqual(['load', 'land']);
    // By today's bid it never came up.
    const before = model(scene(null, today));
    expect(cargoFor(before, root(before))).toBeNull();
  });
  it('leaves it when enough comes before it, however high the bid is today', () => {
    const today: Ladder = [[5000, 90]];
    const m = model(scene(need(90, { coming: [{ at: 3, n: 300 }] }), today));
    expect(cargoFor(m, root(m))).toBeNull();
    expect(options(m, { ...root(m), have: GOODS.map((g) => (g === 'water' ? 50 : 0)) }).some((a) => a.do === 'land')).toBe(false);
    // What comes after it does not count yet.
    const after = model(scene(need(90, { coming: [{ at: 30, n: 300 }] }), today));
    expect(cargoFor(after, root(after))?.water).toBeGreaterThan(20);
  });
  it('sees a larger store run out as well, as soon as a trip takes that long, although nobody asks for any now', () => {
    const goods = (stock: number) => {
      const m = model(scene(need(stock), []));
      return cargoFor(m, root(m))?.water ?? 0;
    };
    expect(goods(500)).toBe(0);
    expect(goods(180)).toBeGreaterThan(20);
    expect(goods(120)).toBeGreaterThanOrEqual(goods(180));
  });
  it('does not count on all of it when others may be faster, nor on money that the colony does not have', () => {
    const lands = (what: Partial<Need>) => {
      const m = model(scene(need(90, what), []));
      const n = apply(m, root(m), { do: 'load', station: 0, goods: { water: 50 } })!;
      return apply(m, n, { do: 'land' })?.cash ?? -Infinity;
    };
    expect(lands({ others: 3 })).toBeLessThan(lands({}));
    expect(lands({ purse: 20_000 })).toBeLessThan(lands({}) - 50_000);
    expect(lands({ most: 1000 })).toBeLessThanOrEqual(lands({}));
  });
  it('makes water of ice on the way when it has a machine, and never more than its ice, its time and its room allow', () => {
    const ship = { ...base.ship, fabs: [1] as const };
    const ice = (over: object) => {
      const f = scene(need(60), []);
      const m = model({ ...f, ship: { ...f.ship, ...ship }, asks: { ...f.asks, water: [], ice: [[400, 60]] }, ...over });
      return { m, goods: cargoFor(m, root(m)) };
    };
    const { m, goods } = ice({});
    // Eleven slots of five barrels each, at four barrels for one piece of ice.
    expect(goods?.ice).toBeGreaterThanOrEqual(12);
    expect(goods!.ice! * 4).toBeLessThanOrEqual(12 * 5);
    const there = apply(m, apply(m, root(m), { do: 'load', station: 0, goods: goods! })!, { do: 'land' })!;
    expect(there.cash).toBeGreaterThan(0);
    const [left, sold] = [there.have[GOODS.indexOf('ice')], there.landed[W]];
    expect(sold).toBeLessThanOrEqual((goods!.ice! - left) * 4);
    // Without a machine ice is of no use to anybody there.
    expect(ice({ ship: base.ship }).goods).toBeNull();
  });
  it('expects the price to go on rising while nobody comes, less so with others about, and not past what the colony can pay', () => {
    const seen = { people: 14, workers: 14, farms: 4, food: 200, water: 120, makes: false, cash: 5_000_000 };
    const at = (others: number, minutes: number, cash = seen.cash) => {
      const what = needOf(W, { ...seen, cash }, 200, [], [], others);
      return ladderAt(what, [], later(what, what.stock, 0, minutes * 60), minutes * 60)[0]?.[0] ?? 0;
    };
    // At ten minutes the store is empty and the price is as high as the colony can go.
    const rises = [3, 6, 8, 10].map((minutes) => at(0, minutes));
    rises.forEach((price, i) => i && expect(price).toBeGreaterThan(rises[i - 1]));
    expect(at(0, 14)).toBeLessThanOrEqual(at(0, 10));
    expect(at(3, 14)).toBeLessThan(at(0, 14));
    expect(at(0, 20, 500_000)).toBeLessThan(at(0, 20) / 1.5);
    // The rule that the colony goes by is the same one, so without it nothing climbs.
    SUPPLY.holds = false;
    expect(at(0, 14)).toBeLessThanOrEqual(200 * 4.5);
  });
  it('knows no more than the board at the colony shows to everybody', () => {
    const state = colonyMatch({ seats: 2, humans: 0 });
    const view = viewFor(state, 0);
    const read1 = facts1(view);
    // What the colony remembers about its prices, what it plans and what others have aboard is not in the view, so it changes nothing.
    state.colony!.town.supply = { [W]: { urgent: 9000, quiet: 30, had: 0, base: 900 } };
    state.accounts[1].stock[0][W] += 500;
    expect(facts1(viewFor(state, 0))).toEqual(read1);
    expect(read1.map(({ stock }) => stock)).toEqual([view.colony!.town.stock.water, view.colony!.town.stock.food]);
    expect(read1[0].others).toBe(1);
  });
  it('sells each barrel once: a second load gets less for its water', () => {
    const m = model(scene(need(60), []));
    const full = (n: ReturnType<typeof root>) => ({ ...n, have: GOODS.map((g: Good) => (g === 'water' ? 60 : 0)) });
    const first = apply(m, full(root(m)), { do: 'land' })!;
    const second = apply(m, { ...full(first), x: first.x, y: first.y }, { do: 'land' })!;
    expect(second.cash - first.cash).toBeLessThan(first.cash);
  });
});
