import { describe, expect, it, vi } from 'vitest';
import { FULL, GOODS, fareOf, type Good, type Stock } from '../../../src/games/belt-foundry/shared';
import { bag } from '../../../src/games/belt-foundry/core/bag';
import { stockOf } from '../../../src/games/belt-foundry/core/colony/economy/accounts';
import { grow, kept, workers } from '../../../src/games/belt-foundry/core/colony/economy/growth';
import { fareNow, modelOf, type Outlook } from '../../../src/games/belt-foundry/core/colony/economy/model';
import { CULTURES, EXPORTS, FOOD, LATTICE, MINUTE, PLAN, WATER, WHOLE, usual } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { costNow, reserve, tiersNow } from '../../../src/games/belt-foundry/core/colony/economy/offers';
import { planFrom } from '../../../src/games/belt-foundry/core/colony/economy/plan';
import { learn, newLearned, newMinute } from '../../../src/games/belt-foundry/core/colony/economy/response';
import { settle } from '../../../src/games/belt-foundry/core/colony/economy/settle';
import { Tableau, type Program } from '../../../src/games/belt-foundry/core/colony/economy/simplex';
import { quotesOf, settleArrivals } from '../../../src/games/belt-foundry/core/colony/town';
import { below, roll, streamSeed } from '../../../src/games/belt-foundry/core/random';
import { alone, buy, cashIn, endow, g, hereOf, match, people, sell, wrong } from './economy-hands';

vi.setConfig({ testTimeout: 120_000 });

const outlook = (more: Partial<Outlook> & { goods?: Stock } = {}): Outlook => {
  const { goods = { food: 100, water: 150, steel: 200, wire: 200, wafer: 160, stellium: 60, control: 40, carbon: 200, polymer: 60, truss: 20 }, ...rest } = more;
  const base = GOODS.map((_, i) => usual(i));
  return { minute: 25, cash: 50_000, stock: bag(goods), people: 40, strength: 1, workers: 40, homes: 44, farms: 5, coming: 0, learned: newLearned(), base, fare: 160, ...rest };
};

describe('the solver', () => {
  const best = (p: Program, x: Float64Array) => p.gain.reduce((sum, v, j) => sum + v * x[j], 0);
  it('finds the best plan of a small one', () => {
    // 3x + 5y with x <= 4, 2y <= 12 and 3x + 2y <= 18.
    const p: Program = { gain: [3, 5], rows: [[[0, 1]], [[1, 2]], [[0, 3], [1, 2]]], limits: [4, 12, 18] };
    const t = Tableau.of(p);
    expect(t.solve(20)).toBe(true);
    const x = t.values();
    expect(x[0]).toBeCloseTo(2, 4);
    expect(x[1]).toBeCloseTo(6, 4);
    expect([...t.worth()].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 1.5, 1]);
  });
  it('gives up after so many steps, and when there is no end to it', () => {
    expect(Tableau.of({ gain: [1], rows: [[[0, -1]]], limits: [1] }).solve(20)).toBe(false);
    expect(Tableau.of(modelOf(outlook())).solve(10)).toBe(false);
  });
  it('keeps every limit and leaves nothing on the table, on many made-up ones', () => {
    const streams = { s: streamSeed(1, 's') };
    for (let round = 0; round < 60; round++) {
      const n = 2 + below(streams, 's', 7),
        m = 2 + below(streams, 's', 9);
      const p: Program = {
        gain: Array.from({ length: n }, () => roll(streams, 's') * 10 - 2),
        rows: Array.from({ length: m }, () => Array.from({ length: n }, (_, j) => [j, roll(streams, 's') < 0.6 ? roll(streams, 's') * 5 : 0.1] as [number, number])),
        limits: Array.from({ length: m }, () => below(streams, 's', 50)),
      };
      const t = Tableau.of(p);
      expect(t.solve(500)).toBe(true);
      const x = t.values(),
        y = t.worth();
      p.rows.forEach((row, i) => expect(row.reduce((sum, [j, f]) => sum + f * x[j], 0)).toBeLessThanOrEqual(p.limits[i] + 1e-3));
      // What the plan gains is exactly what its limits are worth, which no other plan can beat.
      expect(best(p, x)).toBeCloseTo(p.limits.reduce((sum, b, i) => sum + b * y[i], 0), 2);
      // Moving along a limit says the same as solving it again.
      const parts = t.copy().along([[0, 1]], 20, 50);
      const more = Tableau.of({ ...p, limits: p.limits.map((b, i) => (i ? b : b + 20)) });
      expect(more.solve(500)).toBe(true);
      expect(best(p, more.values()) - best(p, x)).toBeCloseTo(parts.reduce((sum, [units, worth]) => sum + units * worth, 0), 2);
      parts.forEach(([, worth], i) => i && expect(worth).toBeLessThanOrEqual(parts[i - 1][1] + 1e-6));
    }
  });
});

