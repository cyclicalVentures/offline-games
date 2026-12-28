import {
  CREDIT, GOOD_INFO, POINT, SETTLER, TICK_RATE, distance, fareOf, flightTime, goodsIn,
  type Good, type OwnShipView, type PersonView, type PriceTier, type TownView, type View,
} from '../../shared';
import { badge } from '../atlas';
import { clock, esc, fmt } from '../icons';
import { contents, volumeText } from '../presentation';
import { exchangesOf, stationName } from '../station';

export const credits = (cents: number) => fmt(cents / CREDIT) + ' cr';

/** Read the published ladder, without extrapolating beyond the last offer. */
export function estimate(tiers: readonly PriceTier[], wanted: number, budget = Infinity) {
  let units = 0, cash = 0, last = 0;
  for (const [price, available] of tiers) {
    if (units >= wanted) break;
    const n = Math.min(available, wanted - units, price ? Math.floor((budget - cash) / price) : Infinity);
    if (n <= 0) break;
    cash += price * n;
    units += n;
    last = price;
    if (n < available) break;
  }
  return { units, cash, last };
}

/** What the selected people could earn if they arrived together now. Actual arrival batches belong to the host. */
export function passengerEstimate(tiers: PriceTier[], people: PersonView[]) {
  const { units, cash } = estimate(tiers, people.length);
  if (!units || units < people.length) return;
  const base = Math.floor(cash / units);
  return {
    base,
    total: people.reduce((n, p) => n + fareOf(base, p.health * POINT, p.happiness * POINT), 0),
  };
}

export const levels = (tiers: PriceTier[]) => tiers.map(([p, n]) => fmt(n) + ' × ' + credits(p)).join(' · ');
export function fares(tiers: PriceTier[]) {
  if (!tiers.length) return '<small>No fares offered right now.</small>';
  if (tiers.length <= 2) return '<small>Base fares · ' + levels(tiers) + '</small>';
  const [first, count] = tiers[0];
  return `<details><summary>Base fares · Next ${count} × ${credits(first)}</summary><small>${levels(tiers)}</small></details>`;
}

/** Same from-rest estimate and rounding as the route list. Handling includes cargo and running nozzles. */
export function directTrip(v: View, s: OwnShipView, station: number) {
  if (!v.colony || v.practice || s.near.station === station) return '';
  const at = v.map.stations[station];
  const gap = distance(s.x, s.y, at.x, at.y) - s.radius - at.radius;
  if (gap <= 0) return '<small>Check airlock range.</small>';
  const time = flightTime(s.handling, gap);
  if (time === null) return '<small>ETA unavailable · Check thrust and power.</small>';
  return `<small class="direct-trip"><b>Direct flight ≈ ${clock(Math.ceil(time / 5) * 5)}</b> · Current load, from rest. Detours or low power can add time.</small>`;
}

export function quoteTime(v: View) {
  const q = v.colony!.town.quotes;
  return q.next > v.tick ? 'Next quote in ' + Math.ceil((q.next - v.tick) / TICK_RATE) + 's' : 'Awaiting quotes';
}

export function colonyVolume(v: View, buys: boolean, good: Good) {
  const stock = buys ? v.volumes?.colonyBuys : v.volumes?.colonySells;
  return volumeText(stock ? stock[good] ?? 0 : undefined, v.tick);
}

function offers(v: View, side: 'bids' | 'asks', interactive: boolean) {
  const rows = v.colony!.town.quotes[side];
  const buys = side === 'bids';
  const settled = buys ? v.volumes?.colonyBuys : v.volumes?.colonySells;
  return goodsIn('colony').map((good: Good) => {
    const tiers = rows[good];
    // The last purchase can exhaust a quote. Keep its history visible
    // without suggesting there is still something available to trade.
    if (!tiers?.length && !settled?.[good]) return '';
    const content = `<span>${badge(good)}${esc(GOOD_INFO[good].name)}<small>${colonyVolume(v, buys, good)}</small></span>
      <b>${tiers?.length ? levels(tiers) : 'No current offer'}</b>`;
    return interactive && tiers?.length ? `<button data-do="offer:${good}:${side}" class="row town-offer">${content}</button>` : `<div class="row town-offer">${content}</div>`;
  }).join('') || '<small>No offers right now.</small>';
}

function provision(town: TownView, good: keyof typeof SETTLER) {
  const stock = town.stock[good] ?? 0;
  const rate = town.population * SETTLER[good];
  const coverage = !rate ? '' : stock > 0 && stock < rate ? ' · &lt;1 min' : ' · ≈ ' + fmt(Math.floor(stock / rate)) + ' min';
  return `<div><b>${badge(good)}${fmt(stock)} ${good}</b><small>${fmt(rate)}/min${coverage}</small></div>`;
}

function deliveries(v: View) {
  const rows = Object.entries(v.colony!.town.brought);
  const total = rows.reduce((n, [, count]) => n + count, 0);
  return `<details class="deliveries"><summary>Delivered by company · ${fmt(total)} total</summary>
    ${rows.map(([seat, count]) => `<div class="row"><span>${esc(v.corps[+seat].name)}</span><b>${fmt(count)}</b></div>`).join('')}</details>`;
}

export function settlement(v: View, interactive = true) {
  const town = v.colony!.town;
  const { farms, healthy, homes, short, wanted, population, works } = town;
  const waiting = exchangesOf(v).map((_, i) => stationName(v, i) + ' · ' + fmt(v.colony!.waiting[i].count) + ' waiting');
  return `<div class="row"><strong>${fmt(population)} ${population === 1 ? 'settler' : 'settlers'}</strong><span>${credits(town.cash)}</span></div>
    <div class="row"><span>Target ${fmt(wanted)}</span><b>${wanted > population ? fmt(wanted - population) + ' short' : 'No shortfall'}</b></div>
    ${fares(town.quotes.fares)}
    <small>${waiting.join(' · ')}</small>
    ${deliveries(v)}
    <div class="row"><span>${healthy} fed and housed</span><span>${homes} beds</span></div>
    <div class="town-stock">${provision(town, 'food')}${provision(town, 'water')}</div>
    <small>Settler use only · Excludes farms, production and trade.</small>
    ${short.length ? `<p class="coral">Out of ${esc(short.map((g) => GOOD_INFO[g].name.toLowerCase()).join(', '))}</p>` : ''}
    <small>${farms.working}/${farms.built} farms working · Made last minute · ${esc(contents(town.makes))}</small>
    ${works.map((w) => `<small>Building ${w.what === 'homes' ? 'homes' : 'a farm'}${Object.keys(w.missing).length ? ' · Still needs ' + esc(contents(w.missing)) : ''}</small>`).join('')}
    <h3>Colony buys</h3>${offers(v, 'bids', interactive)}
    <h3>Colony sells</h3>${offers(v, 'asks', interactive)}
    <small>${quoteTime(v)} · Paid at handover. Prices and quantities can change.</small>`;
}
