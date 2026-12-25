import { GOODS, type Tick } from '../../shared';
import { KINDS, REFERENCE } from '../bag';
import { forecast, type Outlook } from './forecast';
import { recent, useOf, type Mind } from './mind';
import { flight, reach, type Survey } from './survey';
import { STYLES } from './styles';
import { trace } from './trace';

/** Goods it makes for a buyer: a contract in the news or a bid on the exchange. */
export interface Deal {
  good: number;
  /** Units still to sell. */
  n: number;
  /** The least it counted on for each, in cents. */
  price: number;
  /** When it gives up, or when a contract closes. */
  ends: Tick;
}

type Lot = Pick<Deal, 'good' | 'n'>;

/** Most units it makes for one buyer. */
const MOST = 24;
/** Seconds it trusts a bid on the book to wait for its goods. */
const TRUST = 240;
/** How often such a buyer is still there when the goods are: a contract, then a bid. */
const ODDS = [0.85, 0.7] as const;

/** Seconds a deal has to win. Less is within the error of any forecast. */
const WORTHWHILE = 15;

interface Offer {
  price: number;
  n: number;
  /** When a contract closes. Null for a bid, which can go any time. */
  ends: Tick | null;
}
/** Everyone who pays for a good, now or soon, best price first. */
function offers({ view, tick }: Survey, g: number): Offer[] {
  const good = GOODS[g];
  const news = Object.values(view.news).filter((c) => c.good === good && c.qty > c.filled);
  // Its own bids are on the book as well, and it cannot sell to itself.
  const own = Object.values(view.me.orders).some(
    (o) => o.good === good && o.side === 'buy' && o.state === 'open',
  );
  const bids = own ? [] : view.market[good].bids;
  const list = bids.map(([price, n]): Offer => {
    const contract = news.find((c) => c.state === 'open' && c.price === price);
    return { price, n, ends: contract?.closes ?? null };
  });
  for (const c of news)
    if (c.state === 'announced' && c.closes > tick)
      list.push({ price: c.price, n: c.qty - c.filled, ends: c.closes });
  return list.sort((a, b) => b.price - a.price);
}

/** Counts what it sold, and gives a deal up when its buyer is gone. */
function review(s: Survey, mind: Mind) {
  const { deal } = mind;
  for (const [key, fill] of Object.entries(s.view.me.fills)) {
    if (Number(key) <= mind.noted) continue;
    mind.noted = Number(key);
    mind.last[GOODS.indexOf(fill.good)] = { side: fill.side, price: fill.price, tick: fill.tick };
    if (deal && fill.side === 'sell' && fill.good === GOODS[deal.good]) deal.n -= fill.qty;
  }
  if (!deal) return;
  const gone = !offers(s, deal.good).some((o) => o.price >= deal.price);
  if (deal.n <= 0 || s.tick >= deal.ends || gone) mind.deal = null;
}

/** What it still has to bring to the exchange for a deal. */
export const owing = (s: Pick<Survey, 'offered'>, deal: Deal | null): Lot | null =>
  deal && { good: deal.good, n: Math.max(0, deal.n - s.offered[deal.good]) };
/** The project with the goods of a deal on top. */
export const withDeal = (project: readonly number[], deal: Lot | null) =>
  deal ? project.map((n, g) => n + (g === deal.good ? deal.n : 0)) : [...project];

/**
 * Looks at one good each time and asks: what would making some for sale cost the
 * project, and what would the money save? Takes the deal when it comes out ahead.
 */
export function bargain(s: Survey, mind: Mind, outlook: Outlook) {
  review(s, mind);
  const { sells } = STYLES[mind.style];
  const g = mind.looks % KINDS;
  if (mind.deal || !sells) return;
  // What it is buying for itself is not for sale.
  if (recent(mind, g, 'buy', s.tick)) return;
  const buyers = offers(s, g).filter((o) => o.price >= 0.8 * REFERENCE[g]);
  if (!buyers.length) return;

  const away = flight(s, Math.max(0, reach(s.ship, s.view.map.depot) - 20));
  const now = forecast(outlook, mind.plan);
  if (now.late) return;
  const purse = (s.view.me.cash - s.view.me.cashHeld) / 100;
  let best: Deal | null = null,
    most = WORTHWHILE,
    n = 0,
    revenue = 0;
  const options: { name: string; score: number }[] = [];
  for (const offer of buyers.slice(0, 3)) {
    const more = Math.min(offer.n, MOST - n);
    if (more <= 0) break;
    n += more;
    revenue += more * offer.price;
    // Alone, how soon could it have them there?
    const alone = {
      ...outlook,
      sites: [],
      project: withDeal(
        outlook.project.map(() => 0),
        { good: g, n },
      ),
    };
    const ready = forecast(alone, []);
    const time = offer.ends === null ? TRUST : ((offer.ends - s.tick) / 10) * 0.8;
    if (ready.late || ready.finish + away > time) break;
    const after = forecast({ ...outlook, project: withDeal(outlook.project, { good: g, n }) }, mind.plan);
    if (after.late) break;
    const income =
      (useOf(mind, purse + revenue / 100) - useOf(mind, purse)) * sells * ODDS[Number(offer.ends === null)];
    // Part of a visit to the depot is only for this.
    const score = income - (after.finish - now.finish) - away * 0.8;
    options.push({ name: `${n} ${GOODS[g]} at ${offer.price / 100}`, score });
    if (score <= most) continue;
    most = score;
    best = { good: g, n, price: offer.price, ends: offer.ends ?? s.tick + TRUST * 15 };
  }
  mind.deal = best;
  trace.listen?.({
    seat: s.view.seat,
    tick: s.tick,
    about: 'deal',
    options,
    choice: best && `${best.n} ${GOODS[g]} at ${best.price / 100}`,
  });
}
