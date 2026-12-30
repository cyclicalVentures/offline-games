import { Camera } from './gestures';
import { openReport } from './report-view';
import { CREDIT, GOOD_INFO, TICK_RATE, type BookView, type Good, type View } from '../shared';
import { badge } from './atlas';
import { button, esc, fmt } from './icons';

const MINUTE = 60 * TICK_RATE;
const price = (cents: number) => (cents / CREDIT).toFixed(2);

/** Re-bin older and live fills on the same elapsed time axis. A blank
 * interval has no recorded trade. Do not draw a carry-forward price. */
export function priceSeries(book: BookView, tick: number) {
  let span = book.earlier?.span ?? MINUTE;
  while (tick > span * 90) span *= 2;
  const points: [start: number, close: number, volume: number][] = [];
  let units = 0;
  const add = (t: number, cents: number, n: number) => {
    const start = t - t % span;
    const last = points.at(-1);
    if (last && last[0] === start) {
      last[1] = cents;
      last[2] += n;
    } else points.push([start, cents, n]);
    units += n;
  };
  for (const bar of book.earlier?.bars ?? []) add(...bar);
  for (const [start, , , , close, qty] of book.candles ?? []) add(start, close, qty);
  return { points, span, units, partial: units < book.volume };
}

// Keep the two scales separate. A single trade is visible even when both
// adjacent intervals are empty. Only consecutive intervals get a line.
export function tradeDetail(v: View, good: Good) {
  const book = v.market[good];
  const title = esc(GOOD_INFO[good].name);
  const tick = v.result!.tick;
  const { points, span, units, partial } = priceSeries(book, tick);
  const head = `<header>${button('priceBack', 'Back', 'back')}<h2>${badge(good)}${title}</h2><span>Exchange trades</span></header>`;
  if (!points.length) return head + `<p class="blank">${book.volume || book.last || !book.candles ? 'Price history unavailable for this match.' : 'No exchange trades for this good.'}</p>`;
  const lo = Math.min(...points.map(x => x[1]));
  const hi = Math.max(...points.map(x => x[1]));
  const peak = Math.max(...points.map(x => x[2]));
  const end = Math.max(tick, 1);
  const x = (t: number) => 82 + 452 * t / end;
  const y = (p: number) => lo === hi ? 62 : 107 - 88 * (p - lo) / (hi - lo);
  const text = (a: number, b: number, value: string, anchor = 'end') =>
    `<text x="${a}" y="${b}" text-anchor="${anchor}">${value}</text>`;
  const rules = (lo === hi ? [hi] : [hi, lo]).map(p =>
    `<path d="M82 ${y(p)}H534" stroke="#395363"/>${text(76, y(p) + 4, price(p))}`).join('');
  const time = Array.from({ length: 5 }, (_, i) => {
    const t = end * i / 4;
    const secs = Math.floor(t / TICK_RATE);
    const label = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    return text(x(t), 187, label, i === 4 ? 'end' : i === 0 ? 'start' : 'middle');
  }).join('');
  const bars = points.map(([start, close, volume], i) => {
    const stop = Math.min(end, start + span);
    const cx = x((start + stop) / 2);
    const width = Math.max(2, Math.min(35, (x(stop) - x(start)) * .78));
    const rise = Math.max(1, 37 * volume / peak);
    const prev = points[i - 1];
    const joined = prev && prev[0] + span === start;
    const link = joined ? `<line x1="${x(start - span / 2)}" y1="${y(prev[1])}" x2="${cx}" y2="${y(close)}" stroke="var(--gold)" stroke-width="2"/>` : '';
    return `<g><title>${Math.floor(start / MINUTE)} min · ${price(close)} cr · ${fmt(volume)} units</title>${link}
      <rect x="${cx - width / 2}" y="${164 - rise}" width="${width}" height="${rise}" fill="#6fb7ff"/>
      <circle cx="${cx}" cy="${y(close)}" r="3" fill="var(--gold)"/></g>`;
  }).join('');
  return head + `<div class="price-key"><b>Last trade · cr/unit</b><b>Volume · units</b><span>Per ${span / MINUTE} min</span></div>
    <svg viewBox="0 0 550 196" role="img" aria-label="${title} · ${price(lo)} to ${price(hi)} credits per unit · ${fmt(units)} units traded">
      ${rules}<path d="M82 164H534" stroke="#49616e"/>${text(76, 135, fmt(peak))}${text(76, 166, '0')}${text(8, 187, 'Elapsed', 'start')}${time}${bars}
    </svg>
    <footer><span>${partial ? 'Earlier trades unavailable.' : 'Gaps show no trades.'}</span>
      <span>${price(points[0][1])} → ${price(points.at(-1)![1])} cr/unit · ${fmt(units)} units</span></footer>`;
}

/** A read-only overlay keeps the Goods table, its focus and scroll in place. */
export function inspectPrice(root: HTMLElement, v: View, good: Good, signal: AbortSignal) {
  if (!v.result || !v.market[good] || root.querySelector('.report-view')) return;
  const modal = document.createElement('dialog');
  modal.className = 'price-detail';
  modal.setAttribute('aria-label', GOOD_INFO[good].name + ' price history');
  modal.innerHTML = tradeDetail(v, good);
  openReport(root, modal, signal, new Camera(), 'price', () => {});
}
