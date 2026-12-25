import { CREDIT } from './units';

export const RAW = ['iron', 'copper', 'silica', 'ice', 'carbon', 'stellium'] as const;
/** Every recipe's inputs appear before it, so one pass in reverse expands any bill of materials. */
export const MADE = [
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
] as const;
export const GOODS = [...RAW, ...MADE] as const;
export type RawGood = (typeof RAW)[number];
export type MadeGood = (typeof MADE)[number];
export type Good = RawGood | MadeGood;
/** Whole units of each good. A missing good is zero. */
export type Stock = Partial<Record<Good, number>>;

export type Sector =
  'metalworks' | 'chemical' | 'electronics' | 'mechanical' | 'advancedElectronics' | 'systems';

export interface Recipe {
  good: MadeGood;
  inputs: Stock;
  /** Units finished by one batch. */
  output: number;
  seconds: number;
  sector: Sector;
}

const recipe = (
  good: MadeGood,
  sector: Sector,
  output: number,
  seconds: number,
  inputs: Stock,
): Recipe => ({ good, inputs, output, seconds, sector });

export const RECIPES: Readonly<Record<MadeGood, Recipe>> = {
  steel: recipe('steel', 'metalworks', 3, 6, { iron: 3, carbon: 1 }),
  wire: recipe('wire', 'metalworks', 4, 5, { copper: 2 }),
  coolant: recipe('coolant', 'chemical', 3, 6, { ice: 2 }),
  polymer: recipe('polymer', 'chemical', 3, 8, { carbon: 2, silica: 1 }),
  wafer: recipe('wafer', 'electronics', 3, 9, { silica: 2, carbon: 1 }),
  control: recipe('control', 'electronics', 2, 12, { wire: 2, wafer: 2, polymer: 1 }),
  truss: recipe('truss', 'mechanical', 2, 12, { steel: 3, polymer: 1 }),
  motor: recipe('motor', 'mechanical', 2, 15, { steel: 2, wire: 2, control: 1 }),
  exchanger: recipe('exchanger', 'mechanical', 2, 16, { steel: 3, coolant: 2, motor: 1 }),
  battery: recipe('battery', 'advancedElectronics', 2, 18, { wire: 2, polymer: 2, wafer: 1, coolant: 1 }),
  radar: recipe('radar', 'advancedElectronics', 2, 20, { wire: 2, wafer: 3, control: 2, motor: 1 }),
  core: recipe('core', 'systems', 1, 30, { steel: 3, control: 2, exchanger: 2, battery: 1, stellium: 1 }),
  nav: recipe('nav', 'systems', 1, 35, { radar: 2, control: 2, battery: 2, stellium: 1 }),
};

export interface GoodInfo {
  name: string;
  ticker: string;
  /** 0 is mined. Each factory step adds one. */
  tier: number;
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
};

const rawReference: Record<RawGood, number> = {
  iron: 6,
  copper: 8,
  silica: 8,
  ice: 4,
  carbon: 6,
  stellium: 30,
};

export const GOOD_INFO: Readonly<Record<Good, GoodInfo>> = (() => {
  const credits = { ...rawReference } as Record<Good, number>;
  const tier = Object.fromEntries(RAW.map((good) => [good, 0])) as Record<Good, number>;
  for (const good of MADE) {
    const { inputs, output } = RECIPES[good];
    const used = GOODS.filter((input) => inputs[input]);
    const value = used.reduce((sum, input) => sum + credits[input] * inputs[input]!, 0);
    credits[good] = Math.ceil((value * 128) / (output * 100));
    tier[good] = 1 + Math.max(...used.map((input) => tier[input]));
  }
  return Object.fromEntries(
    GOODS.map((good) => {
      const [name, ticker] = names[good];
      return [good, { name, ticker, tier: tier[good], reference: credits[good] * CREDIT }];
    }),
  ) as Record<Good, GoodInfo>;
})();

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
  /** Batch time added up over every machine, in seconds. */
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
