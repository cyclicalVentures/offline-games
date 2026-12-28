import { CELL, COLONY_STARTER, GOODS, GOOD_INFO, handlingOf, type Good } from '../../../src/games/belt-foundry/shared';
import { NOBODY } from '../../../src/games/belt-foundry/core/rivals/colony/people';
import { NO_CARE, type Care, type Facts, type Ladder } from '../../../src/games/belt-foundry/core/rivals/colony/facts';

/** A made up match for trying the planner out: two stations, two rocks, and a colony far outside if a test wants one. */
export const CARE: Care = { beds: 4, air: 4, airWater: 0.2, seats: 5, stalls: 1, halls: 0 };
const book = (share: number, qty: number) => Object.fromEntries(GOODS.map((g) => [g, [[Math.round(GOOD_INFO[g].reference * share), qty]]])) as unknown as Record<Good, Ladder>;
export const COLONY = { x: 0, y: 2000 * CELL, reach: 40 * CELL, bids: {}, asks: {}, fares: [[20_000, 8]] as Ladder, grows: 0.05, climbs: 0, opens: 0, walks: 1 };
export function facts(over: Partial<Facts> = {}): Facts {
  return {
    left: 1200,
    cash: 60_000,
    ship: { x: 500 * CELL, y: 0, handling: handlingOf(COLONY_STARTER.modules, 0), laden: handlingOf(COLONY_STARTER.modules, 0), load: 0, slots: 12, size: 12, cuts: 1.5, carries: 2.5, fabs: [], care: NO_CARE },
    aboard: {},
    stations: [
      { x: 270 * CELL, y: 0, reach: 40 * CELL, lying: {}, waiting: 0, comes: 0 },
      { x: -270 * CELL, y: 0, reach: 40 * CELL, lying: {}, waiting: 0, comes: 0 },
    ],
    lodes: [
      { id: 1, x: 480 * CELL, y: 40 * CELL, reach: 15 * CELL, ores: { iron: 120, carbon: 40 }, rich: 0.4, calm: 1 },
      { id: 2, x: -480 * CELL, y: 40 * CELL, reach: 15 * CELL, ores: { iron: 120, carbon: 40 }, rich: 0.4, calm: 1 },
    ],
    bids: book(0.9, 150),
    asks: book(1.1, 150),
    promises: [],
    colony: null,
    buys: true,
    party: NOBODY,
    lost: [],
    keeps: {},
    lacks: {},
    ...over,
  };
}
