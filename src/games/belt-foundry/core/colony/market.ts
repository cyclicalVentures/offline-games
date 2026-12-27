import { CREDIT } from '../../shared';
import type { MarketRules } from '../traders';

/**
 * What the exchanges begin a colony match with on top of what they always have. It is all there is until somebody makes
 * more. The numbers belong to the economy lane. What they were chosen by is in `docs/belt-foundry/colony-economy.md` and `colony-trade-balance.md`.
 */
export const MARKET: MarketRules = {
  /** Shared between the makers of the market. The factories turn much of the ice that is always there into coolant, before anybody needs water. */
  stock: { food: 240, water: 120, ice: 90, cultures: 36, lattice: 64 },
  /**
   * Makers price these by their own stock and by nothing else, so that nobody can drive a price up and sell to them at it.
   * The last unit costs e to this power times the usual price: four times for food and water, half as much again for the others.
   */
  steep: { food: 1.4, water: 1.4, ice: 0.4, cultures: 0.4, lattice: 0.4 },
  /** Money of the outside buyers who post contracts. None is added later, so there are contracts only for as long as it lasts. */
  outside: 9000 * CREDIT,
  /**
   * All of what the ingredients of a part have come to cost goes into what makers pay and ask for it. Without that, parts stay at
   * their usual price while steel and wire cost twice as much, and every part loses money. With 0 it is as it was.
   */
  follows: 1,
  /**
   * Makers would like to have more of each part than they begin with, about what one works makes in two minutes. They pay with money
   * that otherwise lies idle all match. When they have them they want no more. With {} it is as it was.
   */
  wants: { control: 30, truss: 30, motor: 30, exchanger: 30, battery: 30, radar: 30, powerAssembly: 30 },
};
