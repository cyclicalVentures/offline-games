import { GOODS, GOOD_INFO, quote, type Command, type Good } from '../../shared';
import { KINDS, bag, total } from '../bag';
import { surplus, type Orders } from './foreman';
import { forecast, type Outlook } from './forecast';
import type { Mind } from './mind';
import { flight, reach, type Survey } from './survey';

const reference = GOODS.map((good) => GOOD_INFO[good].reference);
/** Ticks before an offer that nobody took gets a new price. */
const STALE = 900;

/**
 * Buys what saves the most time for the money and sells what the plan will
 * never use. Every price comes from the public book.
 */
export function trade(s: Survey, mind: Mind, orders: Orders, outlook: Outlook): Command[] {
  const { me, market } = s.view;
  const { needs, raise } = orders;
  const commands: Command[] = [];
  const open = Object.entries(me.orders).filter(([, o]) => o.state === 'open' || o.state === 'waiting');
  for (const [id, order] of open)
    if (s.tick - order.placed > STALE) commands.push({ type: 'cancelOrder', order: Number(id) });

  for (let g = 0; g < KINDS; g++) {
    const good = GOODS[g];
    const extra = Math.min(s.depot[g], Math.max(surplus(s, orders, g), raise[g]));
    if (extra <= 0) continue;
    // In need of cash it takes nearly any price. Otherwise it waits for a fair one.
    const floor = Math.round(reference[g] * (raise[g] ? 0.4 : 0.6));
    const now = quote(market[good], 'sell', extra, floor);
    if (now.filled) commands.push(atMarket(good, 'sell', now.filled, now.worst!, null));
    else if (!open.some(([, o]) => o.good === good && o.side === 'sell'))
      commands.push({
        type: 'placeOrder',
        kind: 'limit',
        side: 'sell',
        good,
        qty: extra,
        limit: Math.round(reference[g] * 0.95),
        stop: null,
        maxSpend: null,
      });
  }

  const cash = me.cash - me.cashHeld;
  const room = me.depot.capacity - total(bag(me.depot.stock)) - me.depot.incoming;
  if (cash < 300 || room < 4) return commands;

  // Parts it can neither make nor do without come before everything else.
  for (let g = 0; g < KINDS; g++) {
    if (!orders.stuck[g]) continue;
    const offer = quote(market[GOODS[g]], 'buy', Math.min(orders.stuck[g], room), reference[g] * 3);
    if (offer.filled && offer.worst! <= cash) {
      commands.push(atMarket(GOODS[g], 'buy', offer.filled, offer.worst!, Math.min(cash, offer.cash)));
      return commands;
    }
  }

  // Then one idea each look: is this good worth its price right now?
  const short: number[] = [];
  for (let g = 0; g < KINDS; g++) if (needs.batches[g] || needs.short[g]) short.push(g);
  if (!short.length) return commands;
  const g = short[mind.looks % short.length];
  const missing = Math.ceil(needs.want[g] - s.aboard[g] - s.depot[g]);
  const lot = reference[g] > 6000 ? 1 : reference[g] > 2000 ? 2 : 6;
  const offer = quote(market[GOODS[g]], 'buy', Math.min(missing, lot, room), reference[g] * 2.5);
  if (!offer.filled || offer.cash > cash) return commands;
  const away = flight(s, Math.max(0, reach(s.ship, s.view.map.depot) - 20)) + 30;
  const goods = [...s.depot];
  goods[g] += offer.filled;
  const before = forecast(outlook, mind.plan).finish;
  const after = forecast({ ...outlook, supply: { in: away, goods } }, mind.plan).finish;
  const gain = (before - after) / (offer.cash / 100);
  mind.money = Math.max(0.02, mind.money * 0.98, gain * 0.5);
  if (gain > mind.money * 0.8)
    commands.push(atMarket(GOODS[g], 'buy', offer.filled, offer.worst!, offer.cash));
  return commands;
}

const atMarket = (
  good: Good,
  side: 'buy' | 'sell',
  qty: number,
  limit: number,
  maxSpend: number | null,
): Command => ({ type: 'placeOrder', kind: 'market', side, good, qty, limit, stop: null, maxSpend });
