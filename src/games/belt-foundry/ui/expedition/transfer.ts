import {
  GOOD_INFO, goodsIn, isGood, isShut, personName,
  type Command, type Good, type OwnShipView, type PriceTier, type View,
} from '../../shared';
import { badge } from '../atlas';
import { Haul, inRangeFirst, nearbyShip, owned, ready, spaceFor, transfers } from '../controls';
import { button, esc, fmt, icon } from '../icons';
import { pick } from '../picker';
import { depotAt, stationName, stationNear } from '../station';
import { stepper, tabs } from '../widgets';
import { colonyVolume, credits, directTrip, estimate, estimateTime, fares, freeAboard, levels, passengerEstimate, quoteTime, settlement, type OpenOffer } from './offers';
import { passengers, quality } from './passengers';

type Tab = 'goods' | 'passengers' | 'colony';
const range = (near: boolean) => near ? '<small class="mint">In range</small>' : '<small>Out of range</small>';
const valid = (n: number, cap: number) => Number.isInteger(n) && n > 0 && n <= cap;
const peopleTabs = { goods: 'Goods', passengers: 'Passengers' };
const amount = (n: number, max: number, people = false) => `<div class="line manifest-count">
  ${stepper('transferQty', people ? 'Passengers' : 'Quantity', n, 1, Math.max(1, max))}
  ${button('transferMax', 'Max', undefined, '', !max)}</div>`;
const total = (tiers: PriceTier[]) => tiers.reduce((n, [, qty]) => n + qty, 0);

/**
 * Prices come from the host's funded tiers. They already exclude held cash
 * and the Colony's food and water reserve. Each resource is quoted on its
 * own, without predicting another company's handovers.
 */
export function colonyTrade(v: View, s: OwnShipView, good: Good, receive: boolean, n: number, limit: number | null) {
  const { station, town } = v.colony!;
  const tiers = (receive ? town.quotes.asks : town.quotes.bids)[good] ?? [];
  const capacity = receive ? spaceFor(s, good) : freeAboard(s, good);
  let budget = receive ? Math.max(0, v.me.cash - v.me.cashHeld) : Infinity;
  const atLimit = (rows: PriceTier[], bound: number | null) => {
    if (bound === null) return rows;
    const stop = rows.findIndex(([p]) => receive ? p > bound : p < bound);
    return stop < 0 ? rows : rows.slice(0, stop);
  };
  // Assume earlier matching loads go first. Left includes pickups in progress.
  // Carried sales are still unpaid. Paid purchases have already left the
  // quote. The owner's cargo.held includes queued stock, so never subtract it again.
  const transfers = Object.values(v.me.transfers);
  let remaining = tiers, ahead = 0;
  for (const t of transfers) {
    if (t.station !== station || t.deal?.side !== (receive ? 'buy' : 'sell') || t.state !== 'moving') continue;
    const pending = (t.left[good] ?? 0) + (receive ? 0 : t.carried[good] ?? 0);
    if (!pending) continue;
    const fill = estimate(atLimit(remaining, t.deal.limit), pending, budget);
    ahead += fill.units;
    budget -= fill.cash;
    let skip = fill.units;
    remaining = remaining.flatMap(([p, qty]): PriceTier[] => {
      const taken = Math.min(qty, skip);
      skip -= taken;
      return qty > taken ? [[p, qty - taken]] : [];
    });
  }
  const allowed = atLimit(remaining, limit);
  const blocked = !tiers.length ? 'No current offer' : !remaining.length ? 'Covered by your pending trades' :
    !allowed.length ? 'Outside your price limit' : !s.crew.bots ? 'No bots aboard' :
    isShut(s) ? 'Needs a working airlock' : transfers.length >= 8 ? 'Wait for a transfer to finish' :
    !capacity ? (receive ? 'No room aboard' : 'None free aboard') :
    allowed[0][0] > budget ? `Need ${credits(allowed[0][0] - budget)} more` : '';
  const max = blocked ? 0 : estimate(allowed, Math.min(100000, capacity), budget).units;
  return { tiers, capacity, budget, ahead, max, blocked, price: estimate(allowed, Math.min(n, max), budget) };
}

/**
 * Only the choices that belong to the player. Each draw and each press checks
 * them against the latest view. Never retarget a transfer to a nearer depot.
 */
export class TransferPlan {
  readonly cargo = new Haul();
  tab: Tab = 'goods';
  readonly selected = new Set<number>();
  private limit: number | null = null;
  private expanded = false;

