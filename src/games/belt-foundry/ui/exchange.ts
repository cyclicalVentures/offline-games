import { chart, spark } from './chart';
import { button, clock, esc, fmt, tool } from './icons';
import { stepper, tabs } from './widgets';
import { pick } from './picker';
import { preview, type Instrument, cents } from './presentation';

import { badge, stockKinds } from './atlas';
import { stationName, type Stop } from './station';
import { exchanges, quote, UNFILLED_WORDS, CREDIT, GOOD_INFO, type Command, type View } from '../shared';
import { words, displayTime } from './presentation';
export const good = (item: Instrument) => badge(item.id);

export function sweep(item: Instrument, buy: boolean, qty: number, budget: number, station = 0) {
  const q = quote(item.offers, buy ? 'buy' : 'sell', station, qty, { maxSpend: buy ? cents(budget) : null });
  return {
    apart: buy ? q.apart : 0,
    size: q.filled,
    cost: q.cash / CREDIT,
    worst: (q.worst ?? 0) / CREDIT,
    avg: q.filled ? q.cash / CREDIT / q.filled : undefined,
    reason:
      q.why === 'budget'
        ? 'Budget is too low.'
        : q.why === 'noOffers' && item.book.depth[buy ? 'asks' : 'bids'][0] > q.filled
          ? 'More depth beyond the visible book.'
          : q.why
            ? UNFILLED_WORDS[q.why]
            : '',
  };
}