describe('the plan', () => {
  const offer = (o: Outlook, good: Good) => planFrom(o, 0)!.offers.find((f) => f.good === g[good])!;
  it('pays more for food and water the sooner they run out, before the last of it is gone', () => {
    // 40 people drink 20 a minute and 5 farms take 10. They eat 40, and the farms grow 20 of that.
    const water = [8, 7, 5, 3, 1, 0].map((minutes) => offer(outlook({ goods: { food: 400, water: 30 * minutes } }), 'water'));
    const parts = water.map((o) => o.tiers[0][0] / o.base);
    for (const [i, least] of [1.3, 2, 3, 4.5, 4.5].entries()) expect(parts[i + 1]).toBeGreaterThanOrEqual(least);
    expect(parts[0]).toBeLessThan(2);
    // And not only for a few: everything that is missing for eight minutes is worth a trip.
    const [empty] = water.slice(-1);
    expect(empty.tiers.filter(([price]) => price >= 1.3 * empty.base).reduce((n, [, qty]) => n + qty, 0)).toBeGreaterThanOrEqual(240);
    for (const { tiers } of water) tiers.forEach(([price], i) => i && expect(price).toBeLessThan(tiers[i - 1][0]));
    // Without water the farms grow nothing, so it needs twice as much food.
    const [wet, dry] = [300, 0].map((n) => offer(outlook({ goods: { food: 100, water: n } }), 'food').tiers.filter(([price]) => price >= 2 * usual(FOOD)).reduce((n, [, qty]) => n + qty, 0));
    expect(dry).toBeGreaterThan(wet);
  });
  it('pays more for what is missing to a recipe, and nothing for a heap of it', () => {
    const missing = outlook({ goods: { ...{ food: 100, water: 150, steel: 200, wire: 200, wafer: 160, control: 40, carbon: 200, polymer: 60 }, stellium: 0 } });
    const [most] = offer(missing, 'stellium').tiers[0];
    expect(most).toBeGreaterThan(usual(g.stellium) * 1.3);
    expect(offer(missing, 'wafer').tiers).toEqual([]);
    expect(offer(outlook({ goods: { ...{ food: 100, water: 150, carbon: 5000 } } }), 'carbon').tiers).toEqual([]);
  });
  it('pays for the first half while the other half is only expected', () => {
    // Nothing of any of it is there. All of them have to come, and all of them are wanted.
    const none = outlook({ goods: { food: 200, water: 300 } });
    for (const good of ['stellium', 'wafer', 'wire', 'steel', 'control'] as const) expect(offer(none, good).tiers[0]?.[0], good).toBeGreaterThan(usual(g[good]));
  });
  it('pays less for each further unit and asks more, and never pays more than money can stand', () => {
    for (const o of [outlook(), outlook({ minute: 10, people: 0, workers: 0, homes: 16, farms: 0 }), outlook({ cash: 900 }), outlook({ goods: { cultures: 20, lattice: 10, food: 20 } })])
      for (const { side, tiers } of planFrom(o, 0)!.offers)
        tiers.forEach(([price, n], i) => {
          expect(n).toBeGreaterThan(0);
          expect(Number.isSafeInteger(price) && Number.isSafeInteger(n)).toBe(true);
          if (i) expect(side === 'buy' ? tiers[i - 1][0] - price : price - tiers[i - 1][0]).toBeGreaterThan(0);
        });
  });
  it('always wants food and water before they run out, however poor it is', () => {
    const poor = outlook({ cash: 400, goods: { food: 10, water: 10 }, farms: 0 });
    expect(offer(poor, 'food').tiers[0][0]).toBeGreaterThan(usual(FOOD));
    expect(offer(poor, 'water').tiers[0][0]).toBeGreaterThan(usual(WATER));
    expect(planFrom(poor, 0)!.person).toBe(0);
  });
  it('gets food, water and beds for those who are still on their way', () => {
    const goods = { food: 60, water: 60, steel: 200, wire: 100, polymer: 60, truss: 40 };
    const now = outlook({ people: 10, workers: 10, homes: 12, farms: 2, goods }),
      soon = { ...now, coming: 24 };
    // It expects people to come later anyway. Those who are under way are sooner there, so it pays more for the next units.
    for (const good of ['food', 'water'] as const) {
      expect(offer(soon, good).tiers[0][0], good).toBeGreaterThan(offer(now, good).tiers[0][0]);
      expect(offer(soon, good).tiers.reduce((sum, [, n]) => sum + n, 0), good).toBeGreaterThan(100);
    }
    // 34 people and 12 beds.
    expect(planFrom(soon, 0)!.homes).toBeGreaterThanOrEqual(22);
  });
  it('asks for what it makes about what it costs at the exchanges, wherever that goes', () => {
    for (const part of [1, 1.4]) {
      const base = GOODS.map((_, i) => Math.round(usual(i) * part));
      for (const good of [CULTURES, LATTICE]) {
        const { tiers } = planFrom(outlook({ base, goods: { food: 200, water: 200, cultures: 20, lattice: 10 } }), 0)!.offers.find((f) => f.good === good)!;
        expect(tiers[0][0] / base[good]).toBeGreaterThan(0.5);
        expect(tiers[0][0] / base[good]).toBeLessThan(1.3);
      }
    }
  });
  it('is the same every time', () => {
    expect(planFrom(outlook(), 7)).toEqual(planFrom(outlook(), 7));
  });
  it('keeps an old plan for a while when no new one can be made, and then waits', () => {
    const state = match();
    alone(state, 10);
    const { town } = state.colony!;
    const before = town.plan!;
    const most = PLAN.pivots;
    try {
      (PLAN as { pivots: number }).pivots = 3;
      alone(state, PLAN.every);
      expect(town.plan).toMatchObject({ tick: before.tick, offers: before.offers, failed: 1 });
      alone(state, PLAN.stale + PLAN.every);
      expect(town.plan!.offers).toEqual([]);
      expect(quotesOf(state, state.colony!).bids).toEqual({});
    } finally {
      (PLAN as { pivots: number }).pivots = most;
    }
    alone(state, PLAN.every);
    expect(town.plan!.failed).toBe(0);
    expect(wrong(state)).toEqual([]);
  });
});

