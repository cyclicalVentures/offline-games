import { CELL, GOOD_INFO, MODULES, type Good, type Stock } from '../../../src/games/belt-foundry/shared';
import { MAKERS } from '../../../src/games/belt-foundry/core/rules';
import { OPENING } from '../../../src/games/belt-foundry/core/colony/economy/numbers';

/** The rules since the colony looks ahead. A copy of an older version has no such file, and then these switches do nothing there. */
const supply = (await import('../../../src/games/belt-foundry/core/colony/economy/supply').catch(() => null))?.SUPPLY;

/** Older copies have the distance in a constant that nobody can change. */
const out = ((await import('../../../src/games/belt-foundry/core/colony/setup')) as { OUT?: { colony: number; reach: number } }).OUT;

/** What rivals think of rooms that still count when the match is over. */
const keeps = ((await import('../../../src/games/belt-foundry/core/rivals/colony/yard')) as { KEEPS?: { price: number } }).KEEPS;

const ORES: readonly Good[] = ['iron', 'copper', 'carbon', 'silica', 'ice'];

/** Makers of the market have so many percent of what they usually have of some goods, and room and money for that. The money is new. */
function trades(list: readonly Good[], n: number) {
  for (const maker of MAKERS as unknown as { stock: Stock; cash: number; capacity: number }[]) {
    const goods = Object.entries(maker.stock) as [Good, number][];
    const usual = goods.reduce((sum, [good, k]) => sum + k * GOOD_INFO[good].reference, 0);
    let more = 0,
      worth = 0;
    for (const [good, k] of goods) {
      if (!list.includes(good)) continue;
      maker.stock[good] = Math.round((k * n) / 100);
      more += maker.stock[good]! - k;
      worth += (maker.stock[good]! - k) * GOOD_INFO[good].reference;
    }
    maker.capacity += 2 * more;
    maker.cash = Math.round(maker.cash * (1 + worth / usual));
  }
}

/** Numbers that a study can try out for one run, `name:value` with commas between them. Only in memory, before the match is set up. */
export const KNOBS: Record<string, (value: number) => void> = {
  /** Barrels of water and units of food that a new colony has. */
  water: (n) => void (OPENING.stock.water = n),
  food: (n) => void (OPENING.stock.food = n),
  /** Whether the colony holds a store and pays more while nobody comes, and whether its rivals look ahead to when they arrive. 0 or 1. */
  holds: (n) => void (supply && (supply.holds = n === 1)),
  foresees: (n) => void (supply && (supply.foresees = n === 1)),
  /** People who live there when a match begins, and cells from the middle of the belt to the colony. Ships can fly 800 further. */
  people: (n) => void ((OPENING as { people?: number }).people = n),
  /** The share of what a room cost that rivals count as still theirs at the end, in percent. */
  counts: (n) => void (keeps && (keeps.price = n / 100)),
  /** What a Drill II, a Fabricator II and a medium engine take, and how much ore the exchanges want, with the money for it. Both in percent of the usual. */
  big: (n) => {
    for (const type of ['bigDrill', 'fab2', 'mediumThruster'] as const) {
      const bom: Stock = MODULES[type].bom;
      for (const good of Object.keys(bom) as Good[]) bom[good] = Math.ceil((bom[good]! * n) / 100);
    }
  },
  /** A Drill II of nothing but steel and wire, which a Fabricator I makes, for this share of its usual price in percent. */
  plain: (n) => {
    const bom: Stock = MODULES.bigDrill.bom;
    const all = (Object.entries(bom) as [Good, number][]).reduce((sum, [good, k]) => sum + k * GOOD_INFO[good].reference, 0) * (n / 100);
    for (const good of Object.keys(bom) as Good[]) delete bom[good];
    bom.steel = Math.round((all * 0.7) / GOOD_INFO.steel.reference);
    bom.wire = Math.round((all * 0.3) / GOOD_INFO.wire.reference);
  },
  ore: (n) => trades(ORES, n),
  /** The same for steel, of which they then have that much more as well. */
  steel: (n) => trades(['steel'], n),
  far: (n) => void (out && Object.assign(out, { colony: n * CELL, reach: (n + 800) * CELL })),
};
export function apply(set: string) {
  for (const part of set.split(',').filter(Boolean)) {
    const [name, value] = part.split(':');
    if (!KNOBS[name]) throw Error('No such number: ' + name);
    KNOBS[name](Number(value));
  }
}
