import type { Good } from '../../../src/games/belt-foundry/shared';
import { UPKEEP } from '../../../src/games/belt-foundry/core/colony/economy/upkeep';
import { MARKET } from '../../../src/games/belt-foundry/core/colony/market';
import { DEAF } from '../../../src/games/belt-foundry/core/traders';
import { CONTRACTS, FIRMS, MAKERS } from '../../../src/games/belt-foundry/core/rules';

const PARTS: readonly Good[] = ['control', 'truss', 'motor', 'exchanger', 'battery', 'radar', 'powerAssembly'];
/**
 * Numbers of the market that a study can try out for one run, `name:value` with commas between them. It changes them in memory before
 * the match is set up, and only in the process of the study.
 */
export const KNOBS: Record<string, (value: number) => void> = {
  /** Credits a minute that the colony can spend on parts for its homes and farms. */
  budget: (n) => void (UPKEEP.budget = n * 100),
  /** Minutes in which a home or farm uses up one of each part. */
  lasts: (n) => void (UPKEEP.lasts = n),
  /** With 1 only homes with people in them and farms at work use up parts, and only what is left after food, water and fares pays for them. */
  lived: (n) => void (UPKEEP.lived = !!n),
  /** With 1 nobody learns a price from trades between two companies. */
  deaf: (n) => void (DEAF.on = !!n),
  /** Units of each part that the makers have on top of what they always have. */
  deep: (n) => Object.assign(MARKET.stock, Object.fromEntries(PARTS.map((good) => [good, n]))),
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
