import { CREDIT, TICK_RATE } from './units';

export const RAW = ['iron', 'copper', 'silica', 'ice', 'carbon', 'stellium'] as const;
/**
 * Every recipe's inputs appear before it, so one pass in reverse expands any bill of materials. Saved matches and
 * messages know a good by its place in this list, so a new one always goes to the end, see `addGoods`.
 */
const PARTS = [
  'steel',
  'wire',
  'coolant',
  'polymer',
  'wafer',
  'control',
  'truss',
  'motor',
  'exchanger',
  'battery',
  'radar',
  'core',
  'nav',
  'powerAssembly',
] as const;
/** Only in a colony match, see `goodsIn`: what people live on, and what only the colony makes. */
export const SUPPLIES = ['water', 'food', 'cultures', 'lattice'] as const;
// The first 24 positions are also used in journals and depot reservations.
export const MADE = [...PARTS, 'niu'] as const;
export const GOODS = [...RAW, ...PARTS, ...SUPPLIES, 'niu'] as const;
export type RawGood = (typeof RAW)[number];
export type MadeGood = (typeof MADE)[number];
export type SupplyGood = (typeof SUPPLIES)[number];
export type Good = RawGood | MadeGood | SupplyGood;
/** The union of the two modes. NIUs are a Warp recipe only. Use canFabricate for eligibility. */
export const FABRICATED = [...MADE, 'water'] as const;
export type FabGood = (typeof FABRICATED)[number];
/** Whole units of each good. A missing good is zero. */
export type Stock = Partial<Record<Good, number>>;

/** Executed units only. The market combines all exchanges. Colony trades
 * are separate, named from the colony's point of view. */
export const VOLUME_TICKS = 15 * 60 * TICK_RATE;
export interface TradeVolume {
  market: Stock;
  colonyBuys: Stock;
  colonySells: Stock;
}

/** Which fabricator a recipe needs at least. Higher ones run every lower recipe too. */
export type Tier = 1 | 2 | 3;

/** Seconds it takes to set up a fabricator of each kind for another recipe. */
export const CHANGE: Readonly<Record<Tier, number>> = { 1: 0, 2: 10, 3: 30 };
/**
 * Ticks before a fabricator can begin with a good, if that is chosen now. Nothing for its first one, and nothing for the one
 * it is set up for: a change to that one which is under way goes on as it is. Host, screens and rivals all ask this.
 */
export const changeTime = <G>({ tier, set }: { tier: Tier; set: G | null }, good: G | null): number =>
  set === null || good === null || good === set ? 0 : CHANGE[tier] * TICK_RATE;

export interface Recipe {
  good: FabGood;
  inputs: Stock;
  /** Units finished by one batch. */
  output: number;
  /** Seconds at the first tier that can make it. See baseSeconds for batch work. */
  seconds: number;
  tier: Tier;
}

const recipe = (good: FabGood, tier: Tier, output: number, seconds: number, inputs: Stock): Recipe => ({
  good,
  inputs,
  output,
  seconds,
  tier,
});

