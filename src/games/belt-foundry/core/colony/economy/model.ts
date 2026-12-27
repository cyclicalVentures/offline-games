import { clamp } from '../../../shared';
import type { Learned } from '../town-state';
import { BUILDING, EXPORTS, FARE, FARM, FOOD, HOME, IMPORTS, MINUTE, NEEDS, PLAN, WATER } from './numbers';
import { fareFor, flowAt, really } from './response';
import type { Program } from './simplex';

/** All that a plan is made from. What others will do is only expected, and nothing that is expected is ever owned. */
export interface Outlook {
  /** Minutes since the match began. */
  minute: number;
  /** Credits. */
  cash: number;
  /** Units by good. */
  stock: readonly number[];
  people: number;
  /** Those of them who can work. */
  workers: number;
  homes: number;
  farms: number;
  /** People who are aboard ships now, as far as it counts on them. */
  coming: number;
  learned: Learned;
  /** What each good costs at the exchanges now, and what it usually costs, in cents. */
  base: readonly number[];
  usual: readonly number[];
  /** Credits it pays for a person with the usual health and mood. */
  fare: number;
}

/** What a unit of food or water that somebody goes without costs, in credits. More than anything that could be done with the money. */
const LACK = 200;
/** Prices it reckons with, as parts of what a good costs at the exchanges: some come for the first, many for the last. */
const DEALS = [1.25, 1.7] as const;
/** The same for what it sells, as parts of the usual price. */
const SALES = [1.7, 1.15, 0.8] as const;
/** Goods that are left at the end are worth this part of their price, as many as would be used in ten minutes. */
const LEFT = 0.75;
/** A farm that feeds people who live there is worth this many credits to it beyond what it saves by then, for this share of them. */
const SAFE = { farm: 550, share: 0.7 };
/** The money it wants to have left counts for so much more than the rest: enough for ten minutes of food and water. */
const THRIFT = 0.6;
/** Part of what is expected in the first steps that can be here by then. */
const SOON = [0.35, 0.75, 1, 1, 1];

export const GOODS_IN = [...new Set([...IMPORTS, ...EXPORTS.map((e) => e.good)])];
/** People the colony wants to have by a minute. The same line as `wantedBy`. */
const wanted = (minute: number) => Math.max(0, 3 * (minute - FARE.opens));

export interface Model extends Program {
  /** Rows that a unit of a good, a credit or a person that is there now makes looser or tighter. */
  good: Map<number, [row: number, change: number][]>;
  money: [row: number, change: number][];
  person: [row: number, change: number][];
  /** What a person changes in the gain that no limit shows. */
  extra: number;
  at: { homes: number[]; farms: number[]; runs: number[][]; joins: number[] };
}

