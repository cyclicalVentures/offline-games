import { OPENING } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { SUPPLY } from '../../../src/games/belt-foundry/core/colony/economy/supply';

/** Numbers that a study can try out for one run, `name:value` with commas between them. Only in memory, before the match is set up. */
export const KNOBS: Record<string, (value: number) => void> = {
  /** Barrels of water and units of food that a new colony has. */
  water: (n) => void (OPENING.stock.water = n),
  food: (n) => void (OPENING.stock.food = n),
  /** Whether the colony holds a store and pays more while nobody comes, and whether its rivals look ahead to when they arrive. 0 or 1. */
  holds: (n) => void (SUPPLY.holds = n === 1),
  foresees: (n) => void (SUPPLY.foresees = n === 1),
};
export function apply(set: string) {
  for (const part of set.split(',').filter(Boolean)) {
    const [name, value] = part.split(':');
    if (!KNOBS[name]) throw Error('No such number: ' + name);
    KNOBS[name](Number(value));
  }
}
