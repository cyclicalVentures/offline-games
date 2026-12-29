import { GOOD_INFO, type Command, type Good, type OwnModuleView, type View } from '../shared';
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
  const label = freightArrival(v, id);
  const options = owned(v).map(({ id, s }) => ({ value: String(id), label: s.name,
    note: `<small>${spaceFor(s, p.good)} fit · ${s.near.station === p.station ? 'In range' : 'Out of range'}</small>` }));
  const change = !busy && options.some((o) => o.value !== String(p.ship)) ?
    pick('routePurchase-' + id, 'Change pickup ship', options, String(p.ship)) : '';
  const active = p.status !== 'Complete' && p.status !== 'Released';
  const actions = active ? flightButton(flight, busy) + change + (ship ? button('stopPickup:' + id, 'Stop pickup', undefined, '', busy) : '') : '';
  if (!p.paid) return actions ? `<details data-key="load-${id}"><summary>Pickup after fill · ${target}</summary>
    <div class="actions">${actions}</div><small>Changing pickup keeps the bid open.</small></details>` : '';
  return `<div class="paid-load" data-key="load-${id}">
    <div class="row"><b class="${p.status.startsWith('Waiting') || p.lost ? 'gold' : 'mint'}">${p.status}</b><span>${target}</span></div>
    <small>${[purchaseLocation(v, id), label].filter(Boolean).join(' · ')}</small>
    ${flight?.note ? '<small class="gold">' + esc(flight.note) + '</small>' : ''}
    ${actions ? `<div class="actions">${actions}</div><small>Carried loads finish.${v.me.orders[id]?.state === 'open' ? ' The bid stays open.' : ''}</small>` : ''}
  </div>`;
}

const choices = (v: View) => Object.entries(v.me.purchases ?? {}).flatMap(([order, p]) =>
  p.available.map((lot) => ({ ...lot, order: +order, key: lot.fill + '-' + lot.trip, good: p.good, station: p.station })));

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
export class PickupDraft {
  private selected = new Map<string, number>();
  private ship?: number;
  private current?: number;
  forShip(id: number) {
    if (this.current !== id) {
      this.current = id;
      this.choose(id);
    }
    return this;
  }
  choose(id: number) { this.ship = id; this.clear(); }
  clear() { this.selected.clear(); }
  amount(key: string, n: number) {
    if (this.selected.has(key)) this.selected.set(key, n);
  }
  private plan(v: View) {
    const ship = this.ship === undefined ? undefined : v.ships[this.ship];
    const target = ship?.own ? ship : undefined;
    const station = target?.near.station;
    const rows = choices(v);
    const rooms = Object.values(target?.modules ?? {}).flatMap((m) => m.storage ?
      [{ ...m, storage: { ...m.storage, incoming: { ...m.storage.incoming } } }] : []);
    const lines: Collect['lines'] = [];
    let problem = !target || station == null ? 'Waiting for range' : !target.crew.bots ? 'Waiting for bots' : '';
    for (const [key, qty] of this.selected) {
      const row = rows.find((r) => r.key === key);
      if (!row || row.station !== station || qty > row.qty || !Number.isInteger(qty) || qty < 1) {
        problem = 'Goods changed. Clear and check again.';
        break;
      }
      if (!allocate(rooms, row.good, qty)) problem = 'Not enough space';
      lines.push({ order: row.order, fill: row.fill, trip: row.trip, qty });
    }
    if (lines.length + Object.keys(v.me.transfers).length > 8) problem = 'Wait for a transfer to finish.';
    const room = (good: Good) => spaceFor({ modules: rooms }, good);
    return { station, rows, room, lines, problem };
  }
  toggle(v: View, key: string) {
    if (this.selected.delete(key)) return;
    const { station, rows, room } = this.plan(v);
    const row = rows.find((r) => r.key === key && r.station === station);
    if (row && room(row.good)) this.selected.set(key, Math.min(row.qty, room(row.good)));
  }
  command(v: View): Collect | undefined {
    const { station, lines, problem } = this.plan(v);
    if (!problem && lines.length && this.ship !== undefined && station != null)
      return { type: 'collectPurchases', ship: this.ship, station, lines };
  }
  html(v: View, busy: boolean) {
    const { station, rows, lines, problem, room } = this.plan(v);
    if (!rows.length && !this.selected.size) return '';
    const ships = owned(v).map(({ s, id }) => ({ value: String(id), label: s.name }));
    const count = lines.reduce((n, l) => n + l.qty, 0);
    return `<details class="collect-paid" data-key="collect-paid"><summary>Collect purchases · ${rows.reduce((sum, r) => sum + r.qty, 0)} landed</summary>
      ${pick('collectTo', 'Load onto', ships, String(this.ship))}
      <small>Check landed goods in priority order. Each selection uses the remaining room aboard.</small>
      ${rows.map((r) => {
        const checked = this.selected.has(r.key);
        const n = this.selected.get(r.key) ?? 0;
        const max = r.station === station ? Math.min(r.qty, room(r.good) + n) : 0;
        const title = GOOD_INFO[r.good].name;
        return `<div class="unload-row" data-key="parcel-${r.key}">
          <button data-do="pickLot:${r.key}" aria-pressed="${checked}" ${!checked && !max ? 'disabled' : ''}>
            <i>${checked ? icon('check') : ''}</i><span>#${r.order} · ${title}<small>${stationName(v, r.station)} · ${r.qty} ready</small></span>
          </button>${checked ? stepper('parcel-' + r.key, title, n, 1, Math.max(1, max)) :
            '<span>' + (r.station === station ? max + ' fit' : 'Out of range') + '</span>'}
          </div>`;
      }).join('')}
      <small>${problem || [...new Set(rows.map((r) => r.good))].map((g) => room(g) + ' more ' + GOOD_INFO[g].name + ' fit').join(' · ')}</small>
      <div class="actions">${button('clearPaid', 'Clear')}${button('collectPaid', 'Collect ' + count, 'trade', 'go', busy || !!problem || !count)}</div>
    </details>`;
  }
}
