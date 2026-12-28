import {
  CREDIT, GOOD_INFO, UNFILLED_WORDS, exchanges, quote, reasonFor, suppliers, usedDepot,
  type Command, type Good, type Receipt, type View,
} from '../shared';
import { badge } from './atlas';
import { button, esc, fmt } from './icons';
import { fundsOf, lacking, onOrder, outstanding, planBill, shares, type Selection } from './parts';
import type { Plan } from './plan';
import { exchangesOf, stationName, stationNear } from './station';
import type { SheetData } from './widgets';

const credits = (n: number) => fmt(n / CREDIT) + ' cr';
const freeCash = (v: View) => v.me.cash - v.me.cashHeld;
const freeRoom = (v: View) => Math.max(0, v.me.depot.capacity - usedDepot(v.me.depot));

export function shortages(v: View, id: number, draft?: Plan, room?: Selection) {
  const s = v.ships[id];
  if (!s?.own || v.practice || v.result) return [];
  const { cost, funds } = draft ? planBill(v, id, draft, room) : {
    cost: outstanding(s),
    funds: shares([
      ...Object.values(s.ghosts).map(g => g.supply),
      ...Object.values(s.modules).filter(m => m.lacks && !m.leaving).map(m => m.repairSupply),
    ]) ?? fundsOf(v, id),
  };
  const pending = onOrder(v);
  return lacking(cost, funds).missing.map(([good, missing]) => {
    const incoming = Math.min(missing, pending[good] ?? 0);
    return { good, incoming, need: missing - incoming };
  });
}

export function purchaseButton(v: View, id: number, busy: boolean, plan?: Plan, room?: Selection) {
  const rows = shortages(v, id, plan, room);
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

export function review(v: View, ship: number, draft?: Plan, station?: number, selection?: Selection) {
  const pickup = station ?? suppliers(v, ship).stations.find(i => i < exchanges(v.map)) ?? stationNear(v, ship);
  let cash = freeCash(v);
  let room = freeRoom(v);
  const rows = shortages(v, ship, draft, selection).map(row => {
    const q = price(v, pickup, row.good, row.need, cash, room);
    cash -= q.cash;
    room -= q.filled;
    return { ...row, ...q };
  });
  return {
    ship, station: pickup, draft, selection, rows,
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
  const live = shortages(v, cart.ship, cart.draft, cart.selection).find(r => r.good === good);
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
  submit: (command: Command) => Promise<Receipt>) {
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

export function purchaseSummary(cart: Checkout) {
  if (!cart.results || cart.stopped) return;
  const fills = Object.values(cart.results);
  const n = fills.reduce((sum, r) => sum + r.filled, 0);
  const cost = fills.reduce((sum, r) => sum + r.cash, 0);
  const need = cart.units + cart.short;
  return n ? `${n < need ? 'Partial' : 'Filled'} ${n}/${need} · ${credits(cost)}` : undefined;
}

export function checkoutPanel(v: View, cart: Checkout, busy: boolean): SheetData {
  const { ship, station, rows, results, total, units, short } = cart;
  const done = Object.values(results ?? {});
  const spent = done.reduce((n, r) => n + r.cash, 0);
  const received = done.reduce((n, r) => n + r.filled, 0);
  const here = suppliers(v, ship).stations.includes(station);
  const places = exchangesOf(v);
  const current = review(v, ship, cart.draft, station, cart.selection);
  const changed = !results && JSON.stringify(current.rows) !== JSON.stringify(rows);
  const left = current.rows.some(r => r.need);
  const building = cart.selection && !cart.selection.included && cart.selection.id === undefined
    ? 'Parts for one room. Add it to the draft to build it.'
    : cart.draft && cart.selection?.id === undefined ? 'Apply the draft separately.' : 'Bots finish committed work as parts arrive.';
  const extra = rows.reduce((n, r) => n + r.cash - r.filled * r.best, 0);
  const heading = results ? `Bought ${received} of ${units} · ${credits(spent)}` :
    `${units} units · ${credits(total)} max${short ? ' · ' + short + ' short' : ''}`;
  return {
    title: results ? busy ? 'Placing orders…' : 'Purchase results' : 'Buy missing parts',
    wide: true,
    body: `<div class="row"><b>${heading}</b><small>${credits(freeCash(v))} free · ${freeRoom(v)} spaces</small></div>
      ${results && cart.stopped ? `<b class="coral">${esc(cart.stopped)}</b>` : ''}
      ${results || places.length < 2 ? `<b>Pickup · ${stationName(v, station)}</b>` :
        `<div class="tabs">${places.map((_, i) => button('pickupParts:' + i, stationName(v, i), 'depot', station === i ? 'active' : '')).join('')}</div>`}
      <small>${here ? 'Within bot range' : 'Out of bot range · Bring the parts to your ship'}. ${building}</small>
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
      <small>${results ? 'See My orders for fills and freight.' : (extra ? credits(extra) + ' above the best asking prices. ' : '') + 'Prices can move. Each market order is capped at the line total and can fill partially.'}</small>`,
    foot: button('close', busy && results ? 'Stop after order' : 'Back', 'back') +
      (results ? left ? button('buyMissing', 'Review remaining', 'trade', 'go', busy) : ''
        : (changed ? button('buyMissing', 'Refresh quote') : '') +
          button('confirmParts', 'Confirm · ' + credits(total), 'check', 'go', busy || !units)),
  };
}
