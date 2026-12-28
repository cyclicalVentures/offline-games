import {
  CREDIT,
  TICK_RATE,
  VOLUME_TICKS,
  GOODS,
  GOOD_INFO,
  MODULES,
  exchanges,
  goodsIn,
  stackSize,
  quote,
  sellBook,
  type GameMode,
  type Good,
  type ModuleType,
  type View,
  type Stock,
  type BookView,
} from '../shared';
import { clock, fmt } from './icons';
import type { Print } from './chart';
export const botText = (s: string) => s.replace(/robots?/gi, (word) => word.slice(2));
/** Narrow inventory and builder labels. The info sheet always gets the full name. */
export const shortName = ({ name, short }: { name: string; short?: string }) => short ?? name;
/** Descriptions shared by the builder and the installed room. */
export function moduleText(type: ModuleType, mode: GameMode = 'warp') {
  const d = MODULES[type];
  if (d.thrust) return `Rotate the thruster to choose its main direction. The pilot can tilt the nozzle up to ${d.thrust.tilt}° each way.`;
  if (mode === 'colony' && d.air)
    return `${d.about} Each person supplied uses ${d.air.water} water/min and ${d.air.use} energy/s.`;
  if (d.storage) {
    const { size, lift } = d.storage;
    const stack = mode === 'colony'
      ? `Each stack holds ${stackSize('food')} food or ${stackSize('water')} water, or ${size} of any other good.`
      : `Each stack holds up to ${size} units of one good.`;
    return lift
      ? `One powered lift serves ${lift.levels} levels. Bots wait their turn. ${stack}`
      : stack + ' Set a filter to choose which goods go here.';
  }
  return botText(d.about);
}
export const words = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (x) => x.toUpperCase());
export const cents = (price: number) => Math.round(price * CREDIT);
export const displayTime = (tick: number) => clock(tick / TICK_RATE);
export const contents = (s?: Stock) =>
  GOODS.filter((k) => s?.[k])
    .map((k) => s![k] + ' ' + GOOD_INFO[k].name.toLowerCase())
    .join(' · ') || 'None';
/** What an order would do now, where `station` is where a buyer fetches the goods. */
export function preview(book: BookView, buy: boolean, n: number, price?: number, station = 0) {
  const q = quote(book, buy ? 'buy' : 'sell', station, n, { limit: price === undefined ? null : cents(price) });
  const cost = q.cash / CREDIT;
  return {
    cost,
    /** They lie at the other station, and a freighter brings them. */
    apart: buy ? q.apart : 0,
    size: q.filled,
    worst: (q.worst ?? 0) / CREDIT,
    avg: q.filled ? cost / q.filled : undefined,
  };
}
/** The offers as one list with one row for each price, wherever the goods lie. */
export function oneBook(book: BookView): BookView {
  const side = (rows: BookView['asks'], up: number) => {
    const all = new Map<number, number>();
    for (const [price, n] of rows) all.set(price, (all.get(price) ?? 0) + n);
    return [...all].sort(([a], [b]) => (a - b) * up).map(([price, n]): BookView['asks'][number] => [price, n, 0]);
  };
  const sum = (all: number[]) => [all.reduce((a, b) => a + b, 0)];
  return { ...book, bids: side(book.bids, -1), asks: side(book.asks, 1), depth: { bids: sum(book.depth.bids), asks: sum(book.depth.asks) } };
}
export function volumeText(n: number | undefined, tick: number) {
  if (n === undefined) return '15 min volume unavailable';
  return fmt(n) + (n === 1 ? ' unit' : ' units') + (tick < VOLUME_TICKS ? ' since start' : ' in 15 min');
}

function instrument(id: Good, view: View, icon: number) {
  const book = oneBook(view.market[id]);
  const levels = (rows: BookView['asks']) => rows.map(([p, n]): [number, number] => [p / CREDIT, n]);
  const stations = view.me.depot.stations.slice(0, exchanges(view.map));
  return {
    id,
    label: GOOD_INFO[id].name,
    icon,
    book,
    tick: view.tick,
    traded: view.volumes ? view.volumes.market[id] ?? 0 : undefined,
    ...(view.colony && {
      outsideBids: Object.values(view.news)
        .filter((c) => c.good === id && (c.state === 'announced' || c.state === 'open') && c.filled < c.qty)
        .map((c) => ({
          price: c.price / CREDIT, units: c.qty - c.filled,
          opensIn: c.state === 'announced' ? Math.max(0, c.opens - view.tick) : null,
          closesIn: Math.max(0, c.closes - view.tick),
        })),
    }),
    /** Keep public depth visible. Use the actual executable bids for this seat's estimates. */
    offers: sellBook(view, id),
    forPickup: view.me.liquidation?.asks[id],
    ownBid: view.me.liquidation?.bids[id]?.ownBid,
    orderLimit: view.me.liquidation?.orderLimit,
    capacity: view.me.depot.capacity,
    /** At both stations together, and what can still be sold at each. */
    stock: stations.reduce((n, { stock }) => n + (stock[id] ?? 0), 0),
    locked: stations.reduce((n, { held }) => n + (held[id] ?? 0), 0),
    reserved: stations.map(({ held }) => held[id] ?? 0),
    receivers: Object.entries(view.ships).flatMap(([key, s]) => s.own ? [{ id: +key, ship: s }] : []),
    free: stations.map(({ stock, held }) => (stock[id] ?? 0) - (held[id] ?? 0)),
    cargo: Object.entries(view.ships).flatMap(([key, s]) => {
      if (!s.own || !s.cargo.stock[id]) return [];
      const held = s.cargo.held[id] ?? 0;
      return [{ ship: +key, name: s.name, station: s.near.station, bots: s.crew.bots, held, free: s.cargo.stock[id]! - held }];
    }),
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

export const instruments = (v: View) => goodsIn(v.mode).map((g, i) => instrument(g, v, i));
export type Instrument = ReturnType<typeof instrument>;
