import { GOODS, RAW, quote, type Command, type Good } from '../../shared';
import { KINDS, REFERENCE, bag, indexOf, total } from '../bag';
import { DESPERATE, surplus, type Orders } from './foreman';
import { forecast, type Outlook } from './forecast';
import { marginOf, recent, type Mind } from './mind';
import { dearth } from './scout';
import { STYLES } from './styles';
import { flight, reach, type Survey } from './survey';
import { trace } from './trace';

/** Ticks before an offer that nobody took gets a new price. */
const STALE = 900;
/** Ticks between two bids for the same good, and how much higher the next one is. */
const PATIENCE = 600,
  RAISE = 1.15;
/** Seconds a credit has to save, at the least. */
const BARGAIN = 0.03;

/**
 * Buys what saves the most time for the money, bids for what nobody sells, and
 * sells what the plan will never use or what a buyer ordered. Every price comes
 * from the public book.
 */
export function trade(s: Survey, mind: Mind, orders: Orders, outlook: Outlook): Command[] {
  const { me, market } = s.view;
  const { needs } = orders;
  const lacks = wanted(s, mind, orders);
  const commands: Command[] = [];
  const open = Object.entries(me.orders).filter(([, o]) => o.state === 'open' || o.state === 'waiting');
  for (const [id, order] of open) {
    const g = indexOf[order.good];
    // Goods on offer that it turned out to need, and bids for what it no longer lacks.
    const needless =
      order.side === 'buy'
        ? !lacks[g]
        : g !== mind.deal?.good && !orders.raise[g] && needs.batches[g] + needs.short[g] > 0;
    if (needless || s.tick - order.placed > STALE) commands.push({ type: 'cancelOrder', order: Number(id) });
  }
  commands.push(...sell(s, mind, orders));

  const cash = me.cash - me.cashHeld;
  const room = me.depot.capacity - total(bag(me.depot.stock)) - me.depot.incoming;
  const rich = cash >= 300 && room >= 4;

  // Parts it can neither make nor do without come before everything else.
  let saving = false;
  for (let g = 0; g < KINDS; g++) {
    if (!lacks[g]) continue;
    const offer = quote(
      market[GOODS[g]],
      'buy',
      Math.max(1, Math.min(lacks[g], room)),
      REFERENCE[g] * DESPERATE,
    );
    if (!offer.filled) continue;
    if (rich && offer.worst! <= cash) {
      commands.push(atMarket(GOODS[g], 'buy', offer.filled, offer.worst!, Math.min(cash, offer.cash)));
      return commands;
    }
    // Somebody sells it, so it saves up for that and buys nothing else.
    saving = true;
  }
  const bids = bid(s, mind, lacks, rich ? cash : 0, room);
  if (bids.length) return [...commands, ...bids];

  // Then one idea each look: is this good worth its price right now? It keeps
  // asking without a coin to spend, to know what money would be good for.
  const short: number[] = [];
  for (let g = 0; g < KINDS; g++)
    if (needs.batches[g] || needs.short[g]) short.push(g);
    else delete mind.ideas[g];
  if (!short.length) return commands;
  const g = short[mind.looks % short.length];
  const missing = Math.ceil(needs.want[g] - s.aboard[g] - s.depot[g]);
  const lot = REFERENCE[g] > 6000 ? 1 : REFERENCE[g] > 2000 ? 2 : 6;
  const offer = quote(
    market[GOODS[g]],
    'buy',
    Math.min(missing, lot, Math.max(room, 1)),
    // It never buys back at a loss what it has just sold.
    Math.min(recent(mind, g, 'sell', s.tick) ?? Infinity, REFERENCE[g] * 2.5),
  );
  delete mind.ideas[g];
  if (!offer.filled) return commands;
  const away = flight(s, Math.max(0, reach(s.ship, s.view.map.depot) - 20)) + 30;
  const goods = [...s.depot];
  goods[g] += offer.filled;
  const before = forecast(outlook, mind.plan).finish;
  const after = forecast({ ...outlook, supply: { in: away, goods } }, mind.plan).finish;
  const saved = before - after,
    price = offer.cash / 100;
  mind.ideas[g] = [saved, price];
  // Money goes to the best ideas first. With enough for all of them it buys whatever helps at all.
  const least = Math.max(BARGAIN, marginOf(mind, cash / 100)) * STYLES[mind.style].thrift;
  // At the start it asks about everything once before it spends anything.
  const asked = mind.looks > short.length;
  const buys = rich && asked && !saving && offer.cash <= cash && saved / price >= least;
  if (buys) commands.push(atMarket(GOODS[g], 'buy', offer.filled, offer.worst!, offer.cash));
  const name = `buy ${offer.filled} ${GOODS[g]}`;
  trace.listen?.({
    seat: s.view.seat,
    tick: s.tick,
    about: 'trade',
    options: [{ name, score: saved / price }],
    choice: buys ? name : null,
  });
  return commands;
}

