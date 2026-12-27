import { wantedBy, type ColonyQuotes, type Side, type TownView } from '../../shared';
import { bag, toStock } from '../bag';
import type { Account, State } from '../state';
import type { Arrival, ColonyState, Dealings } from './state';
import type { Town } from './town-state';

/**
 * The colony as a buyer, a seller and a place that grows. This file belongs to the economy lane. What stands here now is
 * the smallest thing that keeps every promise of the contract, so that the other lanes have something to run against.
 */

/** Before the first tick. `account` is the colony's own account, empty but for its money. Whatever is put into it here counts as there from the start. */
export function startTown(state: State, account: Account, index: number): Town {
  void state;
  void account;
  return { account: index, homes: 0, farms: 0 };
}

/** Once a tick, after everybody and everything has moved, been paid for and handed over. */
export function runTown(state: State, colony: ColonyState) {
  void state;
  void colony;
}

/**
 * Pays for those who arrived in this tick, all of them together: the order of the list never matters. Returns the base fare
 * for each of them, in the same order, or null for somebody the colony does not take. Those go back to their ship. The
 * money has changed hands when this returns. It is called at most once a tick, and only with somebody in the list.
 */
export function settleArrivals(state: State, colony: ColonyState, arrivals: readonly Arrival[]): (number | null)[] {
  void state;
  void colony;
  return arrivals.map(() => null);
}

/**
 * A bot stands in the colony with `n` units to sell, or with empty hands to buy up to `n`. Returns how many units changed
 * hands and for how many cents, 0 for none. The money and the colony's own goods have moved when this returns. The
 * caller moves what the company has. Each call goes by the prices of that moment.
 */
export function tradeAtColony(
  state: State,
  colony: ColonyState,
  deal: { seat: number; side: Side; good: number; n: number; limit: number | null },
): { n: number; cash: number } {
  void state;
  void colony;
  void deal;
  return { n: 0, cash: 0 };
}

/** For the results. */
export function dealingsOf(state: State, colony: ColonyState, seat: number): Dealings {
  void state;
  void colony;
  void seat;
  return { sold: bag(), earned: 0, bought: bag(), paid: 0 };
}

export function quotesOf(state: State, colony: ColonyState): ColonyQuotes {
  void colony;
  return { bids: {}, asks: {}, fares: [], made: state.tick, next: state.tick };
}
/** What everybody sees of it. */
export function townView(state: State, colony: ColonyState): TownView {
  const { town, station } = colony;
  const account = state.accounts[town.account];
  return {
    population: 0,
    healthy: 0,
    wanted: Math.floor(wantedBy(state.tick)),
    brought: Object.fromEntries(colony.people.tallies.map((t, seat) => [seat, t.delivered])),
    homes: town.homes,
    cash: account.cash,
    stock: toStock(account.stock[station]),
    farms: { built: town.farms, working: 0 },
    works: [],
    makes: {},
    short: [],
    quotes: quotesOf(state, colony),
  };
}
