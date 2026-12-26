import { cancelOrder } from '../../src/games/belt-foundry/core/market';
import type { State } from '../../src/games/belt-foundry/core/state';

/** Nobody but the companies trades from here on. */
export function quiet(state: State) {
  const { accounts, corps, books, ledger } = state;
  accounts.forEach((account, owner) => {
    if (owner < corps.length) return;
    for (const book of books) for (const o of [...book.bids, ...book.asks, ...book.stops]) if (o.owner === owner) cancelOrder(state, owner, o.id);
    account.stock.forEach((here, station) => {
      here.forEach((n, g) => {
        ledger.start[g] -= n;
        ledger.stations[station].start[g] -= n;
      });
      here.fill(0);
    });
    ledger.cashStart -= account.cash;
    account.cash = 0;
  });
  state.contracts = [];
}
