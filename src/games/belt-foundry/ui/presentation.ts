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
import { depotAt, stationNear } from './station';
export const botText = (s: string) => s.replace(/robots?/gi, (word) => word.slice(2));
export const words = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (x) => x.toUpperCase());
export const cents = (price: number) => Math.round(price * CREDIT);
export const displayTime = (tick: number) => clock(tick / TICK_RATE);
export const contents = (s?: Stock) =>
  GOODS.filter((k) => s?.[k])
    .map((k) => s![k] + ' ' + GOOD_INFO[k].name.toLowerCase())
    .join(' · ') || 'None';
export function preview(book: BookView, station: number, buy: boolean, n: number, price?: number) {
  const q = quote(book, buy ? 'buy' : 'sell', station, n, { limit: price === undefined ? null : cents(price) });
  const cost = q.cash / CREDIT;
  return {
    cost,
    size: q.filled,
    worst: (q.worst ?? 0) / CREDIT,
    avg: q.filled ? cost / q.filled : undefined,
  };
}
function instrument(id: Good, view: View, icon: number, station: number) {
  const book = view.market[id],
    depot = depotAt(view, station);
  const levels = (rows: BookView['asks']) => rows.filter(([, , at]) => at === station).map(([p, n]): [number, number] => [p / CREDIT, n]);
  return {
    id,
    label: GOOD_INFO[id].name,
    icon,
    book,
    /** Where it is bought and sold. */
    station,
    stock: depot.stock[id] ?? 0,
    locked: depot.held[id] ?? 0,
    bids: levels(book.bids),
    asks: levels(book.asks),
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

export const instruments = (v: View, station = stationNear(v)) => GOODS.map((g, i) => instrument(g, v, i, station));
export type Instrument = ReturnType<typeof instrument>;