export function modelOf(o: Outlook): Model {
  const steps = PLAN.steps;
  const K = steps.length;
  const gain: number[] = [];
  const rows: Program['rows'] = [];
  const limits: number[] = [];
  const variable = (worth = 0) => gain.push(worth) - 1;
  const each = <T>(make: (k: number) => T) => steps.map((_, k) => make(k));
  const row = (terms: [number, number][], limit: number) => {
    rows.push(terms);
    limits.push(limit);
    return rows.length - 1;
  };
  const upTo = (list: readonly number[], k: number, factor = 1): [number, number][] => list.slice(0, k + 1).map((v) => [v, factor]);
  const before = (list: readonly number[], k: number, factor = 1): [number, number][] => list.slice(0, k).map((v) => [v, factor]);
  const price = (good: number) => o.base[good] / 100;
  /**
   * How many more units each of these prices moves in a minute than the one before it, and what each of those units costs
   * or brings. A higher price is paid for all of them, and a lower one is taken for all of them.
   */
  const flows = (good: number, base: number, parts: readonly number[]) => {
    let units = 0,
      money = 0;
    return parts.map((usually) => {
      const part = really(o.learned, good, usually);
      const n = Math.max(units, flowAt(o.learned, good, base * part, base));
      const more = { units: n - units, each: n > units ? ((n * part * base) / 100 - money) / (n - units) : 0 };
      units = n;
      money = (n * part * base) / 100;
      return more;
    });
  };
  const bids = new Map(IMPORTS.map((g) => [g, flows(g, o.base[g], DEALS)]));
  const asks = EXPORTS.map(({ good }) => flows(good, o.usual[good], SALES));

  // --- What it can do in each step ---
  const buys = new Map(IMPORTS.map((g) => [g, bids.get(g)!.map((f) => each(() => variable(-f.each)))]));
  const sells = asks.map((list) => list.map((f) => each(() => variable(f.each))));
  const runs = EXPORTS.map(() => each(() => variable()));
  const homes = each(() => variable());
  const farms = each(() => variable());
  const joins: number[] = each((k) => {
    const rest = steps.slice(k + 1).reduce((a, b) => a + b, 0);
    return variable(FARE.wish * (1 - 0.02 * k) - o.fare - LACK * rest * (NEEDS.food + NEEDS.water));
  });
  const eats = each(() => variable(LACK));
  const drinks = each(() => variable(LACK));
  const grows = each(() => variable());

  // --- Goods: whatever is used by the end of a step was there or came by then ---
  const used = new Map<number, (k: number) => [number, number][]>();
  const use = (good: number, terms: (k: number) => [number, number][]) => {
    const old = used.get(good);
    used.set(good, old ? (k) => [...old(k), ...terms(k)] : terms);
  };
  use(FOOD, (k) => [...upTo(eats, k), ...upTo(grows, k, -1)]);
  use(WATER, (k) => [...upTo(drinks, k), ...upTo(grows, k, FARM.water / FARM.food)]);
  for (const [g, n] of HOME) use(g, (k) => upTo(homes, k, n));
  for (const [g, n] of FARM.bill) use(g, (k) => upTo(farms, k, n));
  EXPORTS.forEach(({ good, inputs }, r) => {
    for (const [g, n] of inputs) use(g, (k) => upTo(runs[r], k, n));
    use(good, (k) => [...sells[r].flatMap((s) => upTo(s, k)), ...before(runs[r], k, -1)]);
  });
  for (const [g, tranches] of buys) use(g, (k) => tranches.flatMap((t) => upTo(t, k, -1)));

  /** About what goes in ten minutes at full work, so that it keeps a store of it and no more. */
  const ahead = (g: number) => {
    let n = 0;
    if (g === FOOD) n += o.people * NEEDS.food * 6;
    if (g === WATER) n += o.people * NEEDS.water * 6 + o.farms * FARM.water * 6;
    for (const [h, k] of HOME) if (h === g) n += k * 12;
    for (const [h, k] of FARM.bill) if (h === g) n += k * 2;
    for (const { good, inputs, work } of EXPORTS) {
      const units = (o.workers * MINUTE * 6) / work;
      if (good === g) n += Math.max(6, units);
      for (const [h, k] of inputs) if (h === g) n += k * units;
    }
    return n;
  };
  const good: Model['good'] = new Map();
  for (const g of GOODS_IN) {
    const mine: [number, number][] = each((k) => [row(used.get(g)!(k), o.stock[g]), 1] as [number, number]);
    const last = variable(price(g) * LEFT);
    const made = EXPORTS.findIndex((e) => e.good === g);
    mine.push([row([...used.get(g)!(K - 1), ...(made < 0 ? [] : [[runs[made][K - 1], -1] as [number, number]]), [last, 1]], o.stock[g]), 1]);
    row([[last, 1]], ahead(g));
    good.set(g, mine);
  }

  // --- People ---
  const person: Model['person'] = [];
  const rests = steps.map((_, k) => steps.slice(k).reduce((a, b) => a + b, 0));
  each((k) => {
    const long = steps[k];
    EXPORTS.forEach(({ work }, r) => {
      const rate = (long * MINUTE) / work;
      person.push([row([[runs[r][k], 1], ...before(joins, k, -rate)], o.workers * rate), rate]);
    });
    person.push([row([...upTo(joins, k), ...before(homes, k, -1)], Math.max(0, o.homes - o.people)), -1]);
    row([[homes[k], 1]], (long * MINUTE * BUILDING.homes) / BUILDING.home);
    row([[farms[k], 1]], (long * MINUTE * BUILDING.farms) / BUILDING.farm);
    person.push([row([[eats[k], 1], ...before(joins, k, -long * NEEDS.food)], o.people * long * NEEDS.food), long * NEEDS.food]);
    person.push([row([[drinks[k], 1], ...before(joins, k, -long * NEEDS.water)], o.people * long * NEEDS.water), long * NEEDS.water]);
    row([[grows[k], 1], ...before(farms, k, -long * FARM.food)], o.farms * long * FARM.food);
    // It wants so many by then, and no more than so many come.
    const end = o.minute + steps.slice(0, k + 1).reduce((a, b) => a + b, 0);
    person.push([row(upTo(joins, k), Math.max(0, wanted(end) - o.people)), -1]);
    const open = clamp((end - FARE.opens) / long, 0, 1);
    row([[joins[k], 1]], FARE.most * long * open);
  });

  // Farms for some of those who live there are worth having for their own sake.
  const safe = variable(SAFE.farm);
  row([[safe, 1], ...upTo(farms, K - 1, -1)], 0);
  row([[safe, 1]], Math.max(0, (o.people * NEEDS.food * SAFE.share) / FARM.food - o.farms));

  // --- Others come only so fast ---
  each((k) => {
    for (const [g, tranches] of buys) tranches.forEach((t, i) => row([[t[k], 1]], bids.get(g)![i].units * steps[k] * SOON[k]));
    sells.forEach((tranches, r) => tranches.forEach((t, i) => row([[t[k], 1]], asks[r][i].units * steps[k])));
  });

  // --- Money: never less than nothing at the end of any step ---
  const money: Model['money'] = [];
  const spent = (k: number): [number, number][] => [
    ...[...buys].flatMap(([g, tranches]) => tranches.flatMap((t, i) => upTo(t, k, bids.get(g)![i].each))),
    ...upTo(joins, k, o.fare),
  ];
  const got = (k: number): [number, number][] => sells.flatMap((list, r) => list.flatMap((s, i) => before(s, k, -asks[r][i].each)));
  each((k) => money.push([row([...spent(k), ...got(k)], o.cash), 1]));
  const thrift = variable(THRIFT);
  money.push([row([...spent(K - 1), ...got(K), [thrift, 1]], o.cash), 1]);
  row([[thrift, 1]], 10 * o.people * (NEEDS.food * price(FOOD) + NEEDS.water * price(WATER)) * DEALS[0] + 1000);

  return {
    gain,
    rows,
    limits,
    good,
    money,
    person,
    extra: FARE.wish - LACK * rests[0] * (NEEDS.food + NEEDS.water),
    at: { homes, farms, runs, joins },
  };
}

/** Credits for a person in full health: enough for as many as it wants to come, by what it has learned. */
export function fareNow({ minute, people, coming, learned }: Pick<Outlook, 'minute' | 'people' | 'coming' | 'learned'>): number {
  const short = wanted(minute) - people - coming * FARE.trust;
  return fareFor(learned, 3 + short / FARE.catchUp) / 100;
}