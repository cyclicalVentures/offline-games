import {
  CREDIT, GOOD_INFO, UNFILLED_WORDS, addStock, exchanges, quote, reasonFor, suppliers, usedDepot,
  type Command, type Good, type Stock, type View,
} from '../shared';
import { badge } from './atlas';
import { button, esc, fmt } from './icons';
import { budget, fundsOf, lacking, outstanding, shares } from './parts';
import type { Plan } from './plan';
import { exchangesOf, stationName, stationNear } from './station';
import type { SheetData } from './widgets';

const credits = (n: number) => fmt(n / CREDIT) + ' cr';
const freeCash = (v: View) => v.me.cash - v.me.cashHeld;
const freeRoom = (v: View) => Math.max(0, v.me.depot.capacity - usedDepot(v.me.depot));

/** Host shares already account for reserved, carried, delivered and recoverable
 * parts. Open buys and unarrived freight are outside free stock. Never deduct
 * depot.incoming again from materials (it reserves capacity, including transfers). */
export function onOrder(v: View) {
  const orders: Stock = {};
  for (const o of Object.values(v.me.orders))
    if (o.side === 'buy' && (o.state === 'open' || o.state === 'waiting'))
      addStock(orders, { [o.good]: o.qty - o.filled });
  for (const f of Object.values(v.me.freight ?? {}))
    if (!f.ready) addStock(orders, { [f.good]: f.qty });
  return orders;
}

export function shortages(v: View, id: number, draft?: Plan) {
  const s = v.ships[id];
  if (!s?.own || v.practice || v.result) return [];
  const supplies = draft ? budget(v, id, draft).funds : shares([
    ...Object.values(s.ghosts).map(g => g.supply),
    ...Object.values(s.modules).filter(m => m.lacks && !m.leaving).map(m => m.repairSupply),
  ]) ?? fundsOf(v, id);
  const bill = draft ? draft.cost(v) : outstanding(s);
  const pending = onOrder(v);
  return lacking(bill, supplies).missing.map(([good, missing]) => {
    const incoming = Math.min(missing, pending[good] ?? 0);
    return { good, incoming, need: missing - incoming };
  });
}

export function purchaseButton(v: View, id: number, busy: boolean, plan?: Plan) {
  const rows = shortages(v, id, plan);
  if (!rows.length) return '';
  return rows.some(r => r.need) ? button('buyMissing', 'Buy missing', 'trade', 'go', busy)
    : '<small>All missing parts on order or in transit</small>';
}

function price(v: View, station: number, good: Good, need: number, cash: number, space: number) {
  const book = v.market[good];
  const asks = v.me.liquidation?.asks[good];
  const depth = asks?.[station] ?? asks?.[0];
  const levels = depth?.levels ?? book.asks;
  const qty = v.me.liquidation?.orderLimit ? 0 : Math.min(space, need);
  const q = quote({ ...book, asks: levels }, 'buy', station, qty, { maxSpend: cash });
  const short = need - q.filled;
  const why = !short ? '' : v.me.liquidation?.orderLimit ? 'Order limit reached' :
    q.why === 'budget' ? 'Insufficient cash' :
    q.why === 'noOffers' ? depth?.ownAsk ? 'Your own ask is next' : 'No more offers' :
    'Depot full';
  return { ...q, short, why, best: levels[0]?.[0] ?? 0 };
}

export function review(v: View, ship: number, draft?: Plan, station?: number) {
  const pickup = station ?? suppliers(v, ship).stations.find(i => i < exchanges(v.map)) ?? stationNear(v, ship);
  let cash = freeCash(v);
  let room = freeRoom(v);
  const rows = shortages(v, ship, draft).map(row => {
    const q = price(v, pickup, row.good, row.need, cash, room);
    cash -= q.cash;
    room -= q.filled;
    return { ...row, ...q };
  });
  return {
    ship, station: pickup, draft, rows,
    total: freeCash(v) - cash, units: freeRoom(v) - room,
    short: rows.reduce((n, r) => n + r.short, 0),
  };
}

type Review = ReturnType<typeof review>;
type Fill = { filled: number; cash: number; note: string };
export interface Checkout extends Review {
  results?: Partial<Record<Good, Fill>>;
  stopped?: string;
}

/** One existing market order per good. A later projection may shrink the order,
 * never increase its quantity, spend cap or change its destination. */
