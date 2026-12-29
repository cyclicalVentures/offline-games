import { GOODS, GOOD_INFO, MADE, RECIPES, addStock, baseSeconds, expand, fabSpeed, perRecipes, tieredFabs, type Expansion, type Good, type MadeGood, type Stock, type Tier } from '../../../shared';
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

/** The book with everything in it that somebody promised to buy soon. */
export function demand(facts: Facts, good: Good): Ladder {
  const soon = facts.promises.filter((p) => p.good === good && p.opens > 0 && p.opens < Math.min(AHEAD * 2, facts.left - 60));
  if (!soon.length) return facts.bids[good];
  return [...facts.bids[good], ...soon.map((p) => [p.price, p.qty] as const)].sort((a, b) => b[0] - a[0]);
}

/** Parallel processing time before setup and hauling. Only eligible machines can share advanced work.
 * The tightest tier sets a lower bound even when all machines can help with the intermediates. */
export function productionSeconds(batches: Expansion['batches'], fabs: readonly Tier[]): number {
  const work = [0, 0, 0, 0];
  const capacity = [0, 0, 0, 0];
  for (const good of Object.keys(batches) as MadeGood[]) {
    const r = RECIPES[good];
    work[r.tier] += batches[good]! * baseSeconds(r);
  }
  for (const t of fabs) capacity[t] += fabSpeed(t);
  let seconds = 0, required = 0, available = 0;
  for (let t = 3; t > 0; t--) {
    required += work[t];
    available += capacity[t];
    if (required) seconds = Math.max(seconds, required / available);
  }
  return seconds;
}

interface Making {
  batches: Expansion['batches'];
  /** Ore for some batches, and the seconds that those take. */
  raw: [Good, number][];
  seconds: number;
  /** The fabricator that it takes, for this or for something that goes into it. */
  tier: Tier;
}
const BATCHES = 4;
/** What goes into each good never changes in a match. */
const making = perRecipes(() => Object.fromEntries(
  MADE.map((good): [MadeGood, Making] => {
    const { raw, batches, machineSeconds } = expand({ [good]: RECIPES[good].output * BATCHES });
    const tiers = [good, ...(Object.keys(batches) as MadeGood[])].map((g) => RECIPES[g].tier);
    return [good, { batches, raw: Object.entries(raw) as [Good, number][], seconds: machineSeconds / BATCHES, tier: Math.max(...tiers) as Tier }];
  }),
) as Record<MadeGood, Making>);

export function program(facts: Facts): Program {
  const books = Object.fromEntries(GOODS.map((g) => [g, best(demand(facts, g), paysSoon(facts.colony, g, facts.left))])) as Record<Good, Ladder>;
  const sold = Object.fromEntries(GOODS.map((g) => [g, 0])) as Record<Good, number>;
  const price = (g: Good, n: number) => proceeds(books[g], g, sold[g], n) / n;
  const makes: Program['makes'] = [];
  const all = making();
  const top = Math.max(0, ...facts.ship.fabs) as Tier | 0;
  let time = facts.ship.fabs.length * Math.min(AHEAD, facts.left) * RUNS;
  /** Cents a batch brings beyond its ore, and the seconds it takes with everything that goes into it. */
  const gain = ({ good, inputs, seconds }: { good: MadeGood; inputs: number; seconds: number }) => {
    const cash = proceeds(books[good], good, sold[good], RECIPES[good].output);
    return cash > inputs * BETTER ? (cash - inputs) / seconds : -Infinity;
  };
  // None of this sells ore, so what goes into something costs the same all the way. Only what it makes sells for less and less.
  const ores = new Map<Good, number>();
  const oreCosts = (g: Good) => ores.get(g) ?? (ores.set(g, Math.max(price(g, 10), GOOD_INFO[g].reference * 0.3)), ores.get(g)!);
  const can = MADE.filter((good) => good !== 'niu' && all[good].tier <= top).map((good) => {
    const { raw, batches } = all[good];
    // The budget above is in machine-seconds, so convert parallel time back to that unit.
    const seconds = tieredFabs() ? productionSeconds(batches, facts.ship.fabs) * facts.ship.fabs.length / BATCHES : all[good].seconds;
    const inputs = raw.reduce((sum, [g, n]) => sum + (n / BATCHES) * oreCosts(g), 0);
    return { good, seconds, inputs, each: gain({ good, inputs, seconds }) };
  });
  while (time > 0 && top) {
    let pick: (typeof can)[number] | null = null;
    for (const c of can) {
      if (c.each === -Infinity || (makes.length >= KINDS && !makes.some((m) => m.good === c.good))) continue;
      if (!pick || c.each > pick.each) pick = c;
    }
    if (!pick) break;
    const { good, seconds } = pick;
    const { output } = RECIPES[good];
    const same = makes.find((m) => m.good === good);
    if (same) same.n += output;
    else makes.push({ good, n: output });
    sold[good] += output;
    pick.each = gain(pick);
    time -= Math.max(1, seconds);
  }
  // What something is worth: its own price, or its share of what is made of it.
  const worth = Object.fromEntries(GOODS.map((g) => [g, price(g, 10) * FAR])) as Record<Good, number>;
  // Any machine makes water of ice on the way to a colony that will be short of it.
  if (facts.colony?.needs && top) worth.ice = Math.max(worth.ice, price('water', WATERS) * RECIPES.water.output * FAR * FAR);
  for (const { good } of [...makes].sort((a, b) => MADE.indexOf(b.good) - MADE.indexOf(a.good))) lift(good, worth, 0);
  // Parts that its next rooms wait for are worth more than what others pay for them, and so is the ore for them.
  for (const good of MADE)
    if (facts.lacks[good] && all[good].tier <= top) {
      worth[good] = Math.max(worth[good], GOOD_INFO[good].reference * WAITS);
      lift(good, worth, 0);
    }
  return { makes, worth };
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
