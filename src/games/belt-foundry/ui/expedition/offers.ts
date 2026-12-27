import {
  CREDIT, GOOD_INFO, POINT, TICK_RATE, fareOf, goodsIn,
  type Good, type PersonView, type PriceTier, type TownView, type View,
} from '../../shared';
import { badge } from '../atlas';
import { esc, fmt } from '../icons';
import { contents } from '../presentation';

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
export function quoteTime(v: View) {
  const q = v.colony!.town.quotes;
  return q.next > v.tick ? 'Next quote in ' + Math.ceil((q.next - v.tick) / TICK_RATE) + 's' : 'Awaiting quotes';
}

function offers(town: TownView, side: 'bids' | 'asks') {
  const rows = town.quotes[side];
  return goodsIn('colony').map((good: Good) => {
    const tiers = rows[good];
    if (!tiers?.length) return '';
    return `<button data-do="offer:${good}:${side}" class="row"><span>${badge(good)}${esc(GOOD_INFO[good].name)}</span>
      <b>${levels(tiers)}</b></button>`;
  }).join('') || '<small>No offers right now.</small>';
}

export function settlement(v: View) {
  const town = v.colony!.town;
  const { farms, stock, healthy, homes, short, wanted, population, works } = town;
  return `<div class="row"><strong>${fmt(population)} settlers · ${fmt(wanted)} wanted</strong><span>${credits(town.cash)}</span></div>
    <div class="row"><span>${healthy} fed and housed</span><span>${homes} beds</span></div>
    <div class="row"><span>${badge('food')}${fmt(stock.food ?? 0)} food</span><span>${badge('water')}${fmt(stock.water ?? 0)} water</span></div>
    ${short.length ? `<p class="coral">Out of ${esc(short.map((g) => GOOD_INFO[g].name.toLowerCase()).join(', '))}</p>` : ''}
    <small>${farms.working}/${farms.built} farms working · Made last minute · ${esc(contents(town.makes))}</small>
    ${works.map((w) => `<small>Building ${w.what === 'homes' ? 'homes' : 'a farm'} · Still needs ${esc(contents(w.missing))}</small>`).join('')}
    <h3>Colony buys</h3>${offers(town, 'bids')}
    <h3>Colony sells</h3>${offers(town, 'asks')}
    <small>${quoteTime(v)} · Paid at handover. Prices and quantities can change.</small>`;
}