/** Puts up goods for a buyer who ordered them, and everything the plan has no use for. */
function sell(s: Survey, mind: Mind, orders: Orders): Command[] {
  const commands: Command[] = [];
  const offer = (g: number, n: number, least: number, fair: number) => {
    const good = GOODS[g];
    const paid = recent(mind, g, 'buy', s.tick) ?? 0;
    const floor = Math.max(paid, least),
      ask = Math.max(paid, fair);
    const now = quote(s.view.market[good], 'sell', n, floor);
    if (now.filled) commands.push(atMarket(good, 'sell', now.filled, now.worst!, null));
    else if (!s.offered[g]) commands.push(limit(good, 'sell', n, ask));
  };
  for (let g = 0; g < KINDS; g++) {
    const due = Math.min(s.depot[g], orders.due[g]);
    if (due > 0) offer(g, due, mind.deal!.price, mind.deal!.price);
    const { raise } = orders;
    const extra = Math.min(s.depot[g] - due, Math.max(surplus(s, orders, g), raise[g]));
    // In need of cash it takes nearly any price. Otherwise it waits for a fair one.
    if (extra > 0)
      offer(g, extra, Math.round(REFERENCE[g] * (raise[g] ? 0.4 : 0.6)), Math.round(REFERENCE[g] * 0.95));
  }
  return commands;
}

/** Goods it waits for and cannot get by itself: parts it cannot make and ore that no rock it knows holds. */
function wanted(s: Survey, mind: Mind, orders: Orders): number[] {
  const ore = dearth(s, mind, orders);
  return GOODS.map((_, g) => (g < RAW.length ? Math.min(8, Math.ceil(ore[g])) : orders.stuck[g]));
}

/** Says what it would pay for goods nobody sells, a little more every minute. */
function bid(s: Survey, mind: Mind, lacks: number[], cash: number, room: number): Command[] {
  const commands: Command[] = [];
  lacks.forEach((n, g) => {
    const good = GOODS[g];
    if (!n) {
      delete mind.bids[g];
      return;
    }
    if (quote(s.view.market[good], 'buy', 1, REFERENCE[g] * DESPERATE).filled) return;
    const most = REFERENCE[g] * DESPERATE;
    const mine = Object.entries(s.view.me.orders).find(
      ([, o]) => o.good === good && o.side === 'buy' && o.state === 'open',
    );
    if (mine) {
      const [id, order] = mine;
      if (s.tick - order.placed < PATIENCE || order.limit >= most) return;
      mind.bids[g] = Math.min(most, Math.round(order.limit * RAISE));
      commands.push({ type: 'cancelOrder', order: Number(id) });
      return;
    }
    // It goes over whoever else is waiting for the same thing.
    const [best] = s.view.market[good].bids;
    const price = Math.min(
      most,
      Math.max(mind.bids[g] ?? REFERENCE[g], best ? Math.round(best[0] * 1.03) : 0),
    );
    const qty = Math.min(n, room, Math.floor((cash * 0.6) / price));
    if (qty <= 0) return;
    mind.bids[g] = price;
    cash -= qty * price;
    room -= qty;
    commands.push(limit(good, 'buy', qty, price));
  });
  return commands;
}

const limit = (good: Good, side: 'buy' | 'sell', qty: number, price: number): Command => ({
  type: 'placeOrder',
  kind: 'limit',
  side,
  good,
  qty,
  limit: price,
  stop: null,
  maxSpend: null,
});
const atMarket = (
  good: Good,
  side: 'buy' | 'sell',
  qty: number,
  worst: number,
  maxSpend: number | null,
): Command => ({ type: 'placeOrder', kind: 'market', side, good, qty, limit: worst, stop: null, maxSpend });
