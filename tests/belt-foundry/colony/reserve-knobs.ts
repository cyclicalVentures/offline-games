import { CELL } from '../../../src/games/belt-foundry/shared';
import { OPENING } from '../../../src/games/belt-foundry/core/colony/economy/numbers';

/** The rules since the colony looks ahead. A copy of an older version has no such file, and then these switches do nothing there. */
const supply = (await import('../../../src/games/belt-foundry/core/colony/economy/supply').catch(() => null))?.SUPPLY;

/** Older copies have the distance in a constant that nobody can change. */
const out = ((await import('../../../src/games/belt-foundry/core/colony/setup')) as { OUT?: { colony: number; reach: number } }).OUT;

/** What rivals think of rooms that still count when the match is over. */
const keeps = ((await import('../../../src/games/belt-foundry/core/rivals/colony/yard')) as { KEEPS?: { price: number } }).KEEPS;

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
  far: (n) => void (out && Object.assign(out, { colony: n * CELL, reach: (n + 800) * CELL })),
};
export function apply(set: string) {
  for (const part of set.split(',').filter(Boolean)) {
    const [name, value] = part.split(':');
    if (!KNOBS[name]) throw Error('No such number: ' + name);
    KNOBS[name](Number(value));
  }
}
