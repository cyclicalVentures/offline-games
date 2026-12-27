import { FABRICATED, GOODS, GOOD_INFO, MODULES, RECIPES, goodsIn, type FabGood, type GameMode, type Good, type ModuleDef, type ModuleType, type Stock } from '../shared';

/** Whole units by position in `GOODS`. The simulation's own form of a `Stock`. */
export type Bag = number[];
export const KINDS = GOODS.length;
/** Goods that a match of this kind knows. They are the first ones of `GOODS`, so this is how far to count. */
export const kindsIn = ({ mode }: { mode: GameMode }) => goodsIn(mode).length;
export const indexOf = Object.fromEntries(GOODS.map((good, i) => [good, i])) as Record<Good, number>;
export const STEEL = indexOf.steel;
/** What each good is worth, in cents, before anyone has traded it. */
export const REFERENCE = GOODS.map((good) => GOOD_INFO[good].reference);

export const bag = (stock: Stock = {}): Bag => GOODS.map((good) => stock[good] ?? 0);
const bagsOf = (key: 'bins' | 'shelf') =>
  Object.fromEntries(Object.entries<ModuleDef>(MODULES).flatMap(([type, def]) => (def[key] ? [[type, bag(def[key])]] : []))) as Partial<Record<ModuleType, Bag>>;
/** What fits in the bins of a room for people, and on the shelf of one that grows something. */
export const BINS = bagsOf('bins');
export const SHELF = bagsOf('shelf');
export function total(b: Bag): number {
  let sum = 0;
  for (let i = 0; i < KINDS; i++) sum += b[i];
  return sum;
}
export function pour(into: Bag, from: Bag, times = 1): Bag {
  for (let i = 0; i < KINDS; i++) into[i] += from[i] * times;
  return into;
}
export function toStock(b: Bag): Stock {
  const stock: Stock = {};
  for (let i = 0; i < KINDS; i++) if (b[i]) stock[GOODS[i]] = b[i];
  return stock;
}

/** Recipes as bags, by position in `GOODS`. Raw goods have none. */
export interface Batch {
  good: number;
  inputs: Bag;
  output: number;
  ticks: number;
  tier: number;
}
export const BATCHES: readonly (Batch | null)[] = GOODS.map((good, i) => {
  const recipe = (FABRICATED as readonly Good[]).includes(good) ? RECIPES[good as FabGood] : null;
  return (
    recipe && {
      good: i,
      inputs: bag(recipe.inputs),
      output: recipe.output,
      ticks: recipe.seconds * 10,
      tier: recipe.tier,
    }
  );
});
