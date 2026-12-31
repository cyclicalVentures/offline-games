import { GOOD_INFO, goodsIn, units, usedDepot, type Command, type Good, type OwnShipView, type Stock, type View } from '../shared';
import { badge } from './atlas';
import { owned, transfers } from './controls';
import { button, esc, fmt, icon } from './icons';
import { exchangesOf, stationName } from './station';
import { stepper, tabs } from './widgets';

const free = ({ cargo }: OwnShipView, g: Good) => Math.max(0, (cargo.stock[g] ?? 0) - (cargo.held[g] ?? 0));
const space = (v: View) => v.me.depot.capacity - usedDepot(v.me.depot);
const lifeSupport = (v: View, g: Good) => v.colony && (g === 'food' || g === 'water');

// Only offer a shortcut when the player doesn't need to choose which goods get the remaining space.
function cargoGroup(v: View, s: OwnShipView, selected: Stock | undefined, left: number) {
  const cargo = goodsIn(v.mode).filter(g => !lifeSupport(v, g) && free(s, g));
  if (cargo.length < 2) return;
  const missing = cargo.filter(g => selected?.[g] === undefined);
  const adding = missing.reduce((sum, g) => sum + free(s, g), 0);
  if (adding > left) return;
  if (!missing.length) return { goods: cargo, pressed: 'true', label: 'Deselect cargo' };
  const partial = missing.length < cargo.length;
  return {
    goods: missing,
    pressed: partial ? 'mixed' : 'false',
    label: (partial ? 'Add remaining' : 'Select all') + ' · ' + fmt(adding),
  };
}

/** A local draft only. Checked amounts stay fixed when stock changes. A different destination gets a blank draft. */
export class Unload {
  private checked = new Map<number, Stock>();
  sent = false;
  constructor(readonly station: number) {}

