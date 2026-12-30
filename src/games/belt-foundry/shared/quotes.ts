import type { SaleLevel, Side } from './commands';
import { GOODS, units, type Good, type Stock } from './goods';
import { TICK_RATE, type Tick } from './units';
import type { BookView, Unfilled, View } from './view';

export interface Quote {
  /** Units the book can fill right now. */
  filled: number;
  /** Cents for those units. */
  cash: number;
  /** How many of them lie at another station. A freighter brings them, see `OwnCorpView.freight`. */
  apart: number;
  /** Price of the last unit, or null when nothing fills. */
  worst: number | null;
  /** Units that would stay unfilled, and why. */
  left: number;
  why: Unfilled | null;
}
export interface QuoteRules {
  /** The worst price per unit. Leave it out for a market order. */
  limit?: number | null;
  /** The most it may cost in total. Only for buying. */
  maxSpend?: number | null;
  /** Optional accumulator for the remote share of this exact sweep, by departure depot. */
  freight?: Map<number, number>;
}

/**
 * What an order would do against the visible book. There is one book, and a buyer says at which station to fetch the
 * goods. At the same price those that lie there come first. A preview only: the book can change before the host receives
 * the order. Your own orders are not told apart.
 */
export function quote(book: BookView, side: Side, station: number, qty: number, rules: QuoteRules = {}): Quote {
  const { limit = null, maxSpend = null } = rules;
  const levels = side === 'buy' ? [...book.asks].sort((a, b) => a[0] - b[0] || +(b[2] === station) - +(a[2] === station)) : book.bids;
  const result: Quote = { filled: 0, cash: 0, apart: 0, worst: null, left: qty, why: null };
  for (const [price, available, where = station] of levels) {
    if (!result.left) break;
    if (limit !== null && (side === 'buy' ? price > limit : price < limit)) {
      result.why = 'price';
      return result;
    }
    let n = Math.min(available, result.left);
    if (maxSpend !== null && side === 'buy') n = Math.min(n, Math.floor((maxSpend - result.cash) / price));
    if (n > 0) {
      result.filled += n;
      result.left -= n;
      result.cash += n * price;
      if (where !== station) {
        result.apart += n;
        rules.freight?.set(where, (rules.freight.get(where) ?? 0) + n);
      }
      result.worst = price;
    }
    if (n < available && result.left) {
      result.why = 'budget';
      return result;
    }
  }
  if (result.left) result.why = 'noOffers';
  return result;
}

/** The public ladder stays intact. This seat can sell only into the prefix before its first bid. */
export function sellBook(view: View, good: Good): BookView {
  const eligible = view.me.liquidation?.bids[good];
  const book = view.market[good];
  return eligible ? { ...book, bids: eligible.levels } : book;
}

// One row per price. An earlier shipment can use the same bids, even at another depot.
// Skip that prefix for estimates only. No company owns a bid until a trade actually fills.
export function saleLevels(levels: BookView['bids'], qty: number, ahead: number): SaleLevel[] {
  const result: SaleLevel[] = [];
  for (const [price, size] of levels) {
    if (qty <= 0) break;
    const skip = Math.min(size, ahead);
    ahead -= skip;
    const n = Math.min(qty, size - skip);
    if (!n) continue;
    const last = result.at(-1);
    if (last?.[0] === price) last[1] += n;
    else result.push([price, n]);
    qty -= n;
  }
  return result;
}
export const saleUnits = (levels: SaleLevel[]) => levels.reduce((n, [, qty]) => n + qty, 0);
export const saleCash = (levels: SaleLevel[]) => levels.reduce((sum, [price, n]) => sum + n * price, 0);

/** Minimum price of the next unit. The reviewed ladder is descending. */
export function saleFloor(bids: SaleLevel[], filled: number): number {
  for (const [price, qty] of bids) {
    if (filled < qty) return price;
    filled -= qty;
  }
  return Infinity;
}

/** What buying a list of parts for one station would cost now, and what nobody is selling. */
export function quoteStock(view: Pick<View, 'market'>, station: number, stock: Stock) {
  let cash = 0;
  const missing: Stock = {};
  for (const good of GOODS as readonly Good[]) {
    const qty = stock[good] ?? 0;
    if (!qty) continue;
    const q = quote(view.market[good], 'buy', station, qty);
    cash += q.cash;
    if (q.filled < qty) missing[good] = qty - q.filled;
  }
  return { cash, missing };
}

/**
 * Neutral freighters between two stations, for goods that were bought at one to be fetched at the other: units in the hold
 * of one, ticks to load it and to fly, and how long its goods are still named after they arrived.
 */
export const FREIGHT = { hold: 40, load: 10 * TICK_RATE, trip: 30 * TICK_RATE, shown: 60 * TICK_RATE };
/**
 * About when the last of these units would be at a station if they were bought now and lay at the other one. They leave
 * one after the other. One that is loading already may have room left, then it is up to ten seconds sooner.
 */
export function freightDue({ tick, freighters = {} }: Pick<View, 'tick' | 'freighters'>, to: number, qty: number, from?: number): Tick {
  const last = Math.max(tick, ...Object.values(freighters).filter((f) => f.to === to && (from === undefined || f.from === from)).map((f) => f.left));
  return last + Math.ceil(qty / FREIGHT.hold) * FREIGHT.load + FREIGHT.trip;
}

// Each origin has a separate queue. The last of the parallel shipments sets the ETA.
export function lastFreight(view: Pick<View, 'tick' | 'freighters'>, to: number, loads: Map<number, number>) {
  let last = view.tick;
  for (const [from, qty] of loads) last = Math.max(last, freightDue(view, to, qty, from));
  return last;
}

/** Units at all stations, and the space kept for more. */
export const usedDepot = ({ stations, incoming }: View['me']['depot']) =>
  stations.reduce((sum, { stock }) => sum + units(stock), incoming);