describe('a fare', () => {
  it('is the base times health and half of happiness', () => {
    expect(fareOf(10_000, FULL, FULL)).toBe(15_000);
    expect(fareOf(10_000, FULL, 0)).toBe(10_000);
    expect(fareOf(10_000, 0.5 * FULL, 0.5 * FULL)).toBe(7_500);
    expect(fareOf(10_000, 0, 0)).toBe(0);
  });
  it('shares the average of a falling price among all who arrive in the same tick, in any order', () => {
    const next = (ahead: number) => 10_000 - 500 * ahead;
    const all = [...people(4, 0), ...people(2, 1, { health: 0.4 * FULL })];
    const bases = settle(all, next, 1e9);
    expect(bases).toEqual(all.map(() => 8750));
    expect(settle([...all].reverse(), next, 1e9)).toEqual(bases);
  });
  it('is less for all of them when the money is short, and never more than there is', () => {
    const all = people(5);
    const bases = settle(all, () => 10_000, 20_000);
    expect(new Set(bases).size).toBe(1);
    const paid = all.reduce((sum, a, i) => sum + fareOf(bases[i]!, a.health, a.happiness), 0);
    expect(paid).toBeLessThanOrEqual(20_000);
    expect(paid).toBeGreaterThan(19_900);
    expect(settle(all, () => 10_000, 0)).toEqual(all.map(() => null));
  });
  it('leaves those aboard who want more, and gives the others what is right without them', () => {
    const next = (ahead: number) => 10_000 - 1000 * ahead;
    const all = [...people(2, 0, { least: 9_600 }), ...people(2, 1)];
    // Together 8500. Without the two who want 9600, 9500 for the others.
    expect(settle(all, next, 1e9)).toEqual([null, null, 9_500, 9_500]);
  });
  it('rises when too few come and falls when enough do', () => {
    const learned = newLearned();
    const at = (n: number, coming = 0) => fareNow({ minute: 30, people: n, homes: 99, coming, learned, cash: 40_000, strength: 1 });
    expect(at(40)).toBeGreaterThan(at(60));
    expect(at(60)).toBeGreaterThan(at(75));
    expect(at(40, 20)).toBeLessThan(at(40));
  });
  it('is never more than the colony could pay all who are still to come, and little while its own people go hungry', () => {
    const learned = { ...newLearned(), fare: 20_000 };
    const at = (cash: number, strength = 1, homes = 30) => fareNow({ minute: 40, people: 20, homes, coming: 0, learned, cash, strength });
    // 70 are missing, and 30 more come in the next ten minutes.
    expect(at(20_000)).toBeCloseTo((20_000 * 0.7) / 100);
    expect(at(50_000)).toBeGreaterThan(at(20_000));
    expect(at(50_000, 0.7)).toBeCloseTo(at(50_000) / 2);
    expect(at(50_000, 0.2)).toBeCloseTo(at(50_000) / 10);
    expect(at(0)).toBe(0);
    // Somebody without a bed is still welcome, for less.
    expect(at(50_000, 1, 20)).toBeCloseTo(at(50_000) * 0.4);
  });
});

