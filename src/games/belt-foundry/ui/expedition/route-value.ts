import {
  CREDIT, TICK_RATE, isShut, lastFreight, quote, sellBook, usedDepot,
  type Good, type OwnShipView, type PriceTier, type View,
} from '../../shared';
import { spaceFor } from '../controls';
import { clock, fmt } from '../icons';
import { stationName } from '../station';
import { colonyDepth, credits, estimate } from './offers';
import { directSeconds, tripSupplies } from './passage';

type Leg = {
  source: 'aboard' | 'colony' | 'market';
  station: number;
  tiers: PriceTier[];
  budget?: number;
};

/** The same executable pickup ladder as the market ticket, including the
 * owner's ask barrier. A posted outside contract isn't a bid until open. */
function asks(v: View, good: Good, station: number) {
  const eligible = v.me.liquidation?.asks[good];
  const book = v.market[good];
  const depth = eligible?.[station] ?? eligible?.[0];
  return depth ? { ...book, asks: depth.levels } : book;
}

function bids(v: View, good: Good) {
  const book = sellBook(v, good);
  // Extra executable depth is only disclosed up to our current holdings.
  // For a future import don't assume we can sell through our own bid.
  if (v.me.liquidation?.bids[good]) return book;
  const own = Object.values(v.me.orders).filter(o => o.good === good && o.side === 'buy' && o.state === 'open');
  if (!own.length) return book;
  const barrier = Math.max(...own.map(o => o.limit ?? 0));
  return { ...book, bids: book.bids.filter(([price]) => price > barrier) };
}

/** Value just the passenger supplies for this leg at current replacement
 * asks. Don't reuse cheap levels already taken by the freight purchase. */
function provisions(v: View, ship: OwnShipView, good: Good, units: number, leg: Leg, seconds: number | null) {
  const people = Math.max(ship.life?.taken ?? 0, ship.life?.people ?? 0);
  if (!people) return { cost: 0, note: '' };
  if (!seconds) return { note: 'Passenger supplies need a flight time.' };
  const need = tripSupplies(ship, people, seconds);
  if (need.airShort) return { note: 'Check oxygen. Supply cost unavailable.' };
  let cost = 0;
  const low = [];
  for (const g of ['food', 'water'] as const) {
    const freight = g === good ? units : 0;
    const held = leg.source === 'aboard' ? freight : 0;
    if (need.supply[g] - held < need[g]) low.push(g);
    const taken = leg.source === 'market' ? freight : 0;
    const book = asks(v, g, leg.station);
    const q = quote(book, 'buy', leg.station, taken + need[g]);
    if (q.left) return { note: `Too few ${g} asks to price supplies.` };
    cost += q.cash - (taken ? quote(book, 'buy', leg.station, taken).cash : 0);
  }
  const note = `Passengers · ${need.food} food, ${need.water} water ≈ ${credits(cost)} at current asks.`;
  return { cost, note: low.length ? note + ' Short aboard · ' + low.join(' and ') + '.' : note };
}

/** One leg, one common quantity. Never charge the player for a hypothetical
 * purchase of goods already aboard. Compare with selling those goods locally. */
