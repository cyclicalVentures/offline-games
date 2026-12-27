import { CREDIT, GOOD_INFO, exchanges, goodsIn, quote, sellBook, usedDepot, type Good, type Quote, type View } from '../shared';
import { badge } from './atlas';
import { esc, fmt } from './icons';

interface Value {
  good: Good;
  owned: number;
  ready: number;
  near: number;
  away: number;
  fits: number;
  free: number;
  now: Quote;
  delivered: Quote;
  all: Quote;
  ownBid: boolean;
}

/** One book across both depots. Each scenario sweeps from the top once, never once per station or ship.
 * Cache per game and resource. Guest patches can replace arrays or update a level in place. */
export class Liquidation {
  private cache = new Map<Good, { key: string; value: Value }>();

  estimate(v: View) {
    const { cash, cashHeld, depot, liquidation } = v.me;
    if (v.practice || !liquidation) return;
    const count = exchanges(v.map);
    const room = Math.max(0, depot.capacity - usedDepot(depot));
    const ships = Object.values(v.ships).filter((s) => s.own);
    const stations = depot.stations.slice(0, count);
    const rows = new Map<Good, Value>();
    let proceeds = 0, immediate = 0;
    for (const good of goodsIn(v.mode)) {
      const owned = liquidation.total[good];
      if (!owned) continue;
      const ready = stations.reduce((sum, s) => sum + Math.max(0, (s.stock[good] ?? 0) - (s.held[good] ?? 0)), 0);
      let near = 0, away = 0;
      for (const s of ships) {
        if (!s.crew.bots) continue;
        const cargo = Math.max(0, (s.cargo.stock[good] ?? 0) - (s.cargo.held[good] ?? 0));
        if (s.near.station !== null && s.near.station < count) near += cargo;
        else away += cargo;
      }
      const fits = Math.min(room, near);
      const free = ready + near + away;
      const book = sellBook(v, good);
      const ownBid = !!liquidation.bids[good]?.ownBid;
      const key = JSON.stringify([owned, ready, near, away, fits, ownBid, liquidation.orderLimit, book.bids]);
      let entry = this.cache.get(good);
      if (entry?.key !== key) {
        // Station priority only affects buys. For sells the buyer pays the resting bid in integer cents.
        const sweep = (qty: number) => quote(book, 'sell', 0, qty);
        const now = sweep(liquidation.orderLimit ? 0 : ready);
        const delivered = fits || liquidation.orderLimit ? sweep(ready + fits) : now;
        const all = free === ready + fits ? delivered : sweep(free);
        const value = { good, owned, ready, near, away, fits, free, now, delivered, all, ownBid };
        this.cache.set(good, entry = { key, value });
      }
      rows.set(good, entry.value);
      proceeds += entry.value.all.cash;
      immediate += entry.value.now.cash;
    }
    return { cash, cashHeld, proceeds, immediate, rows, room, orderLimit: liquidation.orderLimit };
  }
}

type Estimate = NonNullable<ReturnType<Liquidation['estimate']>>;
const cr = (cents: number) => fmt(cents / CREDIT) + ' cr';

export function valueList(estimate: Estimate, selected: Good) {
  const { rows, proceeds, immediate, cash, cashHeld, orderLimit } = estimate;
  return `<section class="valuation" data-key="valuation">
    <div class="row"><b>Liquidation estimate</b><strong class="mint">${cr(proceeds)}</strong></div>
    <div class="row"><span>Cash ${cr(cash)} + sales</span><b class="gold">≈ ${cr(cash + proceeds)}</b></div>
    ${cashHeld ? `<small>Cash includes ${cr(cashHeld)} held for buys.</small>` : ''}
    <small>${orderLimit ? 'Order limit reached' : 'Sell now at depots · ' + cr(immediate)}</small>
    <small>Assumes delivery · Live bids can change.</small>
    ${rows.size ? `<div class="value-row"><span>Resource</span><span>Owned</span><span>Free</span><span>Bids</span><span>Left</span><span>Est. cr</span></div>
      ${[...rows.values()].map(({ good, owned, free, all }) => {
        const name = GOOD_INFO[good].name;
        return `<button class="value-row ${good === selected ? 'active' : ''}" data-do="resource:${good}" data-key="${good}"
          aria-label="${esc(name)}, ${owned} owned, ${free} free, bids for ${all.filled}, ${all.left} unfilled, estimated ${cr(all.cash)}">
          <span class="line">${badge(good)}<span class="cut">${esc(name)}</span></span>
          <span>${owned}</span><span>${free}</span><span>${all.filled}</span><span class="${all.left ? 'gold' : ''}">${all.left}</span><b>${fmt(all.cash / CREDIT)}</b>
        </button>`;
      }).join('')}
      <small>Owned includes held goods and freight. Bids cover free units once all ship cargo reaches a depot. Left counts free units without bids.</small>` : '<small>No goods owned.</small>'}
  </section>`;
}

export function valueDetail(estimate: Estimate, good: Good) {
  const row = estimate.rows.get(good);
  if (!row) return '';
  const { ready, near, away, fits, free, owned, now, delivered, all, ownBid } = row;
  const line = (label: string, quantity: number, q: Quote) =>
    `<div class="row"><span>${label}</span><b>${quantity ? q.filled + '/' + quantity + ' · ' + cr(q.cash) : 'None ready'}</b></div>`;
  return `<div class="valuation value-detail" data-key="value-${good}">
    <div class="row"><b>Live bid estimate</b><span>${owned} owned · ${free} free</span></div>
    ${estimate.orderLimit ? '<small>At order limit. Estimates assume a slot opens.</small>' : line('At depots now', ready, now)}
    ${near ? line('With in-range cargo', ready + fits, delivered) : ''}
    ${line('All free units delivered', free, all)}
    <small>${near ? fits + ' of ' + near + ' in range fit · ' : ''}${away} out of range · ${owned - free} unavailable</small>
    <small>${all.left} unfilled${ownBid && all.left ? ' · Your bid stops the sale' : ''} · Prices can change.</small>
  </div>`;
}