  constructor(v: View, public ship: number, station?: number, tab: Tab = 'goods', good?: Good) {
    const s = v.ships[ship];
    this.cargo.station = station ?? (s?.own ? s.near.station : null) ?? stationNear(v, ship);
    this.cargo.good = good ?? 'steel';
    this.tab = tab;
  }

  get station() {
    return this.cargo.peer === 'depot' ? this.cargo.station : undefined;
  }

  near(s: OwnShipView) {
    const { peer } = this.cargo;
    return peer === 'depot' ? s.near.station === this.station : s.near.ships.includes(peer);
  }

  private clear() {
    this.cargo.n = 1;
    this.limit = null;
    this.selected.clear();
  }

  switchShip(v: View, ship: number) {
    if (this.ship === ship) return;
    this.ship = ship;
    if (this.expanded) this.cargo.select(this.cargo.good, ship);
    if (this.cargo.peer === ship) {
      this.cargo.peer = 'depot';
      this.cargo.station = stationNear(v, ship);
    }
    this.clear();
  }

  choose(name: string, value: string) {
    if (name === 'transferWith') {
      this.expanded = false;
      const [place, id] = value.split(':');
      this.cargo.peer = place === 'ship' ? Number(id) : 'depot';
      this.cargo.station = place === 'station' ? Number(id) : undefined;
      if (this.tab === 'colony' || place === 'ship') this.tab = 'goods';
    } else if (name === 'transferGood' && isGood(value)) this.cargo.select(value);
    else return;
    this.clear();
  }

  private delivery(v: View) {
    const aboard = passengers(v, this.ship).filter(({ person: p }) =>
      p.ship === this.ship && p.state === 'aboard' && p.health > 0);
    const selected = aboard.filter(({ id }) => this.selected.has(id));
    const tiers = v.colony!.town.quotes.fares;
    const fare = passengerEstimate(tiers, selected.map(({ person }) => person));
    return { aboard, selected, tiers, fare };
  }

  private selection(v: View, s: OwnShipView, good = this.cargo.good) {
    const { receive, n } = this.cargo;
    return colonyTrade(v, s, good, receive, n, good === this.cargo.good ? this.limit : null);
  }

  maximum(v: View, s: OwnShipView) {
    const town = this.station === v.colony!.station;
    if (this.tab === 'passengers') {
      if (town) return Math.min(this.delivery(v).aboard.length, total(v.colony!.town.quotes.fares));
      const waiting = v.colony!.waiting[this.station!]?.count ?? 0;
      return Math.min(s.life?.free ?? 0, waiting);
    }
    return town ? this.selection(v, s).max : this.cargo.maximum(v, this.ship);
  }

  edit(key: string, arg: string, side: string | undefined, v: View, s: OwnShipView) {
    const town = this.station === v.colony!.station;
    if (key === 'manifest' && (arg === 'goods' || arg === 'passengers' || (town && arg === 'colony'))) {
      this.expanded = false;
      this.tab = arg;
      this.clear();
    } else if (key === 'direction') {
      this.cargo.receive = arg === 'receive';
      this.clear();
    } else if (key === 'offer' && isGood(arg) && town && this.tab === 'colony' && (side === 'bids' || side === 'asks')) {
      const receive = side === 'asks';
      this.expanded = !(this.expanded && this.cargo.good === arg && this.cargo.receive === receive);
      this.cargo.receive = receive;
      this.cargo.select(arg, this.ship);
      this.clear();
    } else if (key === 'transferMax') {
      const n = Math.max(1, this.maximum(v, s));
      if (this.tab === 'passengers') this.cargo.n = n;
      else this.cargo.edit(n);
    }
    else if (key === 'traveller') {
      const id = Number(arg);
      if (!this.selected.delete(id)) this.selected.add(id);
    } else if (key === 'selectAboard') {
      const any = this.selected.size;
      this.selected.clear();
      if (!any) for (const { id } of this.delivery(v).aboard) this.selected.add(id);
    } else if (key === 'protect') {
      if (this.limit !== null) this.limit = null;
      else {
        const price = this.tab === 'passengers' ? this.delivery(v).fare?.base : this.selection(v, s).price.last;
        if (price) this.limit = price;
      }
    }
  }

