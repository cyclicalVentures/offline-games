import { CREDIT, GOOD_INFO, UNFILLED_WORDS, type Command, type Outcome, type View } from '../shared';
import { button, esc, fmt, tool } from './icons';
import { flightButton, freightArrival, pickupFlight } from './pickup-flight';
import { purchaseLocation } from './purchases';

export type TicketCommand = Extract<Command, { type: 'placeOrder' | 'sellCargo' }>;
export interface AcceptedTrade {
  command: TicketCommand;
  made: Outcome | null;
}

/** Receipts can precede the guest's order book. Only follow an explicit order
 * or transfer id. Matching a later fill by item and time could count a retry. */
export function tradeResult(v: View, { command: c, made: r }: AcceptedTrade) {
  const name = GOOD_INFO[c.good].name;
  if (r?.type === 'transfer') {
    const t = v.me.transfers[r.transfer];
    return `${name} · Transfer #${r.transfer} accepted · ${t?.sale ? t.sale.ready + '/' + c.qty + ' ready · ' : ''}Sale after delivery`;
  }
  if (r?.type !== 'order') return name + ' · Order accepted';
  const order = r.order === null ? undefined : v.me.orders[r.order];
  const filled = order?.filled ?? r.filled;
  const cash = order?.cash ?? r.cash;
  const remaining = c.qty - filled;
  const waiting = order ? order.state === 'waiting' : c.stop !== null && !filled;
  const open = order ? order.state === 'open' || waiting : !!r.open;
  const why = order ? order.why : r.why;
  const progress = filled === c.qty ? 'Filled' : filled ? 'Partial' : !open ? 'Unfilled' : waiting ? 'Waiting for trigger' : 'Open';
  const side = c.type === 'placeOrder' && c.side === 'buy' ? 'Buy' : 'Sell';
  const detail = [side + ' ' + name, progress + ' ' + filled + '/' + c.qty];
  if (cash) detail.push(fmt(cash / CREDIT) + ' cr');
  if (remaining && open && filled) detail.push(remaining + ' open');
  if (remaining && !open && why) detail.push(UNFILLED_WORDS[why]);
  return detail.join(' · ');
}

export function receiptOrder(accepted?: AcceptedTrade) {
  const r = accepted?.made;
  return r?.type === 'order' && accepted?.command.type === 'placeOrder' && accepted.command.side === 'buy'
    ? r.order ?? r.purchase : undefined;
}

export function tradeBanner(v: View, accepted?: AcceptedTrade, error?: string, showingOrders = false, busy = false, allowFlight = true) {
  if (error) return `<div class="trade-result coral" role="alert">${esc(error)}</div>`;
  if (!accepted) return '';
  const id = showingOrders ? undefined : receiptOrder(accepted);
  const where = id === undefined ? '' : purchaseLocation(v, id);
  const flight = allowFlight && id !== undefined ? pickupFlight(v, id) : undefined;
  const detail = [id !== undefined && freightArrival(v, id), flight?.note].filter(Boolean).join(' · ');
  const orders = flight?.alternate
    ? '<button data-do="showOrders" class="pickup-options"><span>My orders</span><small>Change ship</small></button>'
    : button('showOrders', 'My orders');
  return `<div class="trade-result"><div class="paid-status">
    <span role="status">${esc(tradeResult(v, accepted))}${where ? '<br>' + esc(where) : ''}</span>
    ${detail ? '<small>' + esc(detail) + '</small>' : ''}</div>
    ${flightButton(flight, busy)}${showingOrders ? '' : orders}
    ${flight?.command ? button('dismissTrade', 'Wait') : tool('dismissTrade', 'Dismiss order confirmation', 'close', 'plain')}</div>`;
}

/** Save both independently scrolling panes (or the builder parts sheet)
 * before the ticket replaces them. Restore once after the return render. */
export function scrollPosition(root: HTMLElement) {
  const scrollers = () => [...root.querySelectorAll<HTMLElement>('.scroll')];
  const positions = scrollers().map(e => [e.scrollLeft, e.scrollTop]);
  return () => scrollers().forEach((e, i) => {
    const saved = positions[i];
    if (saved) {
      e.scrollLeft = saved[0];
      e.scrollTop = saved[1];
    }
  });
}