type Recipes = Readonly<Record<FabGood, Recipe>>;
const LATEST: Recipes = {
  steel: recipe('steel', 1, 6, 6, { iron: 6, carbon: 2 }),
  wire: recipe('wire', 1, 8, 6, { copper: 4 }),
  coolant: recipe('coolant', 1, 6, 6, { ice: 4 }),
  polymer: recipe('polymer', 1, 6, 7, { carbon: 4, silica: 2 }),
  wafer: recipe('wafer', 1, 6, 8, { silica: 4, carbon: 2 }),
  control: recipe('control', 2, 4, 10, { wire: 4, wafer: 4, polymer: 2 }),
  truss: recipe('truss', 2, 4, 10, { steel: 6, polymer: 2 }),
  motor: recipe('motor', 2, 4, 12, { steel: 2, wire: 8, wafer: 2 }),
  exchanger: recipe('exchanger', 2, 4, 13, { steel: 6, coolant: 4, motor: 2 }),
  battery: recipe('battery', 2, 4, 14, { steel: 3, polymer: 4, coolant: 2 }),
  radar: recipe('radar', 3, 4, 16, { wire: 4, wafer: 6, control: 4, motor: 2 }),
  // Four at a time, so that the many cores of a warp drive take Stellium first of all, and not a mountain of common parts.
  core: recipe('core', 3, 4, 60, { steel: 6, control: 4, exchanger: 4, battery: 2, stellium: 8 }),
  nav: recipe('nav', 3, 4, 60, { radar: 4, control: 4, battery: 4, stellium: 8 }),
  powerAssembly: recipe('powerAssembly', 3, 4, 20, { wire: 10, truss: 4, control: 4, stellium: 2 }),
  // Warp has no Colony. Build the lattice substrate in the same Fab III batch.
  niu: recipe('niu', 3, 1, 36, { steel: 4, wire: 8, wafer: 12, control: 4, stellium: 6 }),
  water: recipe('water', 1, 4, 6, { ice: 1 }),
};
/** What matches go on with that began before motors and batteries were each made of three basic goods. */
const FORMER: Recipes = {
  ...LATEST,
  motor: recipe('motor', 2, 4, 12, { steel: 4, wire: 4, control: 2 }),
  battery: recipe('battery', 2, 4, 14, { wire: 4, polymer: 4, wafer: 2, coolant: 2 }),
};
/** List 1 used the same ingredients and nominal durations but all rooms worked at one speed. */
const UNIFORM: Recipes = { ...LATEST };
/** List 2 scales work and machine speed together at the first eligible tier. Automation still took a core and its NIU. */
const NEURAL: Recipes = { ...LATEST };
/** From list 3 every ship can automate. NIUs and Automation Cores are neither made, traded nor built. */
export const RECIPE_LIST = 3;
/** The recipes in force, see `playBy`. */
export let RECIPES = LATEST;
export const tieredFabs = () => RECIPES === LATEST || RECIPES === NEURAL;
/** Whether automation is free in the match in force. Earlier matches keep their cores and NIUs until they end. */
export const freeAutomation = () => RECIPES === LATEST;
const SPEED: Readonly<Record<Tier, number>> = { 1: 1, 2: 2, 3: 4 };
export const fabSpeed = (tier: Tier) => tieredFabs() ? SPEED[tier] : 1;
/** Standard machine seconds. For example a motor needs 24, so II takes 12 s and III takes 6 s. */
export const baseSeconds = (r: Recipe) => r.seconds * fabSpeed(r.tier);
export const batchSeconds = (r: Recipe, tier: Tier) => baseSeconds(r) / fabSpeed(tier);
/**
 * What only the colony makes, out of goods that it has. No fabricator can. `inputs` go into one unit.
 * The NIU uses the stock of finished lattice here. Its separate ship recipe is for Warp alone.
 */
export const COLONY_RECIPES: Readonly<Record<'cultures' | 'lattice' | 'niu', Stock>> = {
  niu: { lattice: 1, control: 2, wafer: 4 },
  cultures: { water: 6, carbon: 8, polymer: 2 },
  lattice: { stellium: 6, wafer: 8, wire: 8, steel: 4, control: 2 },
};

/** Units of a good in one stack. A storage slot holds one stack. */
export const STACK = 20;
const SMALL_STACKS: Partial<Record<Good, number>> = { water: 5, food: 5 };
export const stackSize = (good: Good): number => SMALL_STACKS[good] ?? STACK;
/** Slots that so many units of each good take. */
export const slotsFor = (stock: Stock) => GOODS.reduce((n, good) => n + Math.ceil((stock[good] ?? 0) / stackSize(good)), 0);

export interface GoodInfo {
  name: string;
  ticker: string;
  /** 0 is mined. Each step of manufacturing adds one. */
  step: number;
  /**
   * An opening value in cents, used to seed quotes and plans. It is never a
   * market price. Prices come only from executed orders.
   */
  reference: number;
}