describe('the colony', () => {
  it('begins with what it has and pays for all of it out of that', () => {
    const state = match();
    const all = cashIn(state);
    expect(wrong(state)).toEqual([]);
    alone(state, 10 * MINUTE);
    const bases = settleArrivals(state, state.colony!, people(4));
    expect(bases.every((b) => b! > 0)).toBe(true);
    expect(state.accounts[0].cash - state.accounts[1].cash).toBe(bases.reduce((sum: number, b) => sum + fareOf(b!, FULL, 0.7 * FULL), 0));
    // With the one who lived there before.
    expect(state.colony!.town.people).toBe(5);
    const { n, cash } = sell(state, 1, 'steel', 5);
    expect(n).toBe(5);
    expect(cash).toBeGreaterThan(0);
    expect(cashIn(state)).toBe(all);
    expect(wrong(state)).toEqual([]);
  });
  it('takes nobody before it opens, and pays each good its own price until it has enough', () => {
    const state = match();
    alone(state, 5 * MINUTE);
    expect(settleArrivals(state, state.colony!, people(3))).toEqual([null, null, null]);
    alone(state, 5 * MINUTE);
    let last = Infinity,
      sold = 0;
    for (;;) {
      const { n, cash } = sell(state, 0, 'steel', 5);
      if (!n) break;
      expect(cash / n).toBeLessThanOrEqual(last);
      last = cash / n;
      sold += n;
    }
    expect(sold).toBeGreaterThan(20);
    expect(sold).toBeLessThan(1000);
    expect(sell(state, 0, 'motor', 5)).toEqual({ n: 0, cash: 0 });
    expect(wrong(state)).toEqual([]);
  });
  it('keeps to the limit of a company, and sells only what it has to those who can pay', () => {
    const state = match();
    endow(state, { cultures: 4, lattice: 3 });
    alone(state, 10 * MINUTE);
    const [[price]] = tiersNow(hereOf(state), g.steel, 'buy');
    expect(sell(state, 0, 'steel', 5, price + 1).n).toBe(0);
    expect(sell(state, 0, 'steel', 5, price).n).toBe(5);
    const openingCash = state.accounts[0].cash - 5 * price;
    expect(openingCash).toBe(1000_00);
    state.accounts[0].cash = 100_000_00;
    state.ledger.cashStart += 100_000_00 - openingCash - 5 * price;
    const has = stockOf(hereOf(state), LATTICE);
    expect(buy(state, 0, 'lattice', 5).n).toBe(Math.min(5, has));
    const { cash } = state.accounts[1];
    const { n, cash: paid } = buy(state, 1, 'cultures', 500);
    expect(paid).toBeLessThanOrEqual(cash);
    expect(n).toBeGreaterThan(0);
    expect(wrong(state)).toEqual([]);
  });
  it('never spends what it needs for food and water on anything else', () => {
    const state = match();
    const { town } = state.colony!;
    alone(state, 12 * MINUTE);
    town.people = 80;
    const spare = 2_000_00;
    const { cash } = state.accounts[town.account];
    state.accounts[town.account].cash = reserve(town) + spare;
    state.ledger.cashStart -= cash - reserve(town) - spare;
    alone(state, PLAN.every);
    let spent = 0;
    for (const good of ['steel', 'wire', 'wafer', 'stellium', 'truss', 'control', 'carbon', 'polymer'] as const)
      for (let k = 0; k < 300; k++) spent += sell(state, 0, good, 5).cash;
    expect(spent).toBeLessThanOrEqual(spare);
    expect(sell(state, 0, 'food', 5).n).toBe(5);
    expect(wrong(state)).toEqual([]);
  });

  it('eats a unit a minute for each person and drinks half a barrel, to the last half', () => {
    const state = match();
    const { town } = state.colony!;
    Object.assign(town, { people: 7, plan: { tick: 0, offers: [], homes: 0, farms: 0, makes: [false, false], person: 0, coming: 0, cash: 1000, failed: 0 } });
    endow(state, { food: 500, water: 500 });
    const here = hereOf(state);
    const [food, water] = [stockOf(here, FOOD), stockOf(here, WATER)];
    for (let i = 0; i < 9 * MINUTE; i++) {
      state.tick++;
      grow(here);
    }
    expect(food - stockOf(here, FOOD)).toBe(63);
    // 31 and a half. The half is owed.
    expect(water - stockOf(here, WATER)).toBe(31);
    expect(town.owed.water).toBe(MINUTE / 2);
    expect(wrong(state)).toEqual([]);
  });
  it('makes 2 cultures and 1 lattice a minute for ten healthy people with a home, and nothing without the goods', () => {
    const make = (people: number, strength: number, goods: Stock, minutes = 10) => {
      const state = match();
      const { town } = state.colony!;
      Object.assign(town, { people, strength, homes: 100, farms: 0, plan: { tick: 0, offers: [], homes: 0, farms: 0, makes: [true, true], person: 0, coming: 0, cash: 1000, failed: 0 } });
      endow(state, goods);
      const here = hereOf(state);
      for (let i = 0; i < minutes * MINUTE; i++) {
        state.tick++;
        grow(here);
        for (const { good } of EXPORTS) {
          // Somebody buys them right away.
          const n = stockOf(here, good);
          state.accounts[town.account].stock[here.station][good] = 0;
          state.ledger.stations[here.station].taken[good] += n;
          state.ledger.exported[good] += n;
        }
      }
      expect(wrong(state)).toEqual([]);
      return town.made;
    };
    const all = { food: 2000, water: 2000, carbon: 2000, polymer: 500, stellium: 600, wafer: 800, wire: 800, steel: 400, control: 200 };
    expect(make(20, WHOLE, all)).toEqual([40, 20]);
    // One lattice short of its stellium: 12 units are enough for two.
    expect(make(20, WHOLE, { ...all, stellium: 12 })[1]).toBe(2);
    expect(make(0, WHOLE, all)).toEqual([0, 0]);
    // Without food nobody is strong for long.
    expect(make(20, WHOLE, { ...all, food: 0 }, 20)[0]).toBeLessThan(60);
  });
  it('keeps water for its people and its farms before any of it goes into something for sale', () => {
    const state = match();
    const { town } = state.colony!;
    Object.assign(town, { people: 40, homes: 100, farms: 2, plan: { tick: 0, offers: [], homes: 0, farms: 0, makes: [true, true], person: 0, coming: 4, cash: 1000, failed: 0 } });
    endow(state, { food: 1000, carbon: 500, polymer: 200 });
    // 44 people and 2 farms for as long as a ship takes. Farms rest while there is plenty of food.
    expect(kept(town, WATER)).toBe(10 * 22 + 10 * 4);
    endow(state, { water: 200 });
    const here = hereOf(state);
    const [cultures, water] = [stockOf(here, CULTURES), stockOf(here, WATER)];
    for (let i = 0; i < 3 * MINUTE; i++) {
      state.tick++;
      grow(here);
    }
    // Nothing of the last 260 went into cultures. After that they only drank.
    expect(stockOf(here, CULTURES) - cultures).toBeGreaterThan(5);
    expect(water - 6 * (stockOf(here, CULTURES) - cultures)).toBeGreaterThanOrEqual(260);
    expect(town.strength).toBe(WHOLE);
    expect(wrong(state)).toEqual([]);
  });
  it('takes everybody who is alive, for less when there is no bed for them', () => {
    const state = match();
    alone(state, 14 * MINUTE);
    const { town } = state.colony!;
    const beds = town.homes;
    const [first] = settleArrivals(state, state.colony!, people(1));
    // The first settler of all has a bed as well.
    const rest = settleArrivals(state, state.colony!, people(beds - 2, 1));
    const none = settleArrivals(state, state.colony!, people(5, 0));
    expect([...rest, ...none].every((b) => b !== null)).toBe(true);
    expect(none[0]!).toBeLessThan(first! / 2);
    expect(town.people).toBe(beds + 5);
    // Whoever wants more than that stays aboard.
    expect(settleArrivals(state, state.colony!, people(2, 0, { least: first! }))).toEqual([null, null]);
    expect(wrong(state)).toEqual([]);
  });
  it('builds homes and farms out of real goods, and only then has room for more people', () => {
    const state = match();
    const { town } = state.colony!;
    endow(state, { steel: 400, wire: 200, polymer: 200, truss: 40, control: 20, cultures: 12, food: 300, water: 300 });
    alone(state, 10 * MINUTE);
    settleArrivals(state, state.colony!, people(12));
    alone(state, 10 * MINUTE);
    expect(town.homes).toBeGreaterThan(16);
    expect(town.farms).toBeGreaterThan(0);
    expect(wrong(state)).toEqual([]);
    expect(workers({ people: 30, strength: WHOLE, homes: 16 })).toBe(16);
    expect(workers({ people: 30, strength: WHOLE / 2, homes: 40 })).toBe(15);
  });
  it('learns to pay more when nobody comes, and to ask for less when nobody buys', () => {
    const state = match();
    const { town } = state.colony!;
    const fill = (units: number, came: number) => {
      town.learned = newLearned();
      town.minutes = Array.from({ length: 14 }, () => ({ ...newMinute(), fare: 12_000, people: came, parts: { [g.steel]: 1300, [CULTURES]: 1200 }, units: { [g.steel]: units, [CULTURES]: units } }));
      for (let i = 0; i < 6; i++) learn(town);
      return structuredClone(town.learned);
    };
    const few = fill(0, 0),
      many = fill(60, 9);
    expect(few.fare).toBeGreaterThan(12_000);
    expect(many.fare).toBeLessThan(12_000);
    expect(few.goods[g.steel]).toBeLessThan(1000);
    expect(many.goods[g.steel]).toBeGreaterThan(1000);
    expect(few.goods[CULTURES]).toBeLessThan(1000);
  });
  it('believes an order at the exchange only half', () => {
    const { books } = match();
    const steel = g.steel;
    books[steel].asks = [{ limit: usual(steel) * 50 } as (typeof books)[number]['asks'][number]];
    expect(costNow(books[steel], steel)).toBeLessThanOrEqual(usual(steel) * 1.4);
  });
});
