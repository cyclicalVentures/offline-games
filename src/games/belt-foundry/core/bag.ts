import { FABRICATED, GOODS, GOOD_INFO, MODULES, RECIPES, TICK_RATE, baseSeconds, fabSpeed, freeAutomation, goodsIn, perRecipes, playBy, type FabGood, type GameMode, type Good, type ModuleDef, type ModuleType, type ProjectSpec, type Stock, type Tier } from '../shared';

/** Whole units by position in `GOODS`. The simulation's own form of a `Stock`. */
export type Bag = number[];
export const KINDS = GOODS.length;
/** Number of tradable goods. Warp skips the four Colony goods before NIU. */
export const kindsIn = ({ mode }: { mode: GameMode }) => goodsIn(mode).length;
export const indexOf = Object.fromEntries(GOODS.map((good, i) => [good, i])) as Record<Good, number>;
export const STEEL = indexOf.steel;
export const tradable = (state: StateMode, g: number) => goodsIn(state.mode).includes(GOODS[g]);
type StateMode = { mode: GameMode };
export const bookAt = ({ mode }: StateMode, i: number) => indexOf[goodsIn(mode)[i]];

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
  /** Standard units of work in tenths of a second. */
  ticks: number;
  tier: Tier;
}
const batches = perRecipes((): readonly (Batch | null)[] => GOODS.map((good, i) => {
  const recipe = (FABRICATED as readonly Good[]).includes(good) ? RECIPES[good as FabGood] : null;
  return (
    recipe && {
      good: i,
      inputs: bag(recipe.inputs),
      output: recipe.output,
      ticks: baseSeconds(recipe) * TICK_RATE,
      tier: recipe.tier,
    }
  );
}));
const references = perRecipes(() => GOODS.map((good) => GOOD_INFO[good].reference));
const batchesIn = (mode: GameMode) => perRecipes(() => batches().map((b, i) =>
  i === indexOf.niu && (mode === 'colony' || freeAutomation()) ? null : b));
const byMode = { warp: batchesIn('warp'), colony: batchesIn('colony') };
export let BATCHES = byMode.warp();
/** Length at full power and crew. A half tick is carried across identical batches. */
export const batchTicks = (batch: Batch, tier: Tier) => batch.ticks / fabSpeed(tier);
export const cycleTicks = (duration: number, half?: true) => half ? Math.floor(duration) : Math.ceil(duration);
/** What each good is worth, in cents, before anyone has traded it. */
export let REFERENCE = references();
/** From here on everything goes by the recipes of this match, see `playBy`. Whatever moves one on or looks at one begins with it. */
export function goBy({ project, mode }: { mode?: GameMode; project: Pick<ProjectSpec, 'recipes' | 'prices'> }) {
  playBy(project);
  BATCHES = byMode[mode ?? 'warp']();
  REFERENCE = references();
}
