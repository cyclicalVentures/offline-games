import {
  GOOD_INFO, MODULES, RATE_TICKS, RECIPES, TICK_RATE, batchSeconds, explain, goodsIn, reasonsOf,
  type FabGood, type Good, type MaterialFlow, type OwnModuleView, type OwnShipView, type Stock, type View,
} from '../shared';
import { badge, stockKinds } from './atlas';
import { esc, fmt, icon } from './icons';
import { pick } from './picker';
import { brief } from './stores';
import { meter } from './widgets';

const windowLabel = (ticks: number) => ticks < RATE_TICKS
  ? `Warm-up · ${fmt(ticks / TICK_RATE)} of 60 s` : 'Last 60 s';
const perMinute = (units: number, ticks: number) => ticks ? units * RATE_TICKS / ticks : 0;
const signed = (n: number) => (n < 0 ? '−' : n > 0 ? '+' : '') + fmt(Math.abs(n));
const tone = (n: number) => n < 0 ? 'coral' : n > 0 ? 'mint' : 'sub';

function goods(stock: Stock, scale: number) {
  return stockKinds(stock).map((g) => fmt(stock[g]! * scale) + ' ' + GOOD_INFO[g].name.toLowerCase()).join(', ');
}

/** Same nominal recipe in the picker and in the selected machine. */
export function nominal(g: FabGood, tier = RECIPES[g].tier) {
  const r = RECIPES[g], per = 60 / batchSeconds(r, tier);
  return `Max per min · ${fmt(r.output * per)} ${GOOD_INFO[g].name.toLowerCase()} from ${goods(r.inputs, per)}`;
}

/** Completed work stays paired with the product it made after a changeover. */
export function actual(flow: MaterialFlow | undefined) {
  if (!flow) return '';
  const scale = flow.ticks ? RATE_TICKS / flow.ticks : 0;
  const made = goods(flow.made, scale);
  return `<div class="fab-actual"><b>Actual per min</b> · ${windowLabel(flow.ticks)}
    <div>${made ? esc(made + ' from ' + goods(flow.used, scale)) : flow.ticks ? '0 · No batches finished' : 'Measuring…'}</div></div>`;
}

function power(s: OwnShipView) {
  const { output, used, rated, buffer, delivery } = s.energy;
  if (!buffer || !delivery || rated === undefined) return '';
  const net = output - used;
  const short = delivery.needed - delivery.assigned;
  const rooms = delivery.rooms + (delivery.rooms === 1 ? ' room' : ' rooms');
  const waiting = [
    short ? fmt(short) + ' energy unassigned' : '',
    delivery.assigned ? fmt(delivery.assigned) + ' assigned' : '',
  ].filter(Boolean).join(' · ');
  const reading = (label: string, n: number, balance = false) =>
    `<div><small>${label}</small><b class="${balance ? tone(n) : ''}">${s.flow?.ticks ? balance ? signed(n) : fmt(n) : '—'}</b></div>`;
  return `<div class="power-title"><h3>${icon('power')}Energy / sec</h3><span>Rated ${fmt(rated)}/s</span></div>
    <div class="power-readings">${reading('Generated', output)}${reading('Used', used)}${reading(net < 0 ? 'Deficit' : 'Surplus', net, true)}</div>
    <div class="power-store"><b>Buffer</b><span>${fmt(buffer.stored)} / ${fmt(buffer.capacity)}</span></div>
    ${buffer.capacity ? meter(buffer.stored, buffer.capacity, 'Charge in all rooms') : ''}
    ${buffer.carried ? `<small>${fmt(buffer.carried)} energy carried by bots</small>` : ''}
    <small class="${short ? 'gold' : delivery.rooms ? 'sky' : 'sub'}">${delivery.rooms ? rooms + ' short · ' + waiting : 'No rooms short of energy'}</small>`;
}

function machine(id: string, m: OwnModuleView, index: number) {
  const f = m.fab!;
  const [why] = reasonsOf(m);
  const reason = why ? explain(why, why.code === 'noMaterial' ? m.input?.incoming[why.good] : undefined).label
    : f.queue?.paused ? 'Queue paused' : f.changing ? 'Changing recipe' : m.status.state === 'running' ? 'Running' : 'Ready';
  const product = f.good ? GOOD_INFO[f.good].name : MODULES[m.type].name;
  const pace = f.good && f.flow?.ticks ? fmt(f.rate) + '/min' : '—';
  return `<button class="rate-room" data-do="rateRoom:${id}" data-key="rate-room-${id}">
    ${f.good ? badge(f.good) : icon('build')}
    <span><b>${index + 1} · ${esc(product)}</b><small class="${why ? 'gold' : 'sub'}">${esc(reason)}</small></span>
    <b>${pace}</b>${icon('next')}</button>`;
}

function row(s: OwnShipView, g: Good) {
  const { ticks, made, used, mined } = s.flow!;
  const a = made[g] ?? 0, b = used[g] ?? 0, c = mined[g] ?? 0;
  const value = (n: number) => ticks ? fmt(perMinute(n, ticks)) : '—';
  return `<tr data-key="rate-${g}" class="${a || b || c ? '' : 'rate-idle'}">
    <th scope="row">${badge(g)}<span>${esc(GOOD_INFO[g].name)}</span><span class="rate-brief">${esc(brief(g))}</span></th>
    <td>${value(a)}</td><td>${value(b)}</td><td class="${tone(a - b)}">${ticks ? signed(perMinute(a - b, ticks)) : '—'}</td>
    <td class="${c ? 'sky' : ''}">${value(c)}</td></tr>`;
}

export function shipRates(v: View, s: OwnShipView, id: number, ships: { id: number; s: OwnShipView }[]) {
  const f = s.flow;
  if (!f) return '<p class="pad">Rates are unavailable for this ship.</p>';
  const selector = ships.length > 1 ? pick('rateShip', 'Ship', ships.map(({ id, s }) =>
    ({ value: String(id), label: s.name })), String(id)) : `<h3 class="cut">${esc(s.name)}</h3>`;
  const fabs = Object.entries(s.modules).filter(([, m]) => m.fab);
  const live = (g: Good) => !!(f.made[g] || f.used[g] || f.mined[g]);
  const list = [...goodsIn(v.mode)].sort((a, b) => Number(live(b)) - Number(live(a)));
  return `<section class="ship-rates" data-key="rates-${id}">
    <div class="rate-scope">${selector}<span>${windowLabel(f.ticks)}</span></div>
    <div class="rate-table scroll" tabindex="0" aria-label="Resource rates">
      <table aria-label="Ship resources per minute">
        <thead><tr><th scope="col">Units/min</th><th scope="col">Made</th><th scope="col">Used</th><th scope="col">Net</th><th scope="col">Mined</th></tr></thead>
        <tbody>${list.map((g) => row(s, g)).join('')}</tbody>
      </table>
    </div>
    <small class="rate-key">Net = made − used. Mined counts ore cut loose.</small>
    <div class="rate-machines scroll" tabindex="0" aria-label="Power and fabricators">
      ${power(s)}
      <h3>Fabricators</h3>
      ${fabs.length ? fabs.map(([id, m], i) => machine(id, m, i)).join('') : '<small>No fabricators installed.</small>'}
    </div></section>`;
}