  command(v: View, s: OwnShipView): Command | undefined {
    const ship = this.ship;
    if (!v.colony || !this.near(s) || v.ships[ship] !== s || v.result || (this.tab === 'colony' && !this.expanded)) return;
    const town = this.station === v.colony.station;
    const { n, good, receive } = this.cargo;
    if (this.tab === 'passengers') {
      if (this.station === undefined) return;
      if (!town) {
        if (s.life?.berths && valid(n, this.maximum(v, s))) return { type: 'board', ship, count: n };
        return;
      }
      const { fare, selected } = this.delivery(v);
      if (!fare || !fare.total || selected.length !== this.selected.size || fare.base < (this.limit ?? 0)) return;
      return { type: 'disembark', ship, people: selected.map(({ id }) => id), least: this.limit };
    }
    if (!valid(n, this.maximum(v, s)) || (!town && this.cargo.active(v, ship))) return;
    return town ? { type: 'deal', ship, side: receive ? 'buy' : 'sell', good, qty: n, limit: this.limit }
      : this.cargo.command(ship, v);
  }

  private journey(v: View, s: OwnShipView, busy: boolean, progress?: string) {
    const near = this.near(s);
    const withShip = this.station === undefined;
    const others = owned(v);
    const station = this.station;
    const peer = withShip ? 'ship:' + this.cargo.peer : 'station:' + station;
    const options = [
      ...v.map.stations.map((_, i) => ({
        label: stationName(v, i), value: 'station:' + i, reachable: s.near.station === i, note: range(s.near.station === i), icon: icon('depot'),
      })),
      ...others.filter(({ id }) => id !== this.ship).map(({ id, s: other }) => ({
        label: other.name, value: 'ship:' + id, reachable: s.near.ships.includes(id), note: range(s.near.ships.includes(id)), icon: icon('ship'),
      })),
    ].sort(inRangeFirst);
    const here = station === v.colony!.station;
    return `<div class="scroll stack journey">
      <label>Ship${pick('transferShip', 'Ship', others.map(({ id, s }) => ({ value: String(id), label: s.name, icon: icon('ship') })), String(this.ship))}</label>
      <label>With${pick('transferWith', 'Destination', options, peer)}</label>
      ${!near && !here && this.tab === 'goods' && !v.practice ? nearbyShip(v, this.ship, s) : ''}
      ${near ? '<b class="mint">In transfer range</b>' : station !== undefined
        ? button('approach', 'Fly to ' + stationName(v, station), 'move', 'go', busy || !ready(s))
        : '<p>Bring the ships within airlock range.</p>'}
      ${withShip ? '' : here ? `<small>${this.tab === 'passengers' ? quoteTime(v) : estimateTime(v, !near)} · Prices can change. Paid per load at handover.</small>`
        : this.tab === 'passengers' ? '' : `<small>${v.colony!.waiting[station!]?.count ?? 0} waiting · Depot cargo belongs to you. Buy or sell on the Market.</small>`}
      ${station === undefined ? '' : directTrip(v, s, station)}
      ${transfers(v, false, progress)}
    </div>`;
  }

  private protection(price?: number) {
    if (!price && !this.limit) return '';
    const name = this.expanded ? (this.cargo.receive ? 'Max' : 'Min') : this.tab === 'passengers' ? 'Min. base' : this.cargo.receive ? 'Max. per unit' : 'Min. per unit';
    const hint = this.expanded ? `aria-label="${name} per unit · ${credits(this.limit ?? price!)}"` : '';
    return `<button class="row" ${hint} aria-pressed="${!!this.limit}" data-do="protect"><span>${name} · ${credits(this.limit ?? price!)}</span><b>${this.limit ? 'On' : 'Off'}</b></button>`;
  }

