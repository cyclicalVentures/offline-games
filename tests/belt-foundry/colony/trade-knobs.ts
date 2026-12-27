import type { Good } from '../../../src/games/belt-foundry/shared';
import { OPENING } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { MARKET } from '../../../src/games/belt-foundry/core/colony/market';
import { CONTRACTS, FIRMS, MAKERS } from '../../../src/games/belt-foundry/core/rules';

const PARTS: readonly Good[] = ['control', 'truss', 'motor', 'exchanger', 'battery', 'radar', 'powerAssembly'];
/**
 * Numbers of the market that a study can try out for one run, `name:value` with commas between them. It changes them in memory before
 * the match is set up, and only in the process of the study.
 */
export const KNOBS: Record<string, (value: number) => void> = {
  /** How far makers follow the cost of ingredients, from 0 to 1. */
  follows: (n) => void (MARKET.follows = n),
  /** Units of each part that the makers want on top of what they have. */
  wants: (n) => void (MARKET.wants = Object.fromEntries(PARTS.map((good) => [good, n]))),
  /** Units of each part that the makers have on top of what they always have. */
  deep: (n) => Object.assign(MARKET.stock, Object.fromEntries(PARTS.map((good) => [good, n]))),
  /** Settlers who live in the colony from the start. */
  founders: (n) => void (OPENING.people = n),
  /** Credits of the outside buyers. */
  outside: (n) => void (MARKET.outside = n * 100),
  /** How far below and above their own value the makers buy and sell, as a part of what it is now. */
  spread: (n) => MAKERS.forEach((m) => Object.assign(m, { spread: m.spread * n })),
  /** Factories in the match. */
  firms: (n) => Object.assign(FIRMS, { count: () => n }),
  /** Seconds between two contracts. */
  wait: (n) => Object.assign(CONTRACTS, { wait: n * 10 }),
};
export function apply(set: string) {
  for (const part of set.split(',').filter(Boolean)) {
    const [name, value] = part.split(':');
    if (!KNOBS[name]) throw Error('No such number: ' + name);
    KNOBS[name](Number(value));
  }
}
