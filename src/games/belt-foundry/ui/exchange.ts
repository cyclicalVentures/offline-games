import { chart, spark } from './chart';
import { button, clock, esc, fmt, tool } from './icons';
import { marketRoute } from './expedition/route-value';
import { onTheWay } from './freight';
import { stepper, tabs } from './widgets';
import { pick } from './picker';
import { spaceFor, transfers } from './controls';
import { purchaseProgress, type PickupDraft } from './purchases';
import { preview, type Instrument, cents } from './presentation';

import { badge, stockKinds } from './atlas';
import { stationName, type Stop } from './station';
import { VOLUME_TICKS, exchanges, quote, UNFILLED_WORDS, CREDIT, GOOD_INFO, TICK_RATE, type Command, type OrderView, type View } from '../shared';
import { words, displayTime, volumeText } from './presentation';
export const good = (item: Instrument) => badge(item.id);

/** An announcement is public but cannot be filled until its order actually opens. */
function outsideBids(item: Instrument) {
  return item.outsideBids?.map(({ price, units, opensIn, closesIn }) => {
    const left = (ticks: number) => clock(Math.ceil(ticks / TICK_RATE));
    const when = opensIn === null ? 'In bids' : 'Planned · Opens in ' + left(opensIn);
    return `<small class="outside-bid"><b>Outside buyer · ${fmt(units)} × ${fmt(price)} cr</b> · ${when} · Closes in ${left(closesIn)}</small>`;
  }).join('') ?? '';
}

function askDepth(item: Instrument, station: number) {
  return item.forPickup?.[station] ?? item.forPickup?.[0];
}

function offers(item: Instrument, buy: boolean, station: number) {
  const eligible = buy && askDepth(item, station);
  return eligible ? { ...item.offers, asks: eligible.levels } : item.offers;
}

export function sweep(item: Instrument, buy: boolean, qty: number, budget: number, station = 0) {
  const q = quote(offers(item, buy, station), buy ? 'buy' : 'sell', station, qty, { maxSpend: buy ? cents(budget) : null });
  return {
    apart: buy ? q.apart : 0,
    size: q.filled,
    cost: q.cash / CREDIT,
    worst: (q.worst ?? 0) / CREDIT,
    avg: q.filled ? q.cash / CREDIT / q.filled : undefined,
    reason:
      buy && q.why === 'noOffers' && askDepth(item, station)?.ownAsk ? 'Your ask stops the purchase.' :
      !buy && q.left && item.ownBid ? 'Your bid stops the sale.' : q.why === 'budget'
        ? 'Budget is too low.'
        : q.why === 'noOffers' && item.book.depth[buy ? 'asks' : 'bids'][0] > q.filled
          ? 'More depth beyond the visible book.'
          : q.why
            ? UNFILLED_WORDS[q.why]
            : '',
  };
}

