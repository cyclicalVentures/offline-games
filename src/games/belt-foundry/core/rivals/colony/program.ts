import { GOODS, GOOD_INFO, MADE, RECIPES, addStock, expand, type Good, type MadeGood, type Stock, type Tier } from '../../../shared';
import { bidsBy, billCost } from './depth';
import type { Facts, Ladder } from './facts';
import { paysSoon } from './forecast';
import { proceeds } from './prices';

/**
 * What its fabricators should make to sell. Ore can be sold as it is, so a recipe is only of use as far as what comes out
 * brings more than what goes in, for as many units as somebody buys, and what brings most for a second of work comes first.
 */
export interface Program {
  /** Goods to make for sale, the best first. */
  makes: { good: MadeGood; n: number }[];
  /** Cents that one more unit of each good is worth to this company. */
  worth: Record<Good, number>;
  /** Cents that one more second of a machine brings. Nothing while they have time to spare. */
  spare?: number;
}
/** Seconds ahead that it plans its machines for, and the share of that time that they really run. */
const AHEAD = 360;
const RUNS = 0.6;
/** Barrels that a trip brings, more or less. */
const WATERS = 60;
/** Different goods that it makes at a time. Each needs its own ingredients aboard. */
const KINDS = 3;
/** Goods are as good as this much of their price before they are at a station. */
const FAR = 0.92;
/** Parts that its next rooms lack are worth this much of their usual value. */
const WAITS = 1.5;
/** A recipe has to bring this much more than its ingredients. Setting up, carrying and orders cost something too. */
const BETTER = 1.05;
/** Ore that is not aboard has to be dug first, and in that time its ship could dig something else. That is worth this share of the usual price. */
export const DUG = 0.3;
/** Units of one kind of ore that it sells or uses up at a time. */
const LOT = 30;

/** The book with everything in it that somebody promised to buy soon. */
export function demand(facts: Facts, good: Good): Ladder {
  const soon = facts.promises.filter((p) => p.good === good && p.opens > 0 && p.opens < Math.min(AHEAD * 2, facts.left - 60));
  const bids = bidsBy(facts, good, AHEAD / 2);
  if (!soon.length) return bids;
  return [...bids, ...soon.map((p) => [p.price, p.qty] as const)].sort((a, b) => b[0] - a[0]);
}

interface Making {
  /** Ore for some batches, and the seconds that those take. */
  raw: [Good, number][];
  seconds: number;
  /** The fabricator that it takes, for this or for something that goes into it. */
  tier: Tier;
}
const BATCHES = 4;
/** What goes into each good never changes. */
const MAKING = Object.fromEntries(
  MADE.map((good): [MadeGood, Making] => {
    const { raw, batches, machineSeconds } = expand({ [good]: RECIPES[good].output * BATCHES });
    const tiers = [good, ...(Object.keys(batches) as MadeGood[])].map((g) => RECIPES[g].tier);
    return [good, { raw: Object.entries(raw) as [Good, number][], seconds: machineSeconds / BATCHES, tier: Math.max(...tiers) as Tier }];
  }),
) as Record<MadeGood, Making>;

