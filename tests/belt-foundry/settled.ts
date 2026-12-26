/**
 * One deal with known numbers, for everything that counts trades: buy 80 steel at 10, save and load the match, fetch some
 * of it, sell 30 at 14. The same case is meant for the screen at the end of a match and for the study of the balance.
 */
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { cancelOrder } from '../../src/games/belt-foundry/core/market';
import type { State } from '../../src/games/belt-foundry/core/state';
import type { Good, Side } from '../../src/games/belt-foundry/shared';
import { Scene } from './scene';

export const credits = (n: number) => n * 100;
/** Nobody but the companies trades from here on. */
export function quiet(state: State) {
  const { accounts, corps, books, ledger } = state;
  accounts.forEach((account, owner) => {
    if (owner < corps.length) return;
    for (const book of books) for (const o of [...book.bids, ...book.asks, ...book.stops]) if (o.owner === owner) cancelOrder(state, owner, o.id);
    account.stock.forEach((n, g) => (ledger.start[g] -= n));
    account.stock.fill(0);
    ledger.cashStart -= account.cash;
    account.cash = 0;
  });
  state.contracts = [];
}
/** Units that a company has at the depot as if they had always been there. */
export function endow(state: State, seat: number, good: Good, n: number) {
  state.accounts[seat].stock[indexOf[good]] += n;
  state.ledger.start[indexOf[good]] += n;
  state.corps[seat].tally!.fresh[indexOf[good]] += n;
}
export function limit(s: Scene, seat: number, side: Side, good: Good, qty: number, price: number) {
  return s.ok({ type: 'placeOrder', kind: 'limit', side, good, qty, limit: credits(price), stop: null, maxSpend: null }, seat);
}
/** Company 0 deals with company 1. `between` is what happens while the goods are there: saving, loading, fetching. */
export function settledDeal(between: (s: Scene) => Scene | void = () => {}) {
  let s = new Scene({ players: 2 });
  quiet(s.state);
  endow(s.state, 1, 'steel', 80);
  // More than a company starts with.
  for (const seat of [0, 1]) {
    s.state.accounts[seat].cash += credits(1000);
    s.state.ledger.cashStart += credits(1000);
  }
  const before = s.state.accounts[0].cash;
  limit(s, 1, 'sell', 'steel', 80, 10);
  limit(s, 0, 'buy', 'steel', 80, 10);
  s = between(s) ?? s;
  quiet(s.state);
  limit(s, 1, 'buy', 'steel', 30, 14);
  limit(s, 0, 'sell', 'steel', 30, 14);
  return { s, change: s.state.accounts[0].cash - before };
}
