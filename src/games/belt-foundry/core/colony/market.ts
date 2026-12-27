import { CREDIT, type Stock } from '../../shared';

/**
 * What the exchanges begin a colony match with on top of what they always have. It is all there is until somebody makes
 * more. The numbers belong to the economy lane.
 */
export const MARKET: { stock: Stock; outside: number } = {
  /** Shared between the makers of the market. */
  stock: { water: 60, food: 60, cultures: 36, lattice: 64 },
  /** Money of the outside buyers who post contracts. None is added later, so there are contracts only for as long as it lasts. */
  outside: 9000 * CREDIT,
};