const names: Record<Good, [name: string, ticker: string]> = {
  iron: ['Iron ore', 'FE'],
  copper: ['Copper ore', 'CU'],
  silica: ['Silica', 'SI'],
  ice: ['Ice', 'ICE'],
  carbon: ['Carbon', 'C'],
  stellium: ['Stellium', 'ST'],
  steel: ['Steel', 'STL'],
  wire: ['Wire', 'WIR'],
  coolant: ['Coolant', 'CLT'],
  polymer: ['Polymer', 'PLY'],
  wafer: ['Wafer', 'WFR'],
  control: ['Control assembly', 'CTL'],
  truss: ['Structural truss', 'TRS'],
  motor: ['Motor', 'MTR'],
  exchanger: ['Heat exchanger', 'HEX'],
  battery: ['Battery', 'BAT'],
  radar: ['Radar', 'RDR'],
  core: ['Reactor core', 'COR'],
  nav: ['Navigation array', 'NAV'],
  powerAssembly: ['Power assembly', 'PWR'],
  water: ['Water', 'H2O'],
  food: ['Food', 'FOD'],
  cultures: ['Engineered cultures', 'CUL'],
  niu: ['Neural Intelligence Unit', 'NIU'],
  lattice: ['Quantum energy lattice', 'QEL'],
};

const rawReference: Record<RawGood, number> = {
  iron: 6,
  copper: 8,
  silica: 8,
  ice: 4,
  carbon: 6,
  stellium: 30,
};

/** In credits. Four units of food take two of water, energy and a room with cultures. */
const FOOD_VALUE = 4;
const infoWith = (recipes: Recipes): Readonly<Record<Good, GoodInfo>> => {
  const credits = { ...rawReference } as Record<Good, number>;
  const tier = Object.fromEntries(RAW.map((good) => [good, 0])) as Record<Good, number>;
  const made = (good: Good, inputs: Stock, output: number) => {
    const used = GOODS.filter((input) => inputs[input]);
    const value = used.reduce((sum, input) => sum + credits[input] * inputs[input]!, 0);
    credits[good] = Math.ceil((value * 128) / (output * 100));
    tier[good] = 1 + Math.max(...used.map((input) => tier[input]));
  };
  for (const good of FABRICATED) made(good, recipes[good].inputs, recipes[good].output);
  // It grows from water, in a greenhouse or on the colony's farms.
  credits.food = FOOD_VALUE;
  tier.food = tier.water + 1;
  for (const good of ['cultures', 'lattice'] as const) made(good, COLONY_RECIPES[good], 1);
  return Object.fromEntries(
    GOODS.map((good) => {
      const [name, ticker] = names[good];
      return [good, { name, ticker, step: tier[good], reference: credits[good] * CREDIT }];
    }),
  ) as Record<Good, GoodInfo>;
};
const INFO = new Map([LATEST, NEURAL, UNIFORM, FORMER].map((recipes) => [recipes, infoWith(recipes)]));
export let GOOD_INFO = INFO.get(RECIPES)!;
/** Like RECIPES, selected before simulation or display. Zero denotes an unnumbered old match. */
export let ROOM_PRICES: number | undefined;

/**
 * A match goes on with the recipes it began with, and with the values that follow from them. Whatever moves a match on or
 * looks at one says so first, and until the next one does, everything goes by the recipes of that match. Without a match the
 * latest ones count. What is worked out from recipes and kept has to be kept for each list, see `perRecipes`.
 */
export function playBy(project?: { recipes?: number; prices?: number }) {
  ROOM_PRICES = project ? project.prices ?? 0 : undefined;
  RECIPES = !project || project.recipes === RECIPE_LIST ? LATEST : project.recipes === 2 ? NEURAL : project.recipes ? UNIFORM : FORMER;
  GOOD_INFO = INFO.get(RECIPES)!;
}
/** Something that follows from the recipes in force. It is worked out once for each list. */
export function perRecipes<T>(work: () => T): () => T {
  const known = new Map<Recipes, T>();
  return () => {
    if (!known.has(RECIPES)) known.set(RECIPES, work());
    return known.get(RECIPES)!;
  };
}

