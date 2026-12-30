import {
  CREDIT, GOOD_INFO, exchanges, goodsIn, isShut, saleCash, saleLevels, saleUnits, sellBook, usedDepot,
  type Command, type Good, type OwnShipView, type View,
} from '../shared';
import { badge } from './atlas';
import { pendingSale, ready } from './controls';
import { button, esc, fmt, icon } from './icons';
import { stationName, stationNear } from './station';
import { stepper } from './widgets';

type Sale = Extract<Command, { type: 'sellHold' }>;
const money = (n: number) => fmt(n / CREDIT) + ' cr';
const active = (v: View, id: number) => Object.entries(v.me.transfers).filter(([, t]) => t.sale && t.from === id);
export function hasCargo(v: View, id: number) {
  const s = v.ships[id];
  return s?.own && !v.practice && !v.result && (goodsIn(v.mode).some(g => s.cargo.stock[g]) || !!active(v, id).length);
}

/** Keep is in addition to existing holds. Choices belong to this ship, never the company. */
export class ShipSale {
  private readonly excluded = new Set<Good>();
  private readonly kept = new Map<Good, number>();
  private displayed = '';
  private revision = 0;
  private receipt?: { id: number; tick: number };
  message = '';
  constructor(readonly ship: number) {}

  toggle(good: Good) {
    if (!this.excluded.delete(good)) this.excluded.add(good);
  }
  keep(good: Good, n: number) {
    if (Number.isSafeInteger(n) && n >= 0) this.kept.set(good, n);
  }
  accepted(id: number, tick: number) {
    this.receipt = { id, tick };
    this.message = '';
  }

  plan(v: View, s: OwnShipView) {
    const here = s.near.station;
    const near = here !== null && here < exchanges(v.map);
    const station = near ? here : stationNear(v, this.ship);
    const depot = v.me.depot.stations[station];
    const space = Math.max(0, v.me.depot.capacity - usedDepot(v.me.depot));
    const ack = this.receipt;
    const waiting = ack && v.tick <= ack.tick && !v.me.transfers[ack.id];
    const reason = v.result || v.practice ? 'Market closed' : waiting ? 'Waiting for host update' :
      !near ? 'Out of bot range' : isShut(s) ? 'Needs a working airlock' :
      !s.crew.bots ? 'No bots aboard' : !space ? 'Depot full' :
      v.me.liquidation?.orderLimit ? 'Order limit reached' : '';
    let room = space, qty = 0, cash = 0;
    const lines: Sale['lines'] = [];
    const rows = goodsIn(v.mode).filter(g => s.cargo.stock[g]).map(good => {
      const aboard = s.cargo.stock[good]!;
      const held = s.cargo.held[good] ?? 0;
      const free = Math.max(0, aboard - held);
      const keep = this.kept.get(good) ?? 0;
      const checked = !this.excluded.has(good);
      const wanted = Math.max(0, free - keep);
      const ahead = Object.values(v.me.transfers).reduce((sum, t) =>
        sum + (t.sale?.good === good && t.sale.bids ? t.sale.qty : 0), 0);
      const depth = sellBook(v, good).bids;
      const available = saleLevels(depth, wanted, ahead);
      const bids = checked && !reason ? saleLevels(available, room, 0) : [];
      const n = saleUnits(bids), value = saleCash(bids);
      const demand = saleUnits(available);
      const note = !checked ? 'Excluded' : !free ? 'Reserved' : !wanted ? 'Keep all' :
        !demand ? (v.me.liquidation?.bids[good]?.ownBid ? 'Own bid' : ahead ? 'Bids covered' : 'No bids') :
        reason ? 'Bid for ' + demand : n < demand ? 'Depot space' : n < wanted ? 'Partial depth' : '';
      if (n) {
        lines.push({ good, keep, bids });
        room -= n;
        qty += n;
        cash += value;
      }
      return { good, aboard, held, free, checked, keep, n, value, note, local: depot.stock[good] ?? 0 };
    });
    return { rows, lines, qty, cash, reason, near, station, space,
      key: JSON.stringify([this.ship, station, lines]) };
  }

