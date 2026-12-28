import { GOODS, GOOD_INFO, freeAt, isShut, quote, usedDepot, type Command, type Good } from '../../../shared';
import { marketCheck } from '../purse';
import { CLOSES, STANDS, selling, stale, standing } from './offers';
import type { ColonySurvey } from './survey';

/**
 * Sells what lies at the stations. Nobody has to be there for that, so its ship is off to work again as soon as its bots have
 * put everything down, and the goods go to whoever pays, a few at a time.
 */

/** It lets go of goods for no less than this share of their usual value, and of anything at all when time runs out. */
const LEAST = 0.45;
const HURRY = 900;
/** With its account at the stations this full it takes less, and then whatever it gets, for nothing more fits in, and nothing can be bought. */
const FULL = [0.7, 0.9] as const;
const CROWDED = [0.2, 0.01] as const;
/** Cents that an order has to bring at least. There are only so many of them in a minute. */
const WORTH = 1500;
/** Goods stay for somebody who has announced to buy them soon, if that is not too far off. */
const SOON = 2400;

/** What it is about to take aboard at a station: food and water for people, or goods for the colony. */
function fetches({ job }: ColonySurvey['mind']['colony'], station: number, good: Good): boolean {
  if (!job || !('station' in job.act) || job.act.station !== station) return false;
  return job.act.do === 'board' ? good === 'food' || good === 'water' : job.act.do === 'load' && !!job.act.goods[good];
}

/**
 * Cents a second that it costs to wait for money: what the rooms that it has decided on would add, as long as it cannot pay for all that they
 * still lack. Otherwise nothing.
 */
function hurry({ view, mind: { colony }, lacks }: ColonySurvey): number {
  let due = 0;
  for (const [good, n] of Object.entries(lacks) as [Good, number][]) due += Math.max(quote(view.market[good], 'buy', colony.site, Math.ceil(n)).cash, n * GOOD_INFO[good].reference);
  return due > view.me.cash - view.me.cashHeld ? (colony.adds ?? 0) : 0;
}

export function sales(s: ColonySurvey, left: number): Command[] {
  const { view, mind, ship, stock, keeps, lacks, difficulty } = s;
  const list: { command: Command; cash: number }[] = [];
  const saved: typeof mind.colony.saved = {};
  for (const n of Object.values(view.news))
    if (n.state === 'announced' && n.opens - view.tick < SOON && (n.opens - view.tick) / 10 < left - 30 && n.price > (view.market[n.good].bids[0]?.[0] ?? 0)) saved[n.good] = n.qty;
  mind.colony.saved = saved;
  const used = usedDepot(view.me.depot) / view.me.depot.capacity;
  const crowded = used > FULL[1] ? CROWDED[1] : used > FULL[0] ? CROWDED[0] : 0;
  // Relaxed handles one sale at a half-minute market check. Clear a crowded
  // depot or cash out before the deadline without waiting for another check.
  const periodic = difficulty === 'relaxed' && !crowded && left >= 120;
  if (periodic && !marketCheck(view.tick, view.seat)) return [];
  const sold: Partial<Record<Good, number>> = {};
  const { rests } = mind.colony;
  const waits = new Set<Good>();
  const each = rests ? hurry(s) : 0;
  if (rests) {
    for (const [, { good, side }] of standing(view)) if (side === 'sell') waits.add(good);
    // With little room at the stations, or when it needs those goods itself, nothing waits any longer. Without an airlock it could not fetch what it buys.
    const shut = isShut(ship);
    for (const order of stale(view, left, ({ side, good, station }) => (side === 'buy' ? shut : crowded > 0 || !!lacks[good] || fetches(mind.colony, station, good))))
      if (view.me.orders[order].side === 'sell' || shut || left < CLOSES) list.push({ command: { type: 'cancelOrder', order }, cash: WORTH });
  }
  view.map.stations.forEach((_, station) => {
    const here = freeAt(view, station);
    for (const good of GOODS) {
      // Parts for its next rooms stay where it has them built.
      const parts = station === mind.colony.site ? Math.max(0, (keeps[good] ?? 0) - stock[good]) : 0;
      const keep = left < 30 ? 0 : (crowded ? 0 : (saved[good] ?? 0)) + parts;
      const n = Math.max(0, (here[good] ?? 0) - keep);
      if (!n || sold[good] || (left >= 30 && fetches(mind.colony, station, good))) continue;
      const share = left * 10 < HURRY ? 0.05 : crowded || LEAST;
      const least = Math.max(1, Math.ceil(GOOD_INFO[good].reference * share));
      // One order for each good. What comes in later waits for what becomes of that.
      if (rests && !crowded && waits.has(good)) continue;
      const split = rests && !crowded && left > CLOSES + STANDS ? selling(view, good, n, least, { station, seconds: STANDS, each }) : null;
      if (split?.rest) {
        waits.add(good);
        list.push({ command: { type: 'placeOrder', kind: 'limit', side: 'sell', good, station, qty: split.rest, limit: split.limit, stop: null, maxSpend: null }, cash: split.better });
      }
      const q = quote(view.market[good], 'sell', station, split ? split.now : n, { limit: least });
      if (!q.filled || (q.cash < WORTH && q.filled < n && left * 10 > HURRY && !crowded)) continue;
      // A few units come with the next load.
      if (q.cash < WORTH && left * 10 > HURRY && !crowded && Object.values(view.me.transfers).some((t) => t.to === 'depot')) continue;
      sold[good] = q.filled;
      list.push({ command: { type: 'placeOrder', kind: 'market', side: 'sell', good, station, qty: q.filled, limit: null, stop: null, maxSpend: null }, cash: q.cash });
    }
  });
  list.sort((a, b) => b.cash - a.cash);
  return (periodic ? list.slice(0, 1) : list).map((l) => l.command);
}