export function orders(v: View, collect = false, draft?: PickupDraft, busy = false) {
  const count = exchanges(v.map);
  const many = count > 1;
  /** Where, if there is more than one place. */
  const at = (n: number) => (many ? ' · ' + stationName(v, n) : '');
  const pickups = collect
    ? v.me.depot.stations.slice(0, count)
        .flatMap(({ stock, held }, i) =>
          stockKinds(stock).map((g) => {
            const free = stock[g]! - (held[g] ?? 0);
            return free > 0 ? button('pickup:' + g + ':' + i, `Fetch ${free} ${GOOD_INFO[g].name.toLowerCase()}${many ? ' from ' + stationName(v, i) : ''}…`, 'trade') : '';
          }),
        )
        .join('')
    : '';
  const rows = Object.entries(v.me.orders).reverse();
  const active = (o: OrderView) => o.state === 'open' || o.state === 'waiting';
  const fills = Object.values(v.me.fills).reverse();
  const order = ([id, o]: [string, OrderView]) => {
    const left = o.qty - o.filled;
    const progress = o.filled && left ? 'Partial · ' : '';
    const prints = fills.filter((f) => f.order === +id);
    const detail = prints.length ? `<details data-key="prints-${id}"><summary>Fills · avg ${fmt(o.cash / CREDIT / o.filled)} cr</summary>
      ${prints.map((f) => `<small>${displayTime(f.tick)} · ${f.qty} at ${fmt(f.price / CREDIT)} cr${at(f.station)}</small>`).join('')}</details>` : '';
    return `<div class="rule market-order" data-key="order-${id}">
      <div class="row"><b>#${id} ${words(o.side)} · ${GOOD_INFO[o.good].name}</b><span>${progress}${words(o.state)}</span></div>
      <small>${words(o.kind)}${at(o.station)}${o.limit !== null ? ' at ' + fmt(o.limit / CREDIT) : ''}${o.stop ? ' · Trigger ' + fmt(o.stop / CREDIT) : ''} · ${displayTime(o.placed)}</small>
      <div>Filled ${o.filled}/${o.qty} · ${fmt(o.cash / CREDIT)} cr${left && o.why ? ' · ' + left + ' unfilled. ' + UNFILLED_WORDS[o.why] : ''}</div>
      ${active(o) ? '<div class="actions">' + button('cancelOrder:' + id, v.me.purchases?.[+id] ? 'Cancel unfilled' : 'Cancel') + button('replaceOrder:' + id, 'Cancel & replace') + '</div>' : ''}
      ${purchaseProgress(v, +id, busy, collect)}
      ${detail}
    </div>`;
  };
  const older = Object.keys(v.me.purchases ?? {}).filter((id) => !v.me.orders[+id]).map((id) =>
    `<div class="rule" data-key="purchase-${id}"><b>#${id} · ${GOOD_INFO[v.me.purchases![+id].good].name}</b>${purchaseProgress(v, +id, busy, collect)}</div>`).join('');
  const live = ([id, o]: [string, OrderView]) => {
    const p = v.me.purchases?.[+id];
    return active(o) || !!(p && (p.loading || p.transit || p.available.length));
  };
  const collection = collect && draft ? draft.html(v, busy) : '';
  return collection + transfers(v, true) + rows.filter(live).map(order).join('') + older + onTheWay(v) +
    pickups + rows.filter((row) => !live(row)).map(order).join('') || '<small>No orders yet.</small>';
}
const types = { market: 'Market', limit: 'Limit', stop: 'Stop market', stopLimit: 'Stop limit' };
const meanings = {
  market: 'Now, at the best offers',
  limit: 'Waits for your price',
  stop: 'Starts at a trigger price',
  stopLimit: 'Starts at a trigger, then waits for your price',
};
export class Exchange {
  selected = 'steel';
  tab = 'book';
  focus = false;
  buy = true;
  kind: keyof typeof types = 'market';
  qty = 1;
  price = 1;
  budget = 1;
  trigger = 1;
  review = false;
  /** The station that was chosen for the goods. Without a choice it is the nearest. */
  at?: number;
  ship?: number;
  destination: number | null = null;
  get stop() {
    return this.kind === 'stop' || this.kind === 'stopLimit';
  }
  get resting() {
    return this.kind === 'limit' || this.kind === 'stopLimit';
  }
  item(items: Instrument[]) {
    return items.find((i) => i.id === this.selected) ?? items[0];
  }
  open(item: Instrument, tab = 'book', buy = true, n = 1, available = 0, destination: number | null = item.receivers[0]?.id ?? null) {
    this.selected = item.id;
    this.tab = tab;
    this.focus = true;
    this.review = false;
    this.buy = buy;
    this.qty = n;
    const side = buy ? item.asks : item.bids;
    this.price = side[0]?.[0] ?? 1;
    this.trigger = this.price;
    this.budget = Math.max(0.01, available);
    this.kind = 'market';
    this.at = undefined;
    this.ship = undefined;
    this.destination = destination;
  }
  /** The host has already cancelled it. Preserve the original terms on the editable draft. */
  replaceOrder(item: Instrument, order: OrderView, cash: number) {
    this.open(item, 'ticket', order.side === 'buy', order.qty - order.filled, cash);
    this.at = order.station;
    this.kind = order.kind;
    if (order.limit !== null) this.price = order.limit / CREDIT;
    if (order.stop !== null) this.trigger = order.stop / CREDIT;
    if (order.maxSpend !== null) this.budget = Math.min(cash, order.maxSpend / CREDIT);
  }
  /** Where the goods are fetched, or where those lie that are sold. */
  place(item: Instrument, stops: readonly Stop[]): Stop | undefined {
    const stocked = (s: Stop) => this.buy || item.free[s.station] > 0 || this.eligible(item, s.station).length;
    return (
      stops.find((s) => s.station === this.at) ??
      stops.find((s) => s.near && stocked(s)) ??
      stops.find(stocked) ??
      stops.find((s) => s.near)
    );
  }
  private eligible(item: Instrument, station: number) {
    return item.cargo.filter((c) => c.station === station && c.free);
  }
  /** Pin both endpoints while the player edits. Never silently switch to another ship as one leaves range. */
  source(item: Instrument, stops: readonly Stop[], preferred: number, station = this.place(item, stops)?.station) {
    this.at = station;
    const eligible = this.eligible(item, station ?? 0);
    this.ship = (eligible.find((c) => c.ship === preferred) ?? eligible[0])?.ship;
  }
  private supply(item: Instrument, stops: readonly Stop[]) {
    const station = this.place(item, stops)?.station ?? 0;
    const eligible = this.eligible(item, station);
    const ship = this.ship === undefined ? eligible[0] : eligible.find((c) => c.ship === this.ship);
    const ready = item.free[station];
    const aboard = this.buy ? 0 : Math.max(0, this.qty - ready);
    const sum = (all: typeof eligible, key: 'free' | 'held' = 'free') => all.reduce((n, c) => n + c[key], 0);
    return { station, ready, aboard, eligible, ship, near: sum(eligible),
      far: sum(item.cargo.filter((c) => c.station !== station)),
      held: sum(item.cargo, 'held') };
  }
  /** One tap says where. Only the exchange stations have depots. */
  private places(item: Instrument, stops: readonly Stop[]) {
    const here = this.place(item, stops);
    const open = this.buy || this.at !== undefined || item.cargo.some((c) => c.station !== null)
      ? stops : stops.filter((s) => item.free[s.station] > 0);
    if (open.length < 2) return '';
    return `<div class="places" role="group" aria-label="${this.buy ? 'Fetch at' : 'Sell from'}"><span>${this.buy ? 'Fetch at' : 'Sell from'}</span>${open
      .map((s) => {
        const note = this.buy ? s.far : item.free[s.station] + ' ready';
        return `<button type="button" data-do="fetch:${s.station}" class="${s === here ? 'active' : ''}" aria-pressed="${s === here}"><b>${s.name}</b>${note ? '<small>' + note + '</small>' : ''}</button>`;
      })
      .join('')}</div>`;
  }
  depth(item: Instrument) {
    const bestBid = item.bids[0]?.[0],
      bestAsk = item.asks[0]?.[0];
    const peak = Math.max(1, ...[...item.bids, ...item.asks].map((v) => v[1]));
    const side = (
      rows: [number, number][],
      sell: boolean,
    ) => `<div><div class="row"><span>${sell ? 'Asks' : 'Bids'}</span><small>${item.book.depth[sell ? 'asks' : 'bids'][0]} units</small></div>
      ${
        rows.length
          ? rows

              .map(
                ([p, q]) =>
                  `<button class="row level ${sell ? 'coral' : 'mint'}" data-do="level:${sell ? 'buy' : 'sell'}:${cents(p)}"
                    aria-label="${sell ? 'Buy' : 'Sell'} limit at ${fmt(p)} cr, ${q} units offered"><i style="width:${(q * 100) / peak}%"></i><b>${fmt(p)}</b><span>${q}</span></button>`,
              )
              .join('')
          : '<p>No ' + (sell ? 'sellers' : 'buyers') + '</p>'
      }</div>`;
    return `${outsideBids(item)}<div class="row book-title"><h3>Tap a price for a limit</h3><span>Spread &nbsp;${bestAsk && bestBid ? fmt(bestAsk - bestBid) : '—'}</span></div>
      <div class="depth">${side(item.bids, false)}${side(item.asks, true)}</div>
      <div class="more-depth">${button('resource:' + item.id, 'What it is and how to make it', 'info')}</div>`;
  }
  history(item: Instrument) {
    const lifetime = item.tick >= VOLUME_TICKS || item.traded === undefined ? fmt(item.book.volume) + ' units total' : '';
    return `<div class="row">${item.history.length ? 'Minute candles' : 'Recent trades'} <span>${lifetime}</span></div>${chart(item.tape, item.history)}
    <div class="row"><small>Time</small><small>Price</small><small>Units</small></div>
    ${item.tape
      .slice(-20)
      .reverse()
      .map(
        ([t, p, n]) =>
          `<div class="row rule"><span>${clock(t)}</span><b>${fmt(p)}</b><span>${n}</span></div>`,
      )
      .join('')}`;
  }
  maximum(item: Instrument, cash: number, space: number, stops: readonly Stop[]) {
    const { station, ready, ship } = this.supply(item, stops);
    const room = Math.max(space, 0);
    if (!this.buy) return Math.min(100000, ready + Math.min(room, ship?.free ?? 0));
    if (this.resting) return cents(this.price) > 0 ? Math.max(0, Math.min(room, Math.floor(cents(cash) / cents(this.price)))) : 0;
    return sweep(item, true, room, Math.min(cash, this.budget), station).size;
  }
  private shortcuts(item: Instrument, cash: number, space: number, stops: readonly Stop[]) {
    const max = this.maximum(item, cash, space, stops);
    if (max < 2) return '';
    const choices = [10, 50, 100].filter((n) => n < max);
    return `<div class="actions quantities">${choices.map((n) => button('quantity:' + n, String(n))).join('')}${button('quantity:' + max, 'Max ' + max)}</div>`;
  }
  command(item: Instrument, stops: readonly Stop[]): Command {
    const { ship, station, aboard } = this.supply(item, stops);
    if (aboard && ship) return {
      type: 'sellCargo', ship: ship.ship, station, good: item.id, qty: this.qty, aboard,
      limit: this.resting ? cents(this.price) : null, stop: this.stop ? cents(this.trigger) : null,
    };
    return {
      type: 'placeOrder',
      ...(this.buy && { destination: this.destination }),
      side: this.buy ? 'buy' : 'sell',
      kind: this.kind,
      good: item.id,
      station,
      qty: this.qty,
      limit: this.resting ? cents(this.price) : null,
      stop: this.stop ? cents(this.trigger) : null,
      maxSpend: !this.resting && this.buy ? cents(this.budget) : null,
    };
  }
  preview(item: Instrument, cash: number, space: number, stops: readonly Stop[] = []) {
    const side = this.buy ? item.asks : item.bids;
    const market = !this.resting;
    const { station, aboard, ship, far, near } = this.supply(item, stops);
    const walk = sweep(item, this.buy, this.qty, this.budget, station);
    const p = market ? walk : preview(offers(item, this.buy, station), this.buy, this.qty, this.price, station);
    const dollars = market ? (this.buy ? this.budget : 1) : this.price;
    const locked = market ? this.budget : (cents(this.price) * this.qty) / 100;
    const valid =
      this.qty <= 100_000 &&
      [dollars, ...(this.stop ? [this.trigger] : [])].every((x) => Math.abs(cents(x) - x * 100) < 1e-7) &&
      [cents(dollars), this.qty, ...(this.stop ? [cents(this.trigger)] : [])].every(
        (n) => Number.isSafeInteger(n) && n > 0 && n <= 100_000_000,
      );
    const problem = !valid
      ? 'Use whole units and positive prices in credits, up to two decimals.'
      : this.buy && this.destination !== null && !item.receivers.some((r) => r.id === this.destination)
        ? 'Ship lost. Choose another ship or buy to depot.'
      : this.buy && locked > cash
        ? 'Not enough available credits.'
        : this.buy && this.qty > space
          ? 'Depot full. Collect stock or cancel an open buy.'
          : aboard && this.review
            ? 'Depot stock changed. Edit the order to use ship cargo.'
          : aboard > space
            ? 'Depot full. Free space or reduce the quantity.'
          : aboard > (ship?.free ?? 0)
            ? ship ? 'Reduce the quantity or choose another ship.' :
              near ? 'Choose a ship still in range.' :
              far ? 'Out of range. Fly closer to this depot to transfer.' :
              'No free cargo here. Check reservations or another depot.'
            : '';
    const own = this.buy ? askDepth(item, station)?.ownAsk : item.ownBid;
    const stopsAtOwn = own != null && (!this.resting || (this.buy ? cents(this.price) >= own : cents(this.price) <= own));
    const diff = p.avg === undefined || !side.length ? 0 : Math.abs(p.avg / side[0][0] - 1) * 100;
    const summary =
      market && !this.stop
        ? `Estimated fill ${p.size}/${this.qty} · ${fmt(p.cost)} cr${p.avg !== undefined ? ' · avg ' + fmt(p.avg) + ' cr' : ''}${walk.reason ? ' · ' + (this.qty - p.size) + ' unfilled. ' + walk.reason : ''}`
        : this.stop
          ? `Triggers on a trade at or ${this.buy ? 'above' : 'below'} ${fmt(this.trigger)} cr.`
          : !p.size
            ? 'No immediate fill. ' +
              (this.resting && !stopsAtOwn ? 'Remainder rests on the book.' : 'Unfilled quantity cancels.')
            : `Estimated ${p.size}/${this.qty} · ${fmt(p.cost)} cr · avg ${fmt(p.avg!)} · ${fmt(diff)}% slippage`;
    const reserve = this.stop && !problem
      ? this.buy
        ? `Reserves ${fmt(locked)} cr now · ${fmt((cents(cash) - cents(locked)) / CREDIT)} cr spendable`
        : `Reserves ${this.qty} units · ${fmt(cash)} cr spendable`
      : this.buy
      ? `Max ${fmt(locked)} cr · ${this.qty} space${this.qty === 1 ? '' : 's'}`
      : market
        ? `Sell up to ${this.qty} units at market`
        : `Reserve ${this.qty} units · floor ${fmt(this.price)} cr`;
    return { p, problem, summary, reserve, stopsAtOwn };
  }
  /** Where the goods get to, what a freighter has to bring first, and how long that takes. */
  private delivery({ apart, size }: { apart: number; size: number }, where: string, place: Stop | undefined, many: boolean, item: Instrument) {
    if (!this.buy) return `Sold from ${where}.`;
    const fetch = this.destination === null ? `Goods stay at ${where}.` : `Depot bots load them at ${where}.`;
    if (!place || !many) return fetch;
    if (this.stop || !size) return `${fetch} Freighters bring stock from other depots.`;
    if (!apart) return fetch;
    const freight = new Map<number, number>();
    quote(offers(item, true, place.station), 'buy', place.station, size, { freight });
    const eta = clock(place.wait(apart, freight));
    if (freight.size > 1)
      return `${size - apart} local. Freighters from ${freight.size} depots bring ${apart} to ${where} in about ${eta}.`;
    return `${apart === size ? (size === 1 ? 'A freighter brings it' : 'A freighter brings all ' + size) : `${size - apart} ${size - apart === 1 ? 'is' : 'are'} there. A freighter brings the other ${apart === 1 ? 'one' : apart}`} to ${where} in about ${eta}.`;
  }
  private destinationField(item: Instrument, station: number) {
    const target = item.receivers.find((r) => r.id === this.destination)?.ship;
    const options = [...item.receivers.map(({ id, ship }) => ({
      value: String(id), label: ship.name,
      say: 'Buy and load onto ' + ship.name + ', ' + spaceFor(ship, item.id) + ' fit, ' +
        (ship.near.station === station ? 'in range' : 'out of range'),
    })), { value: 'depot', label: 'Depot', say: 'Buy to depot' }];
    const select = this.review
      ? `<b>${target ? 'Buy &amp; load · ' + esc(target.name) : 'Buy to depot'}</b>`
      : pick('buyTo', 'Delivery', options, String(this.destination ?? 'depot'));
    if (!target) return this.review ? select : `<div class="buy-to">${select}<small>Keep at depot</small></div>`;
    const n = spaceFor(target, item.id);
    const note = target.near.station !== station ? 'Out of range · No auto flight' :
      n < this.qty ? 'In range · Extra waits at depot' : 'In range';
    return `<div class="buy-to">${select}<small>${this.review ? '' : 'Load ' + esc(target.name) + ' · '}${n} fit · ${note}</small></div>`;
  }
  private stock(item: Instrument, stops: readonly Stop[], space: number) {
    const { station, ready, near, far, held, ship, eligible } = this.supply(item, stops);
    const name = this.place(item, stops)?.name ?? 'Depot';
    const choose = eligible.length > 1 || (!ship && eligible.length) ?
      pick('saleShip', 'Source ship', eligible.map((c) => ({
        value: String(c.ship), label: c.name + ' · ' + c.free + ' free',
      })), String(ship?.ship)) : '';
    return `<div class="sale-stock">
      <div class="row"><b>${name} · ${ready} ready</b><span>${fmt(space)} / ${fmt(item.capacity)} free</span></div>
      <div class="row"><span class="${near ? 'mint' : ''}">${near} in range</span><span class="${far ? 'coral' : ''}">${far} out of range</span></div>
      <small>Reserved · ${item.reserved[station]} at depot · ${held} aboard</small>
    </div>${choose}`;
  }
  ticket(item: Instrument, cash: number, space: number, stops: readonly Stop[] = [], v?: View) {
    const label = this.buy ? 'Buy' : 'Sell';
    const field = (name: string, title: string, value: number) =>
      `<div class="row">${'<span>' + title + '</span>'}${stepper(name, title, value, name === 'qty' ? 1 : 0.01, name === 'qty' ? 100000 : 1000000)}</div>`;
    const { p, problem, summary, reserve, stopsAtOwn } = this.preview(item, cash, space, stops);
    const place = this.place(item, stops);
    const where = place && stops.length > 1 ? place.name : 'the depot';
    const { ready, aboard, ship, station } = this.supply(item, stops);
    const inputs = this.review
      ? `<div class="stack trade-intent"><small>${types[this.kind]} order</small><h3>${label} ${this.qty} ${esc(item.label)}</h3><span>${!this.resting ? (this.buy ? 'Budget ' + fmt(this.budget) + ' cr total' : 'At available bids') : (this.buy ? 'At most ' : 'At least ') + fmt(this.price) + ' cr each'}</span>
      ${this.stop && !problem ? `<span>${summary}</span>` : ''}
      ${stops.length > 1 ? `<span>${this.buy ? 'Fetch at' : 'From'} ${where}${this.buy && place?.far ? ' · ' + place.far : ''}</span>` : ''}</div>`
      : `<div class="stack trade-fields">${field('qty', 'Quantity', this.qty)}
      ${this.shortcuts(item, cash, space, stops)}
      ${!this.resting ? (this.buy ? field('budget', 'Total budget', this.budget) : '') : field('price', 'Limit price', this.price)}
      ${this.stop ? field('trigger', 'Trigger', this.trigger) : ''}
      ${this.places(item, stops)}${this.buy ? '' : this.stock(item, stops, space)}</div>`;
    if (aboard && !this.review) {
      const source = ship ? esc(ship.name) : 'ship';
      const limit = this.resting ? this.price : undefined;
      const now = preview(item.offers, false, ready, limit, station);
      const possible = ready + Math.min(aboard, ship?.free ?? 0, Math.max(0, space));
      const after = possible === this.qty ? p : preview(item.offers, false, possible, limit, station);
      const blocked = stopsAtOwn && after.size < possible;
      const terms = this.resting ? 'Limit ' + fmt(this.price) + ' cr · ' + (blocked ? 'Remainder cancels.' : 'Remainder stays open.') :
        (this.stop ? 'Market price when triggered.' : 'Market price at arrival.') + ' Unfilled units cancel.';
      return `<div class="ticket-body" data-key="ticket">${inputs}
        <div class="stack estimate">
      ${this.review ? '' : `<small>${meanings[this.kind]}</small>`}
          <strong>${problem ? 'Planned' : 'Sell'} · ${this.qty} ${esc(item.label)}</strong>
          <span>${ready} ready + ${aboard} from ${source}</span>
          ${problem ? '<div role="alert">' + problem + '</div>' : `<span>Bots deliver to ${where} first.</span>`}
          <small>${this.stop ? 'Trigger starts after delivery. ' : ''}${terms}</small>
          <small>${item.orderLimit ? 'Order limit reached' : ready ? `Depot now · ${now.size}/${ready} for ${fmt(now.cost)} cr` : 'Depot now · None ready'}</small>
          <small>After delivery · ≈ ${after.size}/${this.qty} for ${fmt(after.cost)} cr${after.size < this.qty ? ' · ' + (this.qty - after.size) + ' unfilled' : ''}${after.avg !== undefined ? ' · avg ' + fmt(after.avg) + ' cr' : ''}</small>
          ${blocked ? '<small>Your bid stops the sale.</small>' : ''}
        </div></div>`;
    }
    return `<div class="ticket-body" data-key="ticket">${inputs}
    <div class="stack estimate">
      ${this.review ? '' : `<small>${meanings[this.kind]}</small>`}
      ${!this.stop || problem ? '' : `<strong class="gold">${reserve}</strong>`}
      ${this.buy ? this.destinationField(item, station) : ''}
      ${this.stop && this.buy && !problem ? `<small>Reserves ${fmt(this.qty)} of ${fmt(space)} free depot spaces.</small>` :
        this.buy || this.review ? `<div class="row"><span>${this.buy ? fmt(cash) + ' cr free' : ready + ' to sell'}</span><span>${fmt(space)} / ${fmt(item.capacity)} free</span></div>` : '<span>' + ready + ' to sell</span>'}
      ${this.stop && !problem ? '' : `<strong>${reserve}</strong>`}
      ${problem ? '<div role="alert">' + problem + '</div>' : this.stop && this.review ? '' : '<span>' + summary + '</span>'}
      ${!problem && v && this.buy && this.kind === 'market'
        ? marketRoute(v, this.destination, station, item.id, this.qty, cents(this.budget)) : ''}
      ${!this.buy && item.orderLimit ? '<small>Order limit reached.</small>' : ''}
      <small>${this.resting && stopsAtOwn && p.size < this.qty ? (this.buy ? 'Your ask stops the purchase.' : 'Your bid stops the sale.') + ' Unfilled units cancel.' : this.resting ? 'Remainder stays open.' : 'Unfilled units cancel.'}</small><small class="delivery">${this.delivery(p, where, place, stops.length > 1, item)}</small>
    </div></div>`;
  }
  private ticketOptions() {
    return `<div class="trade-options">
      ${tabs('side', { buy: 'Buy', sell: 'Sell' }, this.buy ? 'buy' : 'sell')}
      ${pick(
        'kind',
        'Order type',
        Object.entries(types).map(([value, label]) => ({
          value,
          label: value === 'stop' ? 'Stop' : label,
          say: label + '. ' + meanings[value as keyof typeof types],
        })),
        this.kind,
      )}</div>`;
  }
  private ticketActions(item: Instrument, cash: number, space: number, pending: boolean, stops: readonly Stop[]) {
    const label = this.buy ? 'Buy' : 'Sell';
    const { problem } = this.preview(item, cash, space, stops);
    if (!this.review && this.supply(item, stops).aboard) {
      // The Sell button on Depth is on the right. A second tap there must never send an order.
      return `<div class="actions">${button('sellCargo', 'Transfer & sell', 'trade', 'hot', !!problem || pending)}${button('market:book', 'Back', 'back')}</div>`;
    }
    // A market ticket already shows the quantity, budget and live estimate. Keep the
    // deliberate action opposite the button that opened it on Depth.
    if (this.kind === 'market' && !this.review)
      return `<div class="actions ${this.buy ? '' : 'confirm-order'}">
        ${button('market:book', 'Back', 'back')}
        ${button('submit', (this.buy ? (this.destination === null ? 'Buy to depot' : 'Buy & load') : label) + ' ' + this.qty + ' ' + item.label + ' at market', 'check', 'hot', !!problem || pending)}</div>`;
    // Separate the review and confirm hit areas even for a rapid double tap.
    return `<div class="actions ${this.review ? 'confirm-order' : ''}">
      ${button(this.review ? 'edit' : 'market:book', this.review ? 'Edit' : 'Back', 'back')}
      ${button(this.review ? 'submit' : 'review', this.review ? 'Confirm ' + label.toLowerCase() : 'Review ' + label.toLowerCase(), 'check', 'hot', !!problem || pending)}</div>`;
  }
  /** `stops` are the places where goods can be fetched. */
  html(items: Instrument[], cash: number, space: number, account: string, pending = false, stops: readonly Stop[] = [], v?: View, cargo = false) {
    const item = this.item(items);
    const quote = (p?: number) => (p === undefined ? '—' : fmt(p));
    const last = item.tape.at(-1);
    const ticket = this.tab === 'ticket';
    const { near, far, ready } = this.supply(item, stops);
    const first = item.offers.bids[0];
    const hint = !first && item.ownBid ? 'Your bid is first' : near ? near + ' in range' : !ready && far ? 'Out of range' : '';
    return `<section class="exchange ${this.focus ? 'focused' : ''} ${ticket ? 'trading' : ''}" data-key="trade">
    <section class="listing"><div class="row">${cargo ? button('showCargo', 'Ship cargo', 'ship') : '<h2>Market</h2>'}${button('portfolio', 'Your account', 'cargo')}</div>
    <div class="stockhead"><span>Resource</span><span>Depot · Held</span><span>Bid</span><span>Ask</span><span aria-label="Units traded in the last 15 game minutes">Vol. 15m</span></div>
    <div class="scroll">${items
      .map(
        (i) => `<button class="instrument ${i.id === item.id ? 'active' : ''}" data-do="good:${esc(i.id)}">
    <span class="line">${good(i)}<span class="cut">${esc(i.label)}</span></span>
    <span>${i.stock} <small>· ${i.locked}</small></span><span class="mint">${quote(i.bids[0]?.[0])}</span><span class="coral">${quote(i.asks[0]?.[0])}</span>
    <span class="trade-volume" aria-label="${volumeText(i.traded, i.tick)}">${i.traded === undefined ? '—' : fmt(i.traded)}${i.tape.length >= 2 ? spark(i.tape) : ''}</span></button>`,
      )
      .join('')}</div></section>
    <section class="detail" data-key="${esc(item.id)}"><div class="row trade-head">
    <div class="line">${ticket ? '' : '<span class="list-back">' + tool('list', 'All resources', 'back') + '</span>'}${good(item)}<h3>${esc(item.label)}</h3></div>
    ${ticket && !this.review ? this.ticketOptions() : `<span class="last-trade"><small>Last ${last ? fmt(last[1]) + ' · ' + clock(last[0]) : '—'}</small><b>${volumeText(item.traded, item.tick)}</b></span>`}</div>
    ${ticket ? '' : tabs('market', { book: 'Depth', chart: 'Trades', orders: 'My orders' }, this.tab)}
    <div class="scroll stack" data-key="${this.tab + this.review}">${this.tab === 'ticket' ? this.ticket(item, cash, space, stops, v) : this.tab === 'chart' ? this.history(item) : this.tab === 'orders' ? account : this.depth(item)}</div>
    ${this.tab === 'ticket' ? this.ticketActions(item, cash, space, pending, stops) : `<div class="actions">${button('side:buy', 'Buy · ' + quote(item.asks[0]?.[0]), undefined, 'go')}<button class="sell-quote" data-do="side:sell">Sell · ${quote(first && first[0] / CREDIT)}${hint ? '<small>' + hint + '</small>' : ''}</button></div>`}</section></section>`;
  }
}