  /** Both ways into a trade use one quantity, limit, estimate and command. */
  private trade(v: View, s: OwnShipView) {
    const { good, n, receive } = this.cargo;
    const { price, tiers, capacity, budget, ahead, max, blocked } = this.selection(v, s);
    const offered = total(tiers);
    const rest = receive ? 0 : capacity - max;
    const label = receive ? 'Buy' : 'Sell';
    const stock = receive ? `Room for ${fmt(capacity)} · ${credits(budget)} free${ahead ? ' after pending buys' : ''}`
      : (this.expanded ? '' : `Free aboard ${fmt(capacity)} · `) + `Company owns ${fmt(v.me.owned[good] ?? 0)}`;
    const partial = !rest ? '' : max && n < max ? `Up to ${fmt(max)} now` :
      `<span class="gold">${max ? 'Partial · ' : ''}${fmt(rest)} unfilled</span>`;
    const action = max && valid(n, max) ? `${label} ${fmt(n)} ${GOOD_INFO[good].name}` : `${label} 0 units`;
    const value = price.units ? `${credits(price.cash)} for ${fmt(price.units)} ${price.units === 1 ? 'unit' : 'units'}` : '0 cr';
    const body = `${this.expanded ? '' : `<small class="deal-volume">Colony ${receive ? 'sells' : 'buys'} · ${colonyVolume(v, !receive, good)}</small>`}
      <div class="trade-total">
        <b class="${receive ? 'gold' : 'mint'}">Est. ${receive ? 'cost' : 'payout'} · ${value}</b>
        <small>${stock}${partial ? ' · ' + partial : ''}${ahead ? ` · ${fmt(ahead)} in earlier trades` : ''}</small>
      </div>
      ${blocked ? `<small class="gold">${blocked}</small>` : ''}
      ${tiers.length > (this.expanded ? 1 : 0) ? `<small>${this.expanded ? '' : (receive ? 'For sale ' : 'Wants ') + fmt(offered) + ' units · '}${levels(tiers)}</small>` : ''}
      ${max ? amount(n, max) : ''}
      ${!valid(n, max) && max ? `<span class="coral">Choose 1 to ${fmt(max)} units.</span>` : ''}`;
    return { body, action, protect: this.protection(price.last) };
  }

  private openOffer(v: View, s: OwnShipView, busy: boolean): OpenOffer | undefined {
    if (!this.expanded) return;
    const { good, receive } = this.cargo;
    this.cargo.sync(this.ship, [{ good, max: this.maximum(v, s) }]);
    const { body, action, protect } = this.trade(v, s);
    const press = this.near(s) ? button('sendTransfer', action, 'trade', 'go', busy || !this.command(v, s))
      : '<small>Out of range</small>';
    return { good, side: receive ? 'asks' : 'bids', body: `<div class="stack town-trade">${body}<div class="town-actions">${protect}${press}</div></div>` };
  }

  private goods(v: View, s: OwnShipView, town: boolean) {
    const choices = town ? goodsIn(v.mode)
      .map((good) => ({ good, max: this.selection(v, s, good).max }))
      .filter((o) => o.max).sort((a, b) => b.max - a.max) : this.cargo.options(v, this.ship);
    this.cargo.sync(this.ship, choices);
    const { receive, good, n, peer } = this.cargo;
    const action = receive ? 'Receive' : 'Send';
    const way = `<div class="line haul-way">${tabs('direction', town ? { send: 'Sell', receive: 'Buy' } : { send: 'Send', receive: 'Receive' }, receive ? 'receive' : 'send')}
      ${!town && !receive && this.station !== undefined ? button('bulk:' + this.station, 'Bulk', 'cargo') : ''}</div>`;
    const quantity = (max: number) => town ? (receive ? 'Buy up to ' : 'Sell up to ') + fmt(max) : fmt(max) + ' available';
    const options = choices.map(({ good: g, max }) => ({
      value: g, label: GOOD_INFO[g].name + ' · ' + quantity(max), icon: badge(g),
    }));
    if (town) {
      if (!options.some(o => o.value === good)) options.push({ value: good, label: GOOD_INFO[good].name + ' · ' + quantity(0), icon: badge(good) });
      const { body, action, protect } = this.trade(v, s);
      return { action, body: way + pick('transferGood', 'Goods', options, good) + body + protect };
    }
    const peerShip = peer !== 'depot' && v.ships[peer];
    const other = peerShip && peerShip.own ? peerShip.cargo :
      this.station === undefined ? undefined : depotAt(v, this.station);
    const source = receive ? other : s.cargo;
    const max = this.maximum(v, s);
    const free = (store: typeof source) => (store?.stock[good] ?? 0) - (store?.held[good] ?? 0);
    return {
      body: `${way}
        ${options.length ? pick('transferGood', 'Goods', options, good) : !s.crew.bots ? '<p>No bots aboard.</p>' : '<p>No free goods fit at this destination.</p>'}
        ${max ? amount(n, max) : ''}
        ${!valid(n, max) && max ? `<span class="coral">Choose 1 to ${fmt(max)} units.</span>` : ''}
        <div class="row haul-stock"><span>Free aboard · ${fmt(free(s.cargo))}</span><span>At ${peerShip && peerShip.own ? esc(peerShip.name) : 'depot'} · ${fmt(free(other))}</span></div>
        <small>${receive && !this.near(s) && max ? 'Ready for pickup · Out of range.' : 'Your bots carry the goods.'}</small>`,
      action: max ? `${action} ${fmt(n)} ${GOOD_INFO[good].name}` : 'No cargo selected',
    };
  }

