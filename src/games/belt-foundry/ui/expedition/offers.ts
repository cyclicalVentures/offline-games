import {
  CREDIT, FARE_OPEN_MINUTE, GOOD_INFO, POINT, SETTLER, TICK_RATE, fareOf, goodsIn,
  type Good, type OwnShipView, type PersonView, type PriceTier, type TownView, type View,
} from '../../shared';
import { directSeconds } from './passage';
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

/**
 * Prices come from the host's funded tiers. They already exclude held cash
 * and the Colony's food and water reserve. Each resource is quoted on its
 * own, without predicting another company's handovers.
 */
export function colonyDepth(v: View, good: Good, receive: boolean, limit: number | null) {
  const { station, town } = v.colony!;
  const tiers = (receive ? town.quotes.asks : town.quotes.bids)[good] ?? [];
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
  return { tiers, remaining, allowed, budget, ahead };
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
export function fares(tiers: PriceTier[], tick: number) {
  const until = FARE_OPEN_MINUTE * 60 - tick / TICK_RATE;
  if (!tiers.length) return until > 0
    ? `<b class="gold">Fares open in ${clock(Math.ceil(until))}</b>`
    : '<small>No funded fares right now.</small>';
  if (tiers.length <= 2) return '<small>Base fares · ' + levels(tiers) + '</small>';
  const [first, count] = tiers[0];
  return `<details><summary>Base fares · Next ${count} × ${credits(first)}</summary><small>${levels(tiers)}</small></details>`;
}

/** Same from-rest estimate and rounding as the route list. Handling includes cargo and running nozzles. */
export function directTrip(v: View, s: OwnShipView, station: number) {
  if (!v.colony || v.practice || s.near.station === station) return '';
  const time = directSeconds(v, s, station);
  if (time === 0) return '<small>Check airlock range.</small>';
  if (time === null) return '<small>ETA unavailable · Check thrust and power.</small>';
  return `<small class="direct-trip"><b>Direct flight ≈ ${clock(time)}</b> · Current load, from rest. Detours or low power can add time.</small>`;
}

export function quoteTime(v: View) {
  const q = v.colony!.town.quotes;
  return q.next > v.tick ? 'Next quote in ' + Math.ceil((q.next - v.tick) / TICK_RATE) + 's' : 'Awaiting quotes';
}

export function colonyVolume(v: View, buys: boolean, good: Good) {
  const stock = buys ? v.volumes?.colonyBuys : v.volumes?.colonySells;
  return volumeText(stock ? stock[good] ?? 0 : undefined, v.tick);
}

export interface OpenOffer {
  good: Good;
  side: 'bids' | 'asks';
  body: string;
}

export function estimateTime(v: View, remote: boolean) {
  return (remote ? 'Remote estimate' : 'Estimate') + ' · ' + clock(v.tick / TICK_RATE) + ' elapsed';
}

/** Stock already set aside for another job cannot be sold again. */
export function freeAboard(s: OwnShipView, good: Good) {
  return Math.max(0, (s.cargo.stock[good] ?? 0) - (s.cargo.held[good] ?? 0));
}

function offers(v: View, side: 'bids' | 'asks', interactive: boolean, open?: OpenOffer, ship?: OwnShipView) {
  const rows = v.colony!.town.quotes[side];
  const buys = side === 'bids';
  const settled = buys ? v.volumes?.colonyBuys : v.volumes?.colonySells;
  const title = buys ? 'Colony buys' : 'Colony sells';
  const list = goodsIn('colony').map((good) => {
    const tiers = rows[good] ?? [];
    const active = open?.good === good && open.side === side;
    // A bid can disappear under an open order. Show zero and leave it
    // selected, so neither a later tap nor a reprice can pick another good.
    if (!tiers.length && !settled?.[good] && !active) return '';
    const offered = tiers.reduce((n, [, qty]) => n + qty, 0);
    const [price, count] = tiers[0] ?? [];
    const free = ship ? fmt(freeAboard(ship, good)) : '';
    const volume = colonyVolume(v, buys, good);
    const content = `<span class="line">${badge(good)}<span>${esc(GOOD_INFO[good].name)}${active ? '' : `<small>${volume}</small>`}</span></span>
      ${ship ? `<span class="town-aboard sky" aria-label="${free} free aboard ${esc(ship.name)}">${free}</span>` : ''}
      <span>${fmt(offered)}</span>
      ${tiers.length ? `<b class="${buys ? 'mint' : 'coral'}">${fmt(price / CREDIT)}${tiers.length > 1 ? `<small>first ${fmt(count)}</small>` : ''}</b>` : '<small>No current offer</small>'}`;
    const row = interactive && (offered || active)
      ? `<button type="button" data-do="offer:${good}:${side}" aria-expanded="${active}" class="instrument town-offer">${content}</button>`
      : `<div class="instrument town-offer">${content}</div>`;
    return `<div data-key="${good}-${side}" class="town-line${active ? ' expanded' : ''}">${row}${active ? open.body + `<small class="deal-volume">${title} · ${volume}</small>` : !interactive && tiers.length > 1 ? `<small>${levels(tiers)}</small>` : ''}</div>`;
  }).join('');
  return `<section class="town-book${ship ? ' with-cargo' : ''}"><div class="stockhead"><h3>${title}</h3>
    ${ship ? '<span class="sky">Free aboard</span>' : ''}<span>${buys ? 'Wants (units)' : 'For sale (units)'}</span><span>cr/unit</span></div>
    ${list || '<small>No offers right now.</small>'}</section>`;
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

export function settlement(v: View, interactive = true, open?: OpenOffer, ship?: OwnShipView) {
  const town = v.colony!.town;
  const { farms, healthy, homes, short, wanted, population, works } = town;
  const waiting = exchangesOf(v).map((_, i) => stationName(v, i) + ' · ' + fmt(v.colony!.waiting[i].count) + ' waiting');
  return `${offers(v, 'bids', interactive, open, interactive ? ship : undefined)}${offers(v, 'asks', interactive, open)}
    <small>${quoteTime(v)} · Prices and quantities can change until each handover.</small>
    <div class="row"><strong>${fmt(population)} ${population === 1 ? 'settler' : 'settlers'}</strong><span>Colony funds · ${credits(town.cash)}</span></div>
    <div class="row"><span>Target ${fmt(wanted)}</span><b>${wanted > population ? fmt(wanted - population) + ' short' : 'No shortfall'}</b></div>
    ${fares(town.quotes.fares, v.tick)}
    <small>${waiting.join(' · ')}</small>
    ${deliveries(v)}
    <div class="row"><span>${healthy} fed and housed</span><span>${homes} beds</span></div>
    <div class="town-stock">${provision(town, 'food')}${provision(town, 'water')}</div>
    <small>Settler use only · Excludes farms, production and trade.</small>
    ${short.length ? `<p class="coral">Out of ${esc(short.map((g) => GOOD_INFO[g].name.toLowerCase()).join(', '))}</p>` : ''}
    <small>${farms.working}/${farms.built} farms working · Made last minute · ${esc(contents(town.makes))}</small>
    ${works.map((w) => `<small>Building ${w.what === 'homes' ? 'homes' : 'a farm'}${Object.keys(w.missing).length ? ' · Still needs ' + esc(contents(w.missing)) : ''}</small>`).join('')}`;
}