export const isGood = (value: unknown): value is Good => (GOODS as readonly unknown[]).includes(value);
export const isRaw = (good: Good): good is RawGood => (RAW as readonly Good[]).includes(good);
export const units = (stock: Stock) => GOODS.reduce((sum, good) => sum + (stock[good] ?? 0), 0);

/** Adds `times` copies of `more` to `stock` and returns it. */
export function addStock(stock: Stock, more: Stock, times = 1): Stock {
  for (const good of GOODS) if (more[good]) stock[good] = (stock[good] ?? 0) + more[good]! * times;
  return stock;
}

export interface Expansion {
  /** Mined units needed. */
  raw: Stock;
  /** Whole batches of each recipe. Surplus from rounding up stays as real stock. */
  batches: Partial<Record<MadeGood, number>>;
  /** Batch times summed at the first eligible tier for each recipe, in seconds. */
  machineSeconds: number;
}

/** Works a bill of materials back to raw units in whole, pooled batches. */
export function expand(bill: Stock, onHand: Stock = {}): Expansion {
  const need = addStock({}, bill);
  const batches: Expansion['batches'] = {};
  let machineSeconds = 0;
  const short = (good: Good) => Math.max(0, (need[good] ?? 0) - (onHand[good] ?? 0));
  for (let i = MADE.length - 1; i >= 0; i--) {
    const good = MADE[i];
    const recipe = RECIPES[good];
    const count = Math.ceil(short(good) / recipe.output);
    if (!count) continue;
    batches[good] = count;
    machineSeconds += count * recipe.seconds;
    addStock(need, recipe.inputs, count);
  }
  const raw: Stock = {};
  for (const good of RAW) if (short(good)) raw[good] = short(good);
  return { raw, batches, machineSeconds };
}

/** What whole batches make beyond a bill and beyond what other batches use up. */
export function leftovers(bill: Stock, { batches }: Expansion): Stock {
  const left: Stock = {};
  for (const good of MADE)
    if (batches[good]) {
      left[good] = (left[good] ?? 0) + batches[good]! * RECIPES[good].output;
      addStock(left, RECIPES[good].inputs, -batches[good]!);
    }
  addStock(left, bill, -1);
  return Object.fromEntries(MADE.flatMap((good) => (left[good]! > 0 ? [[good, left[good]!]] : [])));
}

/** An exact fraction in lowest terms. */
export type Ratio = readonly [n: number, d: number];
const ratio = (n: number, d: number): Ratio => {
  let [a, b] = [n, d];
  while (b) [a, b] = [b, a % b];
  return [n / a, d / a];
};
export const times = ([n, d]: Ratio, k: number) => (n * k) / d;

/**
 * Mined units in one unit of a good, averaged over many batches and exact. Null when the recipes
 * run in a circle or an ingredient cannot be had, so that nobody shows a number that means nothing.
 */
export function rawIn(
  good: Good,
  recipes: Partial<Record<Good, Pick<Recipe, 'inputs' | 'output'>>> = RECIPES,
  above: readonly Good[] = [],
): Partial<Record<RawGood, Ratio>> | null {
  if (isRaw(good)) return { [good]: [1, 1] };
  const recipe = recipes[good];
  if (!recipe || !(recipe.output > 0) || above.includes(good)) return null;
  const sum: Partial<Record<RawGood, Ratio>> = {};
  for (const input of GOODS) {
    const n = recipe.inputs[input];
    if (!n) continue;
    const part = rawIn(input, recipes, [...above, good]);
    if (!part) return null;
    for (const raw of RAW) {
      const [a, b] = part[raw] ?? [0, 1];
      if (!a) continue;
      const [c, d] = sum[raw] ?? [0, 1];
      const e = b * recipe.output;
      sum[raw] = ratio(c * e + a * n * d, d * e);
    }
  }
  return sum;
}
