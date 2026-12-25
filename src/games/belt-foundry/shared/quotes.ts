import type { Side } from './commands';
import { GOODS, type Good, type Stock } from './goods';
import type { BookView, View } from './view';

export interface Quote {
  /** Units the visible book can fill right now. */
  filled: number;
  /** Cents for those units. */
  cash: number;
  /** Price of the last unit, or null when nothing fills. */
  worst: number | null;
}

/**
 * What an order would do against the five visible levels. A preview only: the
 * book can change before the host receives it, so send a limit with the order.
 */
export function quote(book: BookView, side: Side, qty: number, limit?: number): Quote {
  const levels = side === 'buy' ? book.asks : book.bids;
  const result: Quote = { filled: 0, cash: 0, worst: null };
  for (const [price, available] of levels) {
    if (limit !== undefined && (side === 'buy' ? price > limit : price < limit)) break;
    const n = Math.min(available, qty - result.filled);
    if (n <= 0) break;
    result.filled += n;
    result.cash += n * price;
    result.worst = price;
  }
  return result;
}

/** What buying a list of parts would cost now, and what nobody is selling. */
export function quoteStock(view: Pick<View, 'market'>, stock: Stock) {
  let cash = 0;
  const missing: Stock = {};
  for (const good of GOODS as readonly Good[]) {
    const qty = stock[good] ?? 0;
    if (!qty) continue;
    const q = quote(view.market[good], 'buy', qty);
    cash += q.cash;
    if (q.filled < qty) missing[good] = qty - q.filled;
  }
  return { cash, missing };
}

export const usedDepot = (depot: View['me']['depot']) =>
  GOODS.reduce((sum, good) => sum + (depot.stock[good] ?? 0), 0) + depot.incoming;