export function orderFor(v: View, cart: Review, row: Review['rows'][number]): Command | undefined {
  const { good } = row;
  const live = shortages(v, cart.ship, cart.draft).find(r => r.good === good);
  if (!live?.need || !row.filled) return;
  const q = price(v, cart.station, good, Math.min(row.filled, live.need), Math.min(row.cash, freeCash(v)), freeRoom(v));
  if (!q.filled) return;
  return {
    type: 'placeOrder', kind: 'market', side: 'buy', station: cart.station,
    good, qty: q.filled, limit: null, stop: null, maxSpend: q.cash,
  };
}

/** Receipt processing deliberately stops at the first rejection or interruption.
 * Transport replay keeps its original sequence. A new checkout needs a new review. */
export async function purchase(cart: Checkout, current: () => View | undefined,
  submit: (command: Command) => Promise<import('../shared').Receipt>) {
  if (cart.results) return;
  const results: NonNullable<Checkout['results']> = cart.results = {};
  for (const row of cart.rows) {
    if (!row.filled) continue;
    const v = current();
    if (!v) {
      cart.stopped = 'Stopped. Check orders before buying again.';
      break;
    }
    const command = orderFor(v, cart, row);
    if (!command) {
      results[row.good] = { filled: 0, cash: 0, note: 'Supply or price changed' };
      continue;
    }
    try {
      const r = await submit(command);
      if (!r.ok || r.made?.type !== 'order') {
        cart.stopped = r.ok ? 'Check My orders for the result.' : reasonFor(r);
        break;
      }
      const { filled, cash, why } = r.made;
      results[row.good] = { filled, cash, note: why ? UNFILLED_WORDS[why] : filled < row.filled ? 'Need or quote changed' : '' };
    } catch {
      cart.stopped = 'Connection interrupted. Check My orders before retrying.';
      break;
    }
  }
}

export function checkoutPanel(v: View, cart: Checkout, busy: boolean): SheetData {
  const { ship, station, rows, results, total, units, short } = cart;
  const done = Object.values(results ?? {});
  const spent = done.reduce((n, r) => n + r.cash, 0);
  const received = done.reduce((n, r) => n + r.filled, 0);
  const here = suppliers(v, ship).stations.includes(station);
  const places = exchangesOf(v);
  const current = review(v, ship, cart.draft, station);
  const changed = !results && JSON.stringify(current.rows) !== JSON.stringify(rows);
  const left = current.rows.some(r => r.need);
  const heading = results ? `Bought ${received} of ${units} · ${credits(spent)}` :
    `${units} units · ${credits(total)} max${short ? ' · ' + short + ' short' : ''}`;
  return {
    title: results ? busy ? 'Placing orders…' : 'Purchase results' : 'Buy missing parts',
    wide: true,
    body: `<div class="row"><b>${heading}</b><small>${credits(freeCash(v))} free · ${freeRoom(v)} spaces</small></div>
      ${results && cart.stopped ? `<b class="coral">${esc(cart.stopped)}</b>` : ''}
      ${results || places.length < 2 ? `<b>Pickup · ${stationName(v, station)}</b>` :
        `<div class="tabs">${places.map((_, i) => button('pickupParts:' + i, stationName(v, i), 'depot', station === i ? 'active' : '')).join('')}</div>`}
      <small>${here ? 'Within bot range' : 'Out of bot range · Bring the parts to your ship'}. ${cart.draft ? 'Apply the draft separately.' : 'Bots finish committed work as parts arrive.'}</small>
      ${rows.map(r => {
        const fill = results?.[r.good];
        const bought = results ? fill?.filled ?? 0 : r.filled;
        const details = [
          r.incoming && r.incoming + ' on order or in transit',
          results ? fill?.note || (!fill && r.filled ? busy ? 'Pending' : 'Skipped' : '') :
            r.filled && (r.best === r.worst ? credits(r.best) : credits(r.best) + ' → ' + credits(r.worst!)) + ' each',
          !results && r.apart && r.apart + ' by freighter',
          r.short && r.short + ' short · ' + r.why,
        ].filter(Boolean);
        return `<div class="rule" data-good="${r.good}"><div class="row"><b>${badge(r.good)}${GOOD_INFO[r.good].name}</b>
          <span>${bought}/${r.need} · ${credits(results ? fill?.cash ?? 0 : r.cash)}</span></div><small>${details.join(' · ')}</small></div>`;
      }).join('')}
      <small>${results ? 'See My orders for fills and freight.' : 'Prices can move. Each market order is capped at the line total and can fill partially.'}</small>`,
    foot: button('close', busy && results ? 'Stop after order' : 'Back', 'back') +
      (results ? left ? button('buyMissing', 'Review remaining', 'trade', 'go', busy) : ''
        : (changed ? button('buyMissing', 'Refresh quote') : '') +
          button('confirmParts', 'Confirm · ' + credits(total), 'check', 'go', busy || !units)),
  };
}
