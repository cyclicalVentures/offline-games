import type { MadeGood } from '../../../shared';
import { BATCHES, indexOf } from '../../bag';
import { send, underWay } from '../../freight';
import { cancelOrder, freeCash, freeSpace, ordersOf, placeOrder } from '../../market';
import type { State } from '../../state';
import { stockOf, useUp, type Here } from './accounts';
import { MINUTE, usual } from './numbers';

/**
 * Homes and farms wear out parts. The colony buys new ones at the exchanges with orders like anybody's, out of its own treasury. Neutral
 * freighters bring them, and then they are built in. An experiment: with `budget` 0 none of it happens.
 */
export const UPKEEP = {
  /** Cents that it can spend on parts in a minute. What it did not spend it can spend later, up to `saves` minutes of it. */
  budget: 0,
  saves: 4,
  goods: ['control', 'truss', 'motor', 'exchanger', 'battery'] as readonly MadeGood[],
  /** Minutes in which one building uses up one of each. */
  lasts: 10,
  /** Units of each that it wants to have there or on the way. */
  keep: 8,
  /** It pays this much more than they are worth now when it has none, and nothing more when it has enough. */
  haste: 0.35,
  /** The most that dear ingredients can add, as a multiple of the usual price. */
  dearest: 2.5,
  /** Ticks between two looks at its orders. */
  every: 50,
};
/** What the town remembers of it. In building ticks, by place in `goods`. */
export interface Upkeep {
  purse: number;
  owed: number[];
  used: number;
  missed: number;
  spent: number;
  /** Its own trades up to this one are counted. */
  seen: number;
}

/** What a part is worth now: as much more than usual as its ingredients cost at the cheapest offers. A single dear offer changes nothing. */
function worth({ books }: State, good: number): number {
  let now = 0,
    was = 0;
  BATCHES[good]!.inputs.forEach((k, g) => {
    if (!k) return;
    now += k * (books[g].asks[0]?.limit ?? books[g].last?.price ?? usual(g));
    was += k * usual(g);
  });
  return usual(good) * Math.min(UPKEEP.dearest, Math.max(1, now / was));
}

export function runUpkeep(here: Here & { state: State }) {
  if (!UPKEEP.budget) return;
  const { state, town, station } = here;
  const owner = town.account;
  const account = state.accounts[owner];
  const goods = UPKEEP.goods.map((g) => indexOf[g]);
  const up = (town.upkeep ??= { purse: 0, owed: goods.map(() => 0), used: 0, missed: 0, spent: 0, seen: account.nextFill });
  goods.forEach((good, i) => {
    up.owed[i] += town.homes + town.farms;
    if (up.owed[i] < UPKEEP.lasts * MINUTE) return;
    up.owed[i] -= UPKEEP.lasts * MINUTE;
    if (useUp(here, good, 1)) up.used++;
    else up.missed++;
  });
  if (state.tick % UPKEEP.every) return;
  for (const { id } of [...ordersOf(state, owner)]) cancelOrder(state, owner, id);
  // What was bought since the last look, at what it really cost, goes on the next freighter.
  const paid = account.fills.reduce((sum, f) => sum + (f.id >= up.seen ? f.qty * f.price : 0), 0);
  up.seen = account.nextFill;
  account.stock.forEach((lies, from) => {
    if (from === station) return;
    for (const good of goods) {
      const n = lies[good];
      if (!n) continue;
      lies[good] = 0;
      account.incoming += n;
      send(state, owner, good, n, from, station);
    }
  });
  up.spent += paid;
  up.purse = Math.min(up.purse - paid + (UPKEEP.budget * UPKEEP.every) / MINUTE, UPKEEP.budget * UPKEEP.saves);
  const coming = goods.map((good) => [...underWay(state, owner)].reduce((n, load) => n + (load.good === good ? load.n : 0), 0));
  const short = goods.map((good, i) => ({ good, have: stockOf(here, good) + coming[i] })).sort((a, b) => a.have - b.have || a.good - b.good);
  let left = Math.min(up.purse, freeCash(account));
  for (const { good, have } of short) {
    const lack = UPKEEP.keep - have;
    if (lack <= 0) continue;
    const limit = Math.floor((worth(state, good) * (1 + (UPKEEP.haste * lack) / UPKEEP.keep)) / 5) * 5;
    const qty = Math.min(lack, Math.floor(left / limit), freeSpace(state, owner));
    if (qty <= 0) continue;
    const placed = placeOrder(state, owner, { kind: 'limit', side: 'buy', good, station: 0, qty, limit, stop: null, maxSpend: null });
    if (placed.ok) left -= qty * limit;
  }
}