  private people(v: View, s: OwnShipView, town: boolean) {
    const { life } = s;
    const list = passengers(v, this.ship);
    const { n } = this.cargo;
    if (!town) {
      const waiting = v.colony!.waiting[this.station!]?.count ?? 0;
      const max = this.maximum(v, s);
      const waitingToBoard = list.some(({ person: p }) => p.state === 'boarding' && p.place === 'depot');
      const needed = life ? Math.max(life.taken, life.people) + Math.min(n, max) : 0;
      const lowAir = life?.berths && life.air.people < needed;
      return {
        body: `<div class="row"><b>${waiting} waiting</b><b>${life?.free ?? 0} reachable berths</b></div>
          ${max ? amount(n, max, true) : ''}
          ${lowAir ? `<b class="coral">Air for ${life.air.people} of ${needed}. Check generator power and water.</b>` : ''}
          ${!life?.berths ? '<p>Fit a cabin with an airlock path before boarding.</p>' :
            `<p>${life.taken}/${life.berths} berths taken · ${life.people} aboard</p>`}
          ${max && !valid(n, max) ? `<span class="coral">Choose 1 to ${max} passengers.</span>` : ''}
          ${waitingToBoard ? button('cancelBoard', 'Call back waiting passengers', 'back') : ''}
          <small>Stay close while passengers cross. They need air, food and water aboard.</small>`,
        action: max ? 'Board ' + n : '',
      };
    }
    const { aboard, tiers, fare, selected } = this.delivery(v);
    const leaving = list.filter(({ person: p }) => p.state === 'leaving').length;
    const stale = selected.length !== this.selected.size;
    return {
      body: `<div class="row"><b>${aboard.length} aboard</b>${aboard.length || stale ? button('selectAboard', this.selected.size ? 'Clear' : 'Select all') : ''}</div>
        ${fares(tiers)}
        ${stale ? '<p class="coral">The passenger list changed. Clear your selection and choose again.</p>' :
          fare ? `<b>Estimated payout · ${credits(fare.total)}</b>` :
          this.selected.size ? `<p class="coral">The colony has fares for ${total(tiers)} ${total(tiers) === 1 ? 'person' : 'people'}. Select fewer passengers.</p>` : ''}
        ${leaving ? button('recall', 'Recall passengers · ' + leaving, 'back') : ''}
        ${aboard.map(({ id, person: p }) => `<button data-do="traveller:${id}" class="row person" aria-pressed="${this.selected.has(id)}">
          <span>${esc(personName(p.looks))}</span>${this.selected.has(id) ? icon('check') : ''}
          ${life?.berths ? quality(p.health, p.happiness, false) : ''}</button>`).join('')}
        ${this.protection(fare?.base)}
        <small>Payment depends on health, happiness and fares when each passenger steps off. Unpaid passengers return.</small>`,
      action: aboard.length && this.selected.size ? 'Deliver ' + this.selected.size : '',
    };
  }

  html(v: View, s: OwnShipView, busy: boolean) {
    const town = this.station === v.colony!.station;
    const menu = this.station === undefined || this.tab === 'colony' ? '' : tabs('manifest', peopleTabs, this.tab);
    const { body, action } = town && this.tab === 'colony' ? { body: settlement(v, true, this.openOffer(v, s, busy), s), action: '' } :
      this.tab === 'passengers' ? this.people(v, s, town) : this.goods(v, s, town);
    const progress = this.tab === 'goods' && !town && this.cargo.active(v, this.ship);
    return `<div class="transfer-floor">${this.journey(v, s, busy, progress ? progress.id : undefined)}
      <section class="manifest-pane">${menu}
        <div class="scroll stack" data-key="${this.tab}-${this.ship}-${this.station ?? 'ship'}">${body}</div>
        ${progress ? progress.html : action ? button('sendTransfer', this.near(s) ? action : 'Out of range', 'trade', 'go', busy || !this.command(v, s)) : ''}
      </section></div>`;
  }
}
