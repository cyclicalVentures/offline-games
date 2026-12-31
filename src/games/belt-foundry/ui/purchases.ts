import { GOOD_INFO, type Command, type Good, type OwnModuleView, type View } from '../shared';
import { splitAction } from './action-group';
import { button, esc, icon } from './icons';
import { owned, spaceFor } from './controls';
import { flightButton, freightArrival, pickupFlight } from './pickup-flight';
import { pick } from './picker';
import { stationName } from './station';
import { stepper } from './widgets';

/** Labels follow a paid lot only while attributable. A load is historical
 * once delivered. It may already have been consumed or moved elsewhere. */
export function purchaseLocation(v: View, id: number) {
  const p = v.me.purchases?.[id];
  if (!p?.paid) return '';
  const ready = p.available.reduce((n, lot) => n + lot.qty, 0);
  const other = p.paid - ready - p.transit - p.loading - p.delivered;
  return [
    ready && ready + ' at ' + stationName(v, p.station),
    p.transit && p.transit + ' in transit',
    p.loading && p.loading + ' loading',
    p.delivered + ' loaded',
    other > 0 && other + ' released or reserved',
  ].filter(Boolean).join(' · ');
}

export function purchaseProgress(v: View, id: number, busy: boolean, allowFlight = true) {
  const p = v.me.purchases?.[id];
  if (!p || (!p.paid && p.status === 'Released')) return '';
  const ship = p.ship === null ? null : v.ships[p.ship];
  const target = ship?.own ? esc(ship.name) : stationName(v, p.station);
  const flight = allowFlight && p.paid ? pickupFlight(v, id) : undefined;
  const options = owned(v).map(({ id, s }) => ({ value: String(id), label: s.name,
    note: `<small>${spaceFor(s, p.good)} fit · ${s.near.station === p.station ? 'In range' : 'Out of range'}</small>` }));
  const change = !busy && options.some((o) => o.value !== String(p.ship)) ?
    pick('routePurchase-' + id, 'Change pickup ship', options, String(p.ship)) : '';
  const active = p.status !== 'Complete' && p.status !== 'Released';
  const actions = active ? flightButton(flight, busy) + change + (ship ? button('stopPickup:' + id, 'Stop pickup', undefined, '', busy) : '') : '';
  if (!p.paid) return actions ? `<details data-key="load-${id}"><summary>Pickup after fill · ${target}</summary>
    <div class="actions">${actions}</div><small>Changing pickup keeps the bid open.</small></details>` : '';
  const landed = p.ship === null && p.available.reduce((n, lot) => n + lot.qty, 0) === p.paid;
  const detail = landed ? '' : [purchaseLocation(v, id), freightArrival(v, id)].filter(Boolean).join(' · ');
  const note = [p.loading && 'Carried loads finish.', v.me.orders[id]?.state === 'open' && 'The bid stays open.'].filter(Boolean).join(' ');
  return `<div class="paid-load" data-key="load-${id}">
    <div class="row"><b class="${p.status.startsWith('Waiting') || p.lost ? 'gold' : 'mint'}">${p.status}</b><span>${landed ? p.paid + ' at ' : ''}${target}</span></div>
    ${detail ? '<small>' + detail + '</small>' : ''}
    ${ship && flight?.note ? '<small class="gold">' + esc(flight.note) + '</small>' : ''}
    ${actions ? `<div class="actions">${actions}</div>${note ? '<small>' + note + '</small>' : ''}` : ''}
  </div>`;
}

const choices = (v: View) => Object.entries(v.me.purchases ?? {}).flatMap(([order, p]) =>
  p.available.map((lot) => ({ ...lot, order: +order, key: lot.fill + '-' + lot.trip, good: p.good, station: p.station, ship: p.ship })));

/** Simulate only incoming stacks in the local draft. The host checks the
 * same selections together against live stock, access and storage. */
function allocate(rooms: OwnModuleView[], good: Good, qty: number) {
  const score = ({ storage: bins, priority }: OwnModuleView) => (bins!.first ? 8 : 0) + (bins!.allow ? 4 : 0)
    + (bins!.stacks.some((s) => s?.[0] === good) ? 2 : 0) + (priority === 'high' ? 1 : 0);
  for (const m of [...rooms].sort((a, b) => score(b) - score(a))) {
    const n = Math.min(qty, spaceFor({ modules: { 0: m } }, good));
    if (!n) continue;
    const incoming = m.storage!.incoming;
    incoming[good] = (incoming[good] ?? 0) + n;
    qty -= n;
    if (!qty) break;
  }
  return !qty;
}

