import type { State } from '../../state';
import type { Town } from '../town-state';
import type { Bill } from './numbers';

/** The colony in its match: whose money it is, and where its goods lie. */
export interface Here {
  state: Pick<State, 'tick' | 'accounts' | 'ledger' | 'volumes'>;
  town: Town;
  /** Its place in `world.stations`. */
  station: number;
}

/**
 * The only door through which the colony's money and goods go. Both lie in an ordinary account, so the ledger of the match
 * counts every cent and every unit of them like those of everybody else.
 */
const accountOf = ({ state, town }: Here) => state.accounts[town.account];
export const cashOf = (here: Here) => accountOf(here).cash - accountOf(here).cashHeld;
export const stockOf = (here: Here, good: number) => accountOf(here).stock[here.station][good];

const whole = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 0) throw Error(`The colony cannot count ${n}.`);
};

/** From one account to another. Refuses rather than leave anybody with less than nothing. */
export function pay({ state }: Here, from: number, to: number, cents: number): boolean {
  whole(cents);
  const payer = state.accounts[from];
  if (cents > payer.cash - payer.cashHeld) return false;
  payer.cash -= cents;
  state.accounts[to].cash += cents;
  return true;
}

/** Somebody's bot put them down here. They were in the match before, so only the station counts them. */
export function takeIn(here: Here, good: number, n: number) {
  whole(n);
  accountOf(here).stock[here.station][good] += n;
  here.state.ledger.stations[here.station].brought[good] += n;
}
/** Somebody's bot takes them away. */
export function giveOut(here: Here, good: number, n: number): boolean {
  whole(n);
  if (n > stockOf(here, good)) return false;
  accountOf(here).stock[here.station][good] -= n;
  here.state.ledger.stations[here.station].taken[good] += n;
  return true;
}
/** Eaten, drunk, built in or worked into something else. Takes what there is, and says how much that was. */
export function useUp(here: Here, good: number, most: number): number {
  whole(most);
  const n = Math.min(most, stockOf(here, good));
  giveOut(here, good, n);
  here.state.ledger.consumed[good] += n;
  return n;
}
/** Everything on a list, or nothing at all. */
export function useAll(here: Here, bill: Bill): boolean {
  if (bill.some(([good, n]) => stockOf(here, good) < n)) return false;
  for (const [good, n] of bill) useUp(here, good, n);
  return true;
}
/** Grown or made in the colony. */
export function add(here: Here, good: number, n: number) {
  takeIn(here, good, n);
  here.state.ledger.produced[good] += n;
}
