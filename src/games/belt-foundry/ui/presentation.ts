import {
  CREDIT,
  TICK_RATE,
  GOODS,
  GOOD_INFO,
  quote,
  type Good,
  type View,
  type Stock,
  type BookView,
} from '../shared';
import { clock } from './icons';
import type { Print } from './chart';
export const botText = (s: string) => s.replace(/robots?/gi, (word) => word.slice(2));
export const words = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (x) => x.toUpperCase());
export const cents = (price: number) => Math.round(price * CREDIT);
export const displayTime = (tick: number) => clock(tick / TICK_RATE);
export const contents = (s?: Stock) =>
  GOODS.filter((k) => s?.[k])
    .map((k) => s![k] + ' ' + GOOD_INFO[k].name.toLowerCase())
    .join(' · ') || 'None';
export function preview(book: BookView, buy: boolean, n: number, price?: number) {
  const q = quote(book, buy ? 'buy' : 'sell', 0, n, { limit: price === undefined ? null : cents(price) });
  const cost = q.cash / CREDIT;
  return {
    cost,
    size: q.filled,
    worst: (q.worst ?? 0) / CREDIT,
    avg: q.filled ? cost / q.filled : undefined,
  };
}
/** Only what is offered and wanted at one station. An order trades with nobody else. */
export function bookAt(book: BookView, station: number): BookView {
  const { bids, asks, depth } = book;
  const here = (rows: BookView['asks']) => rows.filter((row) => row[2] === station);
  return oneBook({ ...book, bids: here(bids), asks: here(asks), depth: { bids: [depth.bids[station]], asks: [depth.asks[station]] } });
}
/** The offers of both stations as one list, best first, to compare prices. */
export function oneBook(book: BookView): BookView {
  const side = (rows: BookView['asks'], up: number) => {
    const all = new Map<number, number>();
    for (const [price, n] of rows) all.set(price, (all.get(price) ?? 0) + n);
    return [...all].sort(([a], [b]) => (a - b) * up).map(([price, n]): BookView['asks'][number] => [price, n, 0]);
  };
  const sum = (all: number[]) => [all.reduce((a, b) => a + b, 0)];
  return { ...book, bids: side(book.bids, -1), asks: side(book.asks, 1), depth: { bids: sum(book.depth.bids), asks: sum(book.depth.asks) } };
}
const priced = (book: BookView) => {
  const levels = (rows: BookView['asks']) => rows.map(([p, n]): [number, number] => [p / CREDIT, n]);
  return { book, bids: levels(book.bids), asks: levels(book.asks) };
};
function instrument(id: Good, view: View, icon: number) {
  const book = oneBook(view.market[id]);
  const { stations } = view.me.depot;
  return {
    id,
    label: GOOD_INFO[id].name,
    icon,
    ...priced(book),
    at: view.map.stations.map((_, station) => priced(bookAt(view.market[id], station))),
    /** At both stations together, and what can still be sold at each. */
    stock: stations.reduce((n, { stock }) => n + (stock[id] ?? 0), 0),
    locked: stations.reduce((n, { held }) => n + (held[id] ?? 0), 0),
    free: stations.map(({ stock, held }) => (stock[id] ?? 0) - (held[id] ?? 0)),
    history: book.candles.map(([time, open, high, low, close, volume]) => ({
      index: (time - book.candles[0][0]) / (60 * TICK_RATE),
      open: open / CREDIT,
      high: high / CREDIT,
      low: low / CREDIT,
      close: close / CREDIT,
      volume,
    })),
    tape: book.trades.map(([t, p, n]): Print => [t / TICK_RATE, p / CREDIT, n]),
  };
}

export const instruments = (v: View) => GOODS.map((g, i) => instrument(g, v, i));
export type Instrument = ReturnType<typeof instrument>;