  toggle(v: View, id: number, g: Good) {
    const ship = v.ships[id];
    const row = this.checked.get(id) ?? {};
    if (row[g] !== undefined) delete row[g];
    else if (ship?.own && ship.near.station === this.station) {
      const n = Math.min(free(ship, g), space(v) - this.plan(v).count);
      if (n > 0) row[g] = n;
    }
    if (Object.keys(row).length) this.checked.set(id, row);
    else this.checked.delete(id);
  }
  toggleShip(v: View, id: number) {
    const s = v.ships[id];
    if (!s?.own || s.near.station !== this.station || this.sent || v.result) return;
    const { count, problem } = this.plan(v);
    if (problem) return;
    const group = cargoGroup(v, s, this.checked.get(id), space(v) - count);
    if (!group) return;
    for (const g of group.goods) this.toggle(v, id, g);
  }
  amount(v: View, name: string, n: number) {
    const [, ship, g] = name.split('-');
    const row = this.checked.get(+ship);
    const s = v.ships[+ship];
    const before = row?.[g as Good];
    if (row && before !== undefined && s?.own) {
      const max = Math.min(free(s, g as Good), space(v) - this.plan(v).count + before);
      row[g as Good] = Math.max(0, Math.min(max, n));
    }
  }
  private plan(v: View) {
    const loads = [...this.checked].map(([ship, goods]) => ({ ship, goods: { ...goods } }));
    const count = loads.reduce((n, l) => n + units(l.goods), 0);
    let problem = '';
    for (const { ship, goods } of loads) {
      const s = v.ships[ship];
      if (!s?.own || s.near.station !== this.station) problem = 'Ship unavailable. Clear its selection.';
      else if (Object.entries(goods).some(([g, n]) => !Number.isInteger(n) || n < 1 || n > free(s, g as Good)))
        problem = 'Check quantities against free cargo.';
    }
    if (count > space(v)) problem = 'Not enough depot space.';
    return { loads, count, problem };
  }
  command(v: View): Command | undefined {
    const { loads, count, problem } = this.plan(v);
    if (count && !problem && !v.result && !this.sent) return { type: 'unload', station: this.station, loads };
  }
  html(v: View, busy: boolean) {
    const { count, problem } = this.plan(v);
    const name = stationName(v, this.station);
    const destinations = Object.fromEntries(exchangesOf(v).map((_, i) => [i, stationName(v, i)]));
    const header = `<header>${button('leaveMarket', 'Transfer', 'back')}<h2>Bulk transfer</h2><span class="grow"></span>
      ${this.sent ? '' : tabs('destination', destinations, String(this.station))}</header>`;
    if (this.sent) return header + `<section class="unload"><div class="scroll stack" data-key="progress">
      ${transfers(v) || '<p>Nothing left to transfer.</p>'}</div>${button('destination:' + this.station, 'Choose more cargo')}</section>`;
    const left = Math.max(0, space(v) - count);
    const rows = owned(v).sort((a, b) => Number(b.s.near.station === this.station) - Number(a.s.near.station === this.station)).map(({ s, id }) => {
      const selected = this.checked.get(id);
      const near = s.near.station === this.station;
      const goods = goodsIn(v.mode).filter((g) => selected?.[g] !== undefined || (near && left && free(s, g)))
        .sort((a, b) => free(s, b) - free(s, a));
      const group = near && !problem && !v.result && cargoGroup(v, s, selected, left);
      const reason = !near ? 'Out of range' : !left ? 'No space left' : !goods.length ? 'No cargo' : 'In range';
      const heading = group ? `<button class="unload-ship" data-do="loadShip:${id}" aria-pressed="${group.pressed}" ${busy ? 'disabled' : ''}>
        <b class="cut">${esc(s.name)}</b>
        ${v.colony && (free(s, 'food') || free(s, 'water')) ? '<small class="gold">Food &amp; water separate</small>' : ''}
        <span>${group.label}</span><i>${group.pressed === 'true' ? icon('check') : group.pressed === 'mixed' ? icon('minus') : ''}</i></button>`
        : `<div class="row"><b class="cut">${esc(s.name)}</b><small class="${near ? 'mint' : 'coral'}">${reason}</small></div>`;
      return `<div data-key="ship-${id}">${heading}
        ${goods.map((g) => {
          const active = selected?.[g] !== undefined;
          const max = Math.min(free(s, g), left + (selected?.[g] ?? 0));
          const supply = lifeSupport(v, g);
          const title = GOOD_INFO[g].name;
          const n = selected?.[g] ?? max;
          const held = s.cargo.held[g] ?? 0;
          return `<div class="unload-row" data-key="${g}">
            <button data-do="load:${id}:${g}" aria-pressed="${active}" ${!active && !max ? 'disabled' : ''}>
              <i>${active ? icon('check') : ''}</i>${badge(g)}<span>${esc(title)}${supply ? '<small class="gold">Life support</small>' : ''}</span>
              <small>${free(s, g)} free${held ? ' · ' + held + ' reserved' : ''}</small>
            </button>${active ? stepper('load-' + id + '-' + g, title, n, 1, Math.max(1, max)) : '<span>' + max + ' fit</span>'}
          </div>`;
        }).join('')}</div>`;
    }).join('');
    const lost = [...this.checked.keys()].some((id) => !v.ships[id]?.own);
    return header + `<section class="unload">
      <div class="scroll stack" data-key="unload-${this.station}">${rows}</div>
      <div class="row unload-action"><div><b>${problem ? '<span role="alert">' + problem + '</span>' : count ? count + ' selected' : 'Check cargo to send'}</b>
        <small>${fmt(left)} spaces left of ${fmt(v.me.depot.capacity)} · ${name}</small></div>
        ${lost ? button('clearLoads', 'Clear') : ''}
        ${button('sendLoads', 'Transfer' + (count ? ' ' + count : '') + ' to ' + name, 'trade', 'go', !!problem || !count || busy)}</div>
    </section>`;
  }
}
