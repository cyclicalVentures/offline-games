import { splitAction } from './action-group';
import { CREDIT, GOOD_INFO, addStock, exchanges, goodsIn, quote, sellBook, usedDepot, type Good, type ProductionView, type Quote, type Stock, type View } from '../shared';
import { badge } from './atlas';
import { esc, fmt } from './icons';
import { planned } from './parts';
import { openOrder, orderLabel } from './ship-production';
import { tabs } from './widgets';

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

export type ResourceFilter = 'all' | 'owned' | 'needed';

/** Add up the outstanding construction bills before subtracting each free or paid unit once.
 * The game's planned() already excludes parts set aside or on the way to a building site. */
export function neededForConstruction(v: View) {
  const missing: Stock = {};
  for (const ship of Object.values(v.ships)) if (ship.own) addStock(missing, planned(ship));
  for (const good of Object.keys(missing) as Good[]) {
    let covered = v.me.owned[good] ?? 0;
    for (const load of Object.values(v.me.freight ?? {})) if (load.good === good && !load.ready) covered += load.qty;
    missing[good] = Math.max(0, missing[good]! - covered);
  }
  return missing;
}

export function valueList(v: View, estimate: Estimate, selected: Good, filter: ResourceFilter, station: number, orders?: ProductionView[]) {
  const { rows, proceeds, immediate, cash, cashHeld, orderLimit } = estimate;
  const needed = neededForConstruction(v);
  const goods = [...rows.keys(), ...goodsIn(v.mode).filter((g) => !rows.has(g))]
    .filter((g) => filter === 'all' || (filter === 'owned' ? rows.has(g) : needed[g]));
  const row = (good: Good) => {
    const value = rows.get(good);
    const order = orders?.find(o => o.good === good && openOrder(o));
    const name = GOOD_INFO[good].name;
    const eligible = v.me.liquidation?.asks[good];
    const asks = eligible ? (eligible[station] ?? eligible[0]).levels : v.market[good].asks;
    const { owned = 0, free = 0, all } = value ?? {};
    const need = needed[good] ?? 0;
    const pending = need ? Object.values(v.me.orders).reduce((n, o) => n +
      (o.good === good && o.side === 'buy' && (o.state === 'open' || o.state === 'waiting') ? o.qty - o.filled : 0), 0) : 0;
    const action = (side: 'buy' | 'sell', price?: number) => {
      const label = side === 'buy' ? 'Buy' : 'Sell';
      return `<button class="row-trade" data-do="trade:${side}:${good}" aria-label="${label} ${esc(name)}">
        ${label}<small>${price ? fmt(price / CREDIT) : '—'}</small></button>`;
    };
    const info = all ? `${owned} owned, ${free} free, bids for ${all.filled}, ${all.left} unfilled, estimated ${cr(all.cash)}` : 'none';
    const resource = `<button class="value-row ${good === selected ? 'active' : ''} ${owned ? '' : 'none'}" data-do="resource:${good}" aria-label="${esc(name)}, ${info}">
        <span class="line">${badge(good)}<b class="cut">${esc(name)}</b>${owned ? '<span>' + owned + ' owned · ' + free + ' free</span>' : ''}</span>
        ${all ? `<small>Bids ${all.filled} · ${all.left} left · <b class="mint">≈ ${cr(all.cash)}</b></small>` : ''}
        ${order ? `<small class="mint">${orderLabel(order)}</small>` : ''}
        ${need ? `<small class="gold">Need ${need}${pending ? ' · ' + pending + ' on order' : ''}</small>` : ''}
      </button>`;
    return `<div class="resource-line" data-key="${good}">${splitAction(name, resource,
      action('buy', asks[0]?.[0]), owned ? action('sell', sellBook(v, good).bids[0]?.[0]) : '')}</div>`;
  };
  return `<section class="valuation" data-key="valuation">
    <details><summary><b>Liquidation estimate</b><strong class="mint">${cr(proceeds)}</strong></summary>
    <div class="row"><span>Cash ${cr(cash)} + sales</span><b class="gold">≈ ${cr(cash + proceeds)}</b></div>
    ${cashHeld ? `<small>Cash includes ${cr(cashHeld)} held for buys.</small>` : ''}
    <small>${orderLimit ? 'Order limit reached' : 'Sell now at depots · ' + cr(immediate)}</small>
    <small>Assumes delivery · Live bids can change.</small></details>
    ${tabs('resourcesFilter', { all: 'All', owned: 'Owned', needed: 'Needed' }, filter)}
    ${filter === 'needed' ? '<small>Construction shortfalls after free stock and paid freight.</small>' : ''}
    ${goods.map(row).join('') || (filter === 'needed' ? '<small>No building parts missing.</small>' : '<small>No goods owned.</small>')}
    <small>Owned includes held goods and freight. Left counts free units without bids after delivery.</small>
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