type Collect = Extract<Command, { type: 'collectPurchases' }>;
const maxReceipts = 8;
export class PickupDraft {
  private selected = new Map<string, { qty: number; ship: number | null }>();
  private ship?: number;
  private current?: number;
  expanded = false;
  forShip(id: number) {
    if (this.current !== id) {
      this.current = id;
      this.expanded = false;
      this.choose(id);
    }
    return this;
  }
  choose(id: number) { this.ship = id; this.clear(); }
  clear() { this.selected.clear(); }
  amount(key: string, n: number) {
    const lot = this.selected.get(key);
    if (lot) lot.qty = n;
  }
  private plan(v: View, selected = this.selected, rows = choices(v)) {
    const ship = this.ship === undefined ? undefined : v.ships[this.ship];
    const target = ship?.own ? ship : undefined;
    const station = target?.near.station;
    const rooms = Object.values(target?.modules ?? {}).flatMap((m) => m.storage ?
      [{ ...m, storage: { ...m.storage, incoming: { ...m.storage.incoming } } }] : []);
    const lines: Collect['lines'] = [];
    let problem = !target || station == null ? 'Waiting for range' : '';
    for (const [key, { qty, ship: assigned }] of selected) {
      const row = rows.find((r) => r.key === key);
      if (!row || row.ship !== assigned || row.station !== station || qty > row.qty || !Number.isInteger(qty) || qty < 1) {
        problem = 'Pickup changed. Clear and review.';
        break;
      }
      if (!allocate(rooms, row.good, qty)) problem = 'Not enough space';
      lines.push({ order: row.order, fill: row.fill, trip: row.trip, qty });
    }
    if (lines.length > maxReceipts) problem = 'Choose up to ' + maxReceipts + ' receipts.';
    const room = (good: Good) => spaceFor({ modules: rooms }, good);
    return { station, rows, room, lines, problem };
  }
  // Use the same stack allocation as manual selection. Never pick a subset for
  // the player, take over an assigned pickup or replace an edited amount.
  private batch(v: View, station: number | null | undefined, rows: ReturnType<typeof choices>) {
    if (this.selected.size || station == null || v.result) return;
    const here = rows.filter(r => r.station === station && r.ship === null);
    if (here.length < 2 || here.length > maxReceipts) return;
    const selected = new Map(here.map(r => [r.key, { qty: r.qty, ship: r.ship }]));
    if (!this.plan(v, selected, rows).problem) return selected;
  }
  selectPaid(v: View) {
    const { station, rows } = this.plan(v);
    const batch = this.batch(v, station, rows);
    if (!batch) return;
    this.selected = batch;
    this.expanded = true;
  }
  toggle(v: View, key: string) {
    if (this.selected.delete(key)) return;
    const { station, rows, room } = this.plan(v);
    const row = rows.find((r) => r.key === key && r.station === station);
    if (row && room(row.good)) this.selected.set(key, { qty: Math.min(row.qty, room(row.good)), ship: row.ship });
  }
  command(v: View): Collect | undefined {
    const { station, lines, problem } = this.plan(v);
    if (!problem && lines.length && this.ship !== undefined && station != null)
      return { type: 'collectPurchases', ship: this.ship, station, lines };
  }
  html(v: View, busy: boolean) {
    const { station, rows, lines, problem, room } = this.plan(v);
    if (!rows.length && !this.selected.size) return '';
    const batch = this.batch(v, station, rows);
    const ready = rows.reduce((n, r) => n + r.qty, 0);
    const count = lines.reduce((n, l) => n + l.qty, 0);
    const summary = this.expanded && station != null ? stationName(v, station) : count ? count + ' selected' : ready + ' ready';
    const review = `<button type="button" data-do="reviewPaid" aria-expanded="${this.expanded}">${icon('next')}
      Purchases · ${summary}</button>`;
    const select = batch && button('selectPaid', batch.size === rows.length ? 'Select all' :
      'Select ' + [...batch.values()].reduce((n, lot) => n + lot.qty, 0) + ' here', 'check', '', busy);
    const clear = this.selected.size ? button('clearPaid', 'Clear', 'close', '', busy) : '';
    const header = `<section class="collect-paid" data-key="collect-paid" aria-label="Collect purchases">
      ${splitAction('Purchases', review, select || clear)}`;
    if (!this.expanded) return header + '</section>';
    const ships = owned(v).map(({ s, id }) => ({ value: String(id), label: s.name }));
    return header + `<div class="collect-to">
        ${button('collectPaid', 'Collect' + (count ? ' ' + count : ''), 'trade', 'go', busy || !!problem || !count)}
        ${pick('collectTo', 'Load onto', ships, String(this.ship))}
      </div>
      ${problem ? '<small class="coral" role="alert">' + problem + '</small>' : ''}
      ${rows.map((r) => {
        const checked = this.selected.has(r.key);
        const n = this.selected.get(r.key)?.qty ?? 0;
        const max = r.station === station ? Math.min(r.qty, room(r.good) + n) : 0;
        const title = GOOD_INFO[r.good].name;
        const assigned = r.ship === null ? undefined : v.ships[r.ship];
        return `<div class="unload-row" data-key="parcel-${r.key}">
          <button data-do="pickLot:${r.key}" aria-pressed="${checked}" ${!checked && !max ? 'disabled' : ''}>
            <i>${checked ? icon('check') : ''}</i><span>#${r.order} · ${title}<small>${stationName(v, r.station)} · ${r.qty} ready${assigned?.own ? ' for ' + esc(assigned.name) : ''}</small></span>
          </button>${checked ? stepper('parcel-' + r.key, title, n, 1, Math.max(1, max)) :
            '<span>' + (r.station === station ? max + ' fit' : 'Out of range') + '</span>'}
          </div>`;
      }).join('')}
    </section>`;
  }
}