export function orders(v: View, collect = false) {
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
  return (
    pickups +
    Object.entries(v.me.orders)
      .reverse()
      .map(([id, o]) => {
        const open = o.state === 'open' || o.state === 'waiting';
        const left = o.qty - o.filled;
        return `<div class="rule"><div class="row"><b>${words(o.side)} · ${GOOD_INFO[o.good].name}</b>${open ? button('cancelOrder:' + id, 'Cancel') : displayTime(o.placed)}</div>
      ${words(o.kind)}${at(o.station)} ${o.limit !== null ? 'at ' + fmt(o.limit / CREDIT) : ''} ${o.stop ? ' · Trigger ' + fmt(o.stop / CREDIT) : ''}
      <p>Filled ${o.filled}/${o.qty} · ${fmt(o.cash / CREDIT)} cr${left ? ' · ' + left + ' ' + (o.why ? 'unfilled. ' + UNFILLED_WORDS[o.why] : words(o.state)) : ''}</p></div>`;
      })
      .join('') +
    '<h3>Recent fills</h3>' +
    Object.values(v.me.fills)
      .reverse()
      .map(
        (f) =>
          `<div class="row"><small>${displayTime(f.tick)}</small> ${words(f.side)} ${f.qty} ${GOOD_INFO[f.good].name.toLowerCase()}${at(f.station)} <span>${fmt(f.price / CREDIT)} cr each</span></div>`,
      )
      .join('')
  );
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
  field: 'qty' | 'price' | 'trigger' | 'budget' = 'qty';
  digits = '';
  replace = true;
  keypad() {
    const unit = this.field === 'qty';
    const key = (n: string, label = n, disabled = false) =>
      button('digit:' + n, label, undefined, '', disabled);
    const valid = Number(this.digits) > 0;
    return `<div class="number-grid">
      ${['7', '8', '9'].map((n) => key(n)).join('')}${key('back', 'Erase')}
      ${['4', '5', '6'].map((n) => key(n)).join('')}${key('clear', 'Clear')}
      ${['1', '2', '3'].map((n) => key(n)).join('')}${button('acceptDigits', 'Done', 'check', 'go', !valid)}
      ${key('.', '.', unit || (!this.replace && this.digits.includes('.')))}${key('0')}${key('00')}
    </div>`;
  }
  typeDigit(digit: string) {
    let next = this.replace ? '' : this.digits;
    this.replace = false;
    if (digit === 'clear') next = '';
    else if (digit === 'back') next = this.digits.slice(0, -1);
    else if (/^(?:[0-9]|00|\.)$/.test(digit)) {
      next = (next + digit).replace(/^0+(?=\d)/, '');
      if (next.startsWith('.')) next = '0' + next;
    }
    if (
      (this.field === 'qty' ? /^\d{0,6}$/ : /^\d{0,7}(?:\.\d{0,2})?$/).test(next) &&
      Number(next) <= (this.field === 'qty' ? 100000 : 1000000)
    )
      this.digits = next;
  }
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
  get stop() {
    return this.kind === 'stop' || this.kind === 'stopLimit';
  }
  get resting() {
    return this.kind === 'limit' || this.kind === 'stopLimit';
  }
  item(items: Instrument[]) {
    return items.find((i) => i.id === this.selected) ?? items[0];
  }
  open(item: Instrument, tab = 'book', buy = true, n = 1, available = 0) {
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
  }
  /** Where the goods are fetched, or where those lie that are sold. */
  place(item: Instrument, stops: readonly Stop[]): Stop | undefined {
    const stocked = (s: Stop) => this.buy || item.free[s.station] > 0;
    return (
      stops.find((s) => s.station === this.at && stocked(s)) ??
      stops.find((s) => s.near && stocked(s)) ??
      stops.find(stocked) ??
      stops.find((s) => s.near)
    );
  }
  /** One tap says where. There is nothing to say where goods for sale lie at one station only. */
  private places(item: Instrument, stops: readonly Stop[]) {
    const here = this.place(item, stops);
    const open = this.buy ? stops : stops.filter((s) => item.free[s.station] > 0);
    if (open.length < 2) return '';
    return `<div class="places" role="group" aria-label="${this.buy ? 'Fetch at' : 'Sell from'}"><span>${this.buy ? 'Fetch at' : 'Sell from'}</span>${open
      .map((s) => {
        const note = this.buy ? s.far : item.free[s.station] + ' there';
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
                  `<div class="row level ${sell ? 'coral' : 'mint'}"><i style="width:${(q * 100) / peak}%"></i><b>${fmt(p)}</b><span>${q}</span></div>`,
              )
              .join('')
          : '<p>No ' + (sell ? 'sellers' : 'buyers') + '</p>'
      }</div>`;
    return `<div class="row book-title"><h3>Order book</h3><span>Spread &nbsp;${bestAsk && bestBid ? fmt(bestAsk - bestBid) : '—'}</span></div>
      <div class="depth">${side(item.bids, false)}${side(item.asks, true)}</div>
      <div class="more-depth">${button('resource:' + item.id, 'What it is and how to make it', 'info')}</div>`;
  }
  history(item: Instrument) {
    const volume = item.book.volume;
    return `<div class="row">${item.history.length ? 'Minute candles' : 'Recent trades'} <span>${fmt(volume)} units traded</span></div>${chart(item.tape, item.history)}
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
  command(item: Instrument, stops: readonly Stop[]): Command {
    return {
      type: 'placeOrder',
      side: this.buy ? 'buy' : 'sell',
      kind: this.kind,
      good: item.id,
      station: this.place(item, stops)?.station ?? 0,
      qty: this.qty,
      limit: this.resting ? cents(this.price) : null,
      stop: this.stop ? cents(this.trigger) : null,
      maxSpend: !this.resting && this.buy ? cents(this.budget) : null,
    };
  }
  preview(item: Instrument, cash: number, space: number, stops: readonly Stop[] = []) {
    const side = this.buy ? item.asks : item.bids;
    const market = !this.resting;
    const station = this.place(item, stops)?.station;
    const walk = sweep(item, this.buy, this.qty, this.budget, station);
    const p = market ? walk : preview(item.offers, this.buy, this.qty, this.price, station);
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
      : this.buy && locked > cash
        ? 'Not enough available credits.'
        : this.buy && this.qty > space
          ? 'Depot full. Collect stock or cancel an open buy.'
          : !this.buy && this.qty > this.sellable(item, stops)
            ? 'Unload more stock or cancel a sell order.'
            : '';
    const diff = p.avg === undefined ? 0 : Math.abs(p.avg / side[0][0] - 1) * 100;
    const summary =
      market && !this.stop
        ? `Estimated fill ${p.size}/${this.qty} · ${fmt(p.cost)} cr${walk.reason ? ' · ' + (this.qty - p.size) + ' unfilled. ' + walk.reason : ''}`
        : this.stop
          ? 'Waits for a trade to cross ' + fmt(this.trigger) + '. Quotes cannot trigger it.'
          : !p.size
            ? 'No immediate fill. ' +
              (this.resting ? 'Remainder rests on the book.' : 'Unfilled quantity cancels.')
            : `Estimated ${p.size}/${this.qty} · ${fmt(p.cost)} cr · avg ${fmt(p.avg!)} · ${fmt(diff)}% slippage`;
    const reserve = this.buy
      ? `Max ${fmt(locked)} cr · ${this.qty} space${this.qty === 1 ? '' : 's'}`
      : market
        ? `Sell up to ${this.qty} units at market`
        : `Reserve ${this.qty} units · floor ${fmt(this.price)} cr`;
    return { p, problem, summary, reserve };
  }
  /** Where the goods get to, what a freighter has to bring first, and how long that takes. */
  private delivery({ apart, size }: { apart: number; size: number }, where: string, place: Stop | undefined, many: boolean) {
    if (!this.buy) return `Sold from ${where}.`;
    const fetch = `Your bots fetch them at ${where}.`;
    if (!place || !many) return fetch;
    if (this.stop || !size) return `${fetch} A freighter brings what lies at the other depot.`;
    if (!apart) return fetch;
    return `${apart === size ? (size === 1 ? 'A freighter brings it' : 'A freighter brings all ' + size) : `${size - apart} ${size - apart === 1 ? 'is' : 'are'} there. A freighter brings the other ${apart === 1 ? 'one' : apart}`} to ${where} in about ${clock(place.wait(apart))}.`;
  }
  private sellable(item: Instrument, stops: readonly Stop[]) {
    return item.free[this.place(item, stops)?.station ?? 0];
  }
  ticket(item: Instrument, cash: number, space: number, stops: readonly Stop[] = []) {
    const label = this.buy ? 'Buy' : 'Sell';
    const field = (name: string, title: string, value: number) =>
      `<div class="row">${button('digits:' + name, title, 'keypad', 'plain field-label')}${stepper(name, title, value, name === 'qty' ? 1 : 0.01, name === 'qty' ? 100000 : 1000000)}</div>`;
    const { p, problem, summary, reserve } = this.preview(item, cash, space, stops);
    const place = this.place(item, stops);
    const where = place && stops.length > 1 ? place.name : 'the depot';
    const inputs = this.review
      ? `<div class="stack trade-intent"><small>${types[this.kind]} order</small><h3>${label} ${this.qty} ${esc(item.label)}</h3><span>${!this.resting ? (this.buy ? 'Budget ' + fmt(this.budget) + ' cr total' : 'At available bids') : (this.buy ? 'At most ' : 'At least ') + fmt(this.price) + ' cr each'}</span>
      ${this.stop ? '<span>Trigger ' + fmt(this.trigger) + ' cr</span>' : ''}
      ${stops.length > 1 ? `<span>${this.buy ? 'Fetch at' : 'From'} ${where}${this.buy && place?.far ? ' · ' + place.far : ''}</span>` : ''}</div>`
      : `<div class="stack trade-fields">${field('qty', 'Quantity', this.qty)}
      ${!this.resting ? (this.buy ? field('budget', 'Total budget', this.budget) : '') : field('price', 'Limit price', this.price)}
      ${this.stop ? field('trigger', 'Trigger', this.trigger) : ''}
      ${this.places(item, stops)}</div>`;
    return `<div class="ticket-body" data-key="ticket">${inputs}
    <div class="stack estimate">
      <div class="row"><span>${this.buy ? fmt(cash) + ' cr free' : this.sellable(item, stops) + ' to sell'}</span><span>${space} spaces free</span></div>
      <strong>${reserve}</strong>
      ${problem ? '<div role="alert">' + problem + '</div>' : '<span>' + summary + '</span>'}
      <small>${this.resting ? 'Remainder stays open.' : 'Unfilled units cancel.'}</small><small class="delivery">${this.delivery(p, where, place, stops.length > 1)}</small>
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
          label,
          note: `<small>${meanings[value as keyof typeof types]}</small>`,
        })),
        this.kind,
      )}</div>`;
  }
  private ticketActions(item: Instrument, cash: number, space: number, pending: boolean, stops: readonly Stop[]) {
    const label = this.buy ? 'Buy' : 'Sell';
    const { problem } = this.preview(item, cash, space, stops);
    // Separate the review and confirm hit areas even for a rapid double tap.
    return `<div class="actions ${this.review ? 'confirm-order' : ''}">
      ${button(this.review ? 'edit' : 'market:book', this.review ? 'Edit' : 'Back', 'back')}
      ${button(this.review ? 'submit' : 'review', this.review ? 'Confirm ' + label.toLowerCase() : 'Review ' + label.toLowerCase(), 'check', 'hot', !!problem || pending)}</div>`;
  }
  /** `stops` are the places where goods can be fetched. */
  html(items: Instrument[], cash: number, space: number, account: string, pending = false, stops: readonly Stop[] = []) {
    const item = this.item(items);
    const quote = (p?: number) => (p === undefined ? '—' : fmt(p));
    const last = item.tape.at(-1);
    const ticket = this.tab === 'ticket';
    return `<section class="exchange ${this.focus ? 'focused' : ''} ${ticket ? 'trading' : ''}" data-key="trade">
    <section class="listing"><div class="row"><h2>Market</h2>${button('portfolio', 'Your account', 'cargo')}</div>
    <div class="stockhead"><span>Resource</span><span>Stock · Held</span><span>Bid</span><span>Ask</span><span>Trades</span></div>
    <div class="scroll">${items
      .map(
        (i) => `<button class="instrument ${i.id === item.id ? 'active' : ''}" data-do="good:${esc(i.id)}">
    <span class="line">${good(i)}<span class="cut">${esc(i.label)}</span></span>
    <span>${i.stock} <small>· ${i.locked}</small></span><span class="mint">${quote(i.bids[0]?.[0])}</span><span class="coral">${quote(i.asks[0]?.[0])}</span>${spark(i.tape)}</button>`,
      )
      .join('')}</div></section>
    <section class="detail" data-key="${esc(item.id)}"><div class="row trade-head">
    <div class="line">${ticket ? '' : '<span class="list-back">' + tool('list', 'All resources', 'back') + '</span>'}${good(item)}<h3>${esc(item.label)}</h3></div>
    ${ticket && !this.review ? this.ticketOptions() : '<small>Last ' + (last ? fmt(last[1]) + ' · ' + clock(last[0]) : '—') + '</small>'}</div>
    ${ticket ? '' : tabs('market', { book: 'Depth', chart: 'Trades', orders: 'My orders' }, this.tab)}
    <div class="scroll stack" data-key="${this.tab + this.review}">${this.tab === 'ticket' ? this.ticket(item, cash, space, stops) : this.tab === 'chart' ? this.history(item) : this.tab === 'orders' ? account : this.depth(item)}</div>
    ${this.tab === 'ticket' ? this.ticketActions(item, cash, space, pending, stops) : `<div class="actions">${button('side:buy', 'Buy · ' + quote(item.asks[0]?.[0]), undefined, 'go')}${button('side:sell', 'Sell · ' + quote(item.bids[0]?.[0]))}</div>`}</section></section>`;
  }
}