  /** A tap must refer to the quantities, prices, ship and depot that were drawn. */
  command(v: View, which: string, revision?: string): Sale | undefined {
    const s = v.ships[this.ship];
    if (!s?.own) return;
    const p = this.plan(v, s);
    if (p.reason || revision !== this.ship + '-' + this.revision || p.key !== this.displayed) {
      this.message = p.reason || 'Quote changed. Check the updated amounts and tap again.';
      return;
    }
    const lines = which === 'all' ? p.lines : p.lines.filter(l => l.good === which);
    if (lines.length) return { type: 'sellHold', ship: this.ship, station: p.station, lines };
  }

  html(v: View, s: OwnShipView, busy: boolean) {
    const p = this.plan(v, s);
    if (p.key !== this.displayed) {
      this.revision++;
      this.displayed = p.key;
    }
    const at = stationName(v, p.station);
    const row = p.rows.map(({ good, aboard, held, free, checked, keep, n, value, local, note }) => {
      const name = GOOD_INFO[good].name;
      return `<div class="cargo-line" data-key="cargo-${this.ship}-${good}">
        <button type="button" role="checkbox" aria-checked="${checked}" aria-label="Include ${name}" data-do="includeCargo:${good}">${checked ? icon('check') : ''}</button>
        <div><b class="line">${badge(good)}${name}</b><small>${aboard} aboard${held ? ' · ' + held + ' reserved' : ''} · ${local} at depot</small></div>
        ${stepper('keep-' + this.ship + '-' + good, 'Keep ' + name + ' aboard', keep, 0, Math.max(free, keep))}
        <div class="cargo-value"><b>${n ? n + ' · ' + money(value) : '—'}</b>${note ? '<small>' + note + '</small>' : ''}</div>
        ${button('sellHold:' + good + ':' + this.ship + '-' + this.revision, 'Sell', undefined, '', busy || !n)}
      </div>`;
    }).join('');
    const recent = Object.entries(v.me.orders).reverse().filter(([, o]) => o.soldFrom === this.ship).map(([id, o]) =>
      `<div class="rule" data-key="sold-${id}"><b>${GOOD_INFO[o.good].name} · Sold ${o.filled}/${o.qty} · ${money(o.cash)}</b>
      ${o.filled < o.qty ? '<small>Bids changed. ' + (o.qty - o.filled) + ' left at ' + stationName(v, o.station) + '.</small>' : ''}</div>`).join('');
    const live = active(v, this.ship);
    const progress = live.map(([id, t]) => pendingSale(v, id, t)).join('');
    const action = p.near ? button('sellHold:all:' + this.ship + '-' + this.revision, 'Sell all', 'trade', 'go', busy || !p.qty) :
      button('cargoDepot:' + p.station, 'Fly to ' + at, 'move', 'go', busy || !ready(s));
    return `<section class="ship-sale" data-key="cargo-${this.ship}" aria-label="Ship cargo">
      <div class="row"><div><h3 class="cut">${esc(s.name)} · Cargo</h3><small>${at} · ${p.space} spaces free${live.length ? ' · ' + live.length + ' pending' : ''}</small></div>
        <div class="line">${button('allGoods', 'Market list')}${button('market:orders', 'My orders')}</div></div>
      <div class="scroll"><div class="cargo-line cargo-columns"><span>Resource</span><span>Keep aboard</span><span>Units · Est. credits</span></div>
      ${row || '<p>No goods aboard.</p>'}
      ${progress}${recent ? '<h3>Recent sales</h3>' + recent : ''}</div>
      <div class="row cargo-total"><div aria-live="polite">
      <b>${p.reason || (p.qty + ' units · Est. ' + money(p.cash))}</b>
      <small>${esc(this.message) || (p.near ? 'Bots deliver first. Unsold goods stay at the depot if bids fall.' : 'Fly into range, then sell. No sale queued.')}</small></div>${action}</div>
    </section>`;
  }
}