export function program(facts: Facts): Program {
  const books = Object.fromEntries(GOODS.map((g) => [g, best(demand(facts, g), paysSoon(facts.colony, g, facts.left))])) as Record<Good, Ladder>;
  const sold = Object.fromEntries(GOODS.map((g) => [g, 0])) as Record<Good, number>;
  const price = (g: Good, n: number) => proceeds(books[g], g, sold[g], n) / n;
  const makes: Program['makes'] = [];
  const top = Math.max(0, ...facts.ship.fabs) as Tier | 0;
  let time = facts.ship.fabs.length * Math.min(AHEAD, facts.left) * RUNS;
  /** Cents a batch brings beyond its ore, and the seconds it takes with everything that goes into it. */
  const gain = ({ good, inputs, seconds }: { good: MadeGood; inputs: number; seconds: number }) => {
    const cash = proceeds(books[good], good, sold[good], RECIPES[good].output);
    return cash > inputs * BETTER ? (cash - inputs) / seconds : -Infinity;
  };
  // None of this sells ore, so what goes into something costs the same all the way. Only what it makes sells for less and less.
  const ores = new Map<Good, number>();
  const { depth } = facts;
  /** What it has of something for sale already. It takes the best bids, so every further unit goes to a lower one. */
  const has = (g: Good) => Math.max(0, (facts.aboard[g] ?? 0) + facts.stations.reduce((n, { lying }) => n + (lying[g] ?? 0), 0) - (facts.keeps[g] ?? 0)) + (depth?.waits[g] ?? 0);
  const after = (g: Good, before: number, n: number) => proceeds(books[g], g, before, n) / n;
  // Whatever goes into a machine is not sold, and those are the units that would have brought least.
  const oreCost = (g: Good) => (depth ? (has(g) >= 10 ? after(g, has(g) - 10, 10) : Math.max(after(g, 0, 10), GOOD_INFO[g].reference * DUG)) : Math.max(price(g, 10), GOOD_INFO[g].reference * DUG));
  const oreCosts = (g: Good) => ores.get(g) ?? (ores.set(g, oreCost(g)), ores.get(g)!);
  const can = MADE.filter((good) => MAKING[good].tier <= top).map((good) => {
    const { raw, seconds } = MAKING[good];
    const inputs = raw.reduce((sum, [g, n]) => sum + (n / BATCHES) * oreCosts(g), 0);
    return { good, seconds, inputs, each: gain({ good, inputs, seconds }) };
  });
  let last = 0;
  while (time > 0 && top) {
    let pick: (typeof can)[number] | null = null;
    for (const c of can) {
      if (c.each === -Infinity || (makes.length >= KINDS && !makes.some((m) => m.good === c.good))) continue;
      if (!pick || c.each > pick.each) pick = c;
    }
    if (!pick) break;
    const { good, seconds } = pick;
    last = pick.each;
    const { output } = RECIPES[good];
    const same = makes.find((m) => m.good === good);
    if (same) same.n += output;
    else makes.push({ good, n: output });
    sold[good] += output;
    pick.each = gain(pick);
    time -= Math.max(1, seconds);
  }
  // What something is worth: its own price, or its share of what is made of it.
  const worth = Object.fromEntries(GOODS.map((g) => [g, (depth ? after(g, has(g), LOT) : price(g, 10)) * FAR])) as Record<Good, number>;
  // Any machine makes water of ice on the way to a colony that will be short of it.
  if (facts.colony?.needs && top) worth.ice = Math.max(worth.ice, price('water', WATERS) * RECIPES.water.output * FAR * FAR);
  for (const { good } of [...makes].sort((a, b) => MADE.indexOf(b.good) - MADE.indexOf(a.good))) lift(good, worth, 0);
  // Parts that its next rooms wait for are worth more than what others pay for them, and so is the ore for them.
  for (const good of MADE)
    if (facts.lacks[good] && MAKING[good].tier <= top) {
      const n = Math.ceil(facts.lacks[good]!);
      worth[good] = Math.max(worth[good], depth ? billCost(facts, { [good]: n }) / n : GOOD_INFO[good].reference * WAITS);
      lift(good, worth, 0);
    }
  return { makes, worth, ...(depth && { spare: time <= 0 ? last : 0 }) };
}
/** Ingredients of something that sells well are worth more than their own price, each by the same share. */
function lift(good: MadeGood, worth: Record<Good, number>, deep: number) {
  const { inputs, output } = RECIPES[good];
  const list = Object.entries(inputs) as [Good, number][];
  const usual = list.reduce((sum, [g, n]) => sum + n * GOOD_INFO[g].reference, 0);
  const share = (worth[good] * output * FAR) / usual;
  for (const [g] of list) {
    if (GOOD_INFO[g].reference * share <= worth[g]) continue;
    worth[g] = GOOD_INFO[g].reference * share;
    if (deep < 3 && RECIPES[g as MadeGood]) lift(g as MadeGood, worth, deep + 1);
  }
}
const best = (a: Ladder, b: Ladder | undefined): Ladder => (b?.length ? [...a, ...b].sort((x, y) => y[0] - x[0]) : a);

/** The list of parts for its machines: what it builds next, and then what it makes to sell. */
export const bills = (build: readonly { bill: Stock }[], { makes }: Program): { bill: Stock }[] => [...build, ...makes.map(({ good, n }) => ({ bill: { [good]: n } as Stock }))];
/** Ore that a program still needs, beyond what is there. */
export const oreFor = (list: readonly { bill: Stock }[], stock: Stock): Stock => expand(list.reduce((sum, { bill }) => addStock(sum, bill), {} as Stock), stock).raw;
