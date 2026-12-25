import { fmt } from './icons';

/** Public price/quantity levels, already best-first. This is a preview only.
 * Never post, reserve or predict the outcome of a stop from a quote. */
export function sweep(levels: [number, number][], quantity: number, buy: boolean, limit: number) {
  let cost = 0,
    size = 0,
    worst = 0;
  for (const [price, available] of levels) {
    if (size >= quantity || (buy ? price > limit : price < limit)) break;
    const units = Math.min(quantity - size, available);
    cost += units * price;
    size += units;
    if (units) worst = price;
  }
  return { cost, size, worst, avg: size ? cost / size : undefined };
}

/** Time, price, volume. Preserve tape order within buckets and leave gaps empty. */
export type Print = [number, number, number];
export function candles(tape: Print[], buckets = 24) {
  if (!tape.length) return [];
  const start = tape[0][0],
    end = tape.at(-1)![0],
    duration = Math.max(1, Math.ceil((end - start + 1) / buckets));
  const data = new Map<
    number,
    { index: number; open: number; high: number; low: number; close: number; volume: number }
  >();
  for (const [time, p, q] of tape) {
    const index = Math.floor((time - start) / duration);
    const candle = data.get(index) ?? { index, open: p, high: p, low: p, close: p, volume: 0 };
    candle.low = Math.min(p, candle.low);
    candle.high = Math.max(p, candle.high);
    candle.close = p;
    candle.volume += q;
    data.set(index, candle);
  }
  return [...data.values()];
}
export function spark(tape: Print[]) {
  if (tape.length < 2) return '<span class="bf-mute">—</span>';
  const points = tape.slice(-32).map((t) => t[1]);
  const hi = Math.max(...points),
    lo = Math.min(...points),
    last = points.at(-1)!;
  return `<svg aria-hidden="true" viewBox="0 0 80 24" class="spark"><polyline stroke="${last === points[0] ? '#aec7ec' : last > points[0] ? '#42ebba' : '#ff9275'}" stroke-width="2.5" fill="none" points="${points.map((p, i) => [1 + (78 * i) / (points.length - 1), lo === hi ? 12 : 21 - ((p - lo) * 18) / (hi - lo)]).join(' ')}"/></svg>`;
}
export function chart(tape: Print[]) {
  if (!tape.length) return '<p>No executions yet. Price history starts at the first trade.</p>';
  const rows = candles(tape);
  const high = Math.max(...rows.map((r) => r.high)),
    low = Math.min(...rows.map((r) => r.low));
  const volume = Math.max(...rows.map((r) => r.volume), 1);
  const y = (n: number) => (high === low ? 64 : 114 - (98 * (n - low)) / (high - low));
  const w = 292 / (rows.at(-1)!.index + 1),
    width = Math.min(14, w * 0.7);
  return `<svg class="bf-chart" viewBox="0 0 350 165" role="img" aria-label="Trades from ${fmt(low)} to ${fmt(high)}. Volume below.">
  ${[...new Set([high, low])].map((p) => `<path d="M0 ${y(p)}h294" stroke="#436386" stroke-dasharray="4 3"/><text fill="#cadfff" x="303" y="${y(p) + 5}">${fmt(p)}</text>`).join('')}
  <path d="M0 125h294" stroke="#436386"/><text x="303" y="151" fill="#cadfff">Vol</text>
  ${rows
    .map(({ open, close, low, high, volume: v, index }) => {
      const x = w * (index + 0.5),
        color = close >= open ? '#4aefba' : '#ff9275';
      return `<g fill="${color}"><title>Open ${open}, high ${high}, low ${low}, close ${close}, volume ${v}</title>
      <path d="M${x} ${y(low)}V${y(high)}" stroke="${color}" stroke-width="2"/>
      <rect x="${x - width / 2}" y="${y(Math.max(open, close))}" width="${width}" height="${Math.max(2, Math.abs(y(open) - y(close)))}"/>
      <rect x="${x - width / 2}" y="${160 - (30 * v) / volume}" width="${width}" height="${(30 * v) / volume}" opacity=".6"/></g>`;
    })
    .join('')}</svg>`;
}