export function routeValue(v: View, s: OwnShipView, good: Good, qty: number, leg: Leg) {
  const { source, station, tiers } = leg;
  const town = v.colony?.station;
  if (town === undefined || v.practice || !v.me.liquidation) return { reason: 'Market depth unavailable' };
  if (v.me.liquidation.orderLimit) return { reason: 'Market order limit reached' };
  if (!s.crew.bots || isShut(s)) return { reason: 'Check bots and airlock' };
  const room = Math.max(0, v.me.depot.capacity - usedDepot(v.me.depot));
  const limit = Math.min(qty, room, source === 'aboard' ? qty : spaceFor(s, good));
  if (!limit) return { reason: room ? 'No cargo space' : 'Depot full' };
  const available = v.me.cash - v.me.cashHeld;
  const count = estimate(tiers, limit, source === 'colony' ? available : Infinity).units;
  if (!count) return { reason: 'No matching Colony quote' };
  const freight = new Map<number, number>();
  const local = source === 'market'
    ? quote(asks(v, good, station), 'buy', station, count, { maxSpend: Math.min(available, leg.budget ?? available), freight })
    : quote(bids(v, good), 'sell', station, count);
  const units = local.filled;
  if (!units) return { reason: source === 'market' ? 'No eligible asks in budget' : 'No eligible market bids' };
  const colony = estimate(tiers, units).cash;
  const gross = source === 'colony' ? local.cash - colony : colony - local.cash;
  const there = source === 'aboard' && s.near.station === town;
  const flight = there ? 0 : directSeconds(v, s, source === 'colony' ? station : town,
    source === 'market' ? station : source === 'colony' ? town : undefined, source === 'aboard' ? 0 : units);
  const wait = Math.ceil((lastFreight(v, station, freight) - v.tick) / TICK_RATE);
  const seconds = flight ? flight + wait : null;
  const supplies = there ? { cost: 0, note: '' } : provisions(v, s, good, units, leg, seconds);
  const margin = supplies.cost === undefined ? undefined : gross - supplies.cost;
  const rate = seconds && margin !== undefined ? margin * 60 / seconds : undefined;
  return { units, local: local.cash, colony, gross, flight, wait, supplies, margin, rate };
}

const signed = (n: number) => (n > 0 ? '+' : '') + credits(n);
const average = (cash: number, units: number) => `${credits(cash)} · avg ${fmt(cash / CREDIT / units)} cr/unit`;

export function routeComparison(v: View, s: OwnShipView, good: Good, qty: number, leg: Leg) {
  const q = routeValue(v, s, good, qty, leg);
  const { source, station } = leg;
  const title = source === 'colony' ? 'Market resale' : source === 'aboard' ? 'Local sale comparison' : 'To Colony';
  if ('reason' in q) return `<small>${title} · Margin unavailable · ${q.reason}</small>`;
  const { units, local, colony, gross, flight, wait, supplies, margin, rate } = q;
  const basis = source === 'aboard' ? 'vs local sale' : source === 'market' ? 'to Colony' : 'on resale';
  const label = (margin === undefined ? 'Gross' : 'Est.') + ' ' + basis;
  const eta = flight ? `Direct flight ≈ ${clock(flight)}${wait ? ' + freight ≈ ' + clock(wait) : ''}` :
    flight === 0 ? 'Already at Colony' : 'Flight time unavailable';
  const route = source === 'market' ? stationName(v, station) + ' → Colony' :
    source === 'colony' ? 'Colony → ' + stationName(v, station) : 'Ship → Colony';
  const priced = units < qty ? `${units}/${qty} units priced · ${qty - units} excluded` : `${units} ${units === 1 ? 'unit' : 'units'}`;
  return `<details class="route-value" data-key="route-${source}-${good}-${station}">
    <summary>${label} · ${units < qty ? units + '/' + qty + ' · ' : ''}${signed(margin ?? gross)}${rate === undefined ? '' : ' · ' + signed(rate) + '/min'}</summary>
    <small>${route} · ${priced}</small>
    <small>${source === 'market' ? 'Market cost' : source === 'aboard' ? 'Local sale instead' : 'Market proceeds'} · ${average(local, units)}</small>
    <small>Colony ${source === 'colony' ? 'cost' : 'proceeds'} · ${average(colony, units)}</small>
    <small>${eta}${rate === undefined ? ' · cr/min unavailable' : ''}</small>
    ${supplies.note ? `<small>${supplies.note}</small>` : ''}
    <small>Current prices may change.${flight === 0 ? ' Compares sale values only.' : ' Excludes pickup flight, bot time, detours and return.'}</small>
  </details>`;
}

export function marketRoute(v: View, ship: number | null, station: number, good: Good, qty: number, budget: number) {
  if (!v.colony?.town.quotes.bids[good]?.length) return '';
  const s = ship === null ? undefined : v.ships[ship];
  if (!s?.own) return '<small>Choose a pickup ship to estimate the Colony margin.</small>';
  return routeComparison(v, s, good, qty, {
    station, source: 'market', tiers: colonyDepth(v, good, false, null).allowed, budget,
  });
}
