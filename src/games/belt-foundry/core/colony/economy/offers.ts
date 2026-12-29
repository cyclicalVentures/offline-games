import { clamp, wantedBy, type PriceTier, type Side } from '../../../shared';
import { recordVolume } from '../../volume';
import type { Book } from '../../state';
import type { Town } from '../town-state';
import { cashOf, giveOut, pay, stockOf, takeIn, type Here } from './accounts';
import { fareNow } from './model';
import { FARE, FARM, FOOD, MINUTE, NEEDS, PLAN, WATER, WHOLE, usual } from './numbers';
import { SUPPLY } from './supply';

/**
 * What a good costs at the exchanges, in cents, as far as the colony believes it. Half of it is what the good usually
 * costs, so that nobody can push the colony's price far with an order that is only there to be seen.
 */
export function costNow(book: Book | undefined, good: number): number {
  return believes(book?.asks[0]?.limit ?? book?.last?.price, good);
}
export const believes = (real: number | undefined, good: number): number => Math.round((usual(good) * (1 + clamp((real ?? usual(good)) / usual(good), 0.6, 1.8))) / 2);

const priceOf = ({ plan }: Town, good: number) => plan?.offers.find((o) => o.good === good)?.base ?? usual(good);
/** Money that is kept back for food and water, in cents. */
export const reserve = (town: Town) => (SUPPLY.holds ? forStore(town) : beforeStore(town));
/** What it bids for the next unit now, and at least a little above the usual price, for everything that people and the farms that feed them take. */
const forStore = (town: Town) => {
  const { people, farms, plan } = town;
  const bid = (good: number) => Math.max(priceOf(town, good) * 1.3, plan?.offers.find((o) => o.good === good && o.side === 'buy')?.tiers[0]?.[0] ?? 0);
  const grows = Math.min(farms * FARM.food, people * NEEDS.food);
  return Math.ceil(PLAN.reserve * ((people * NEEDS.food - grows) * bid(FOOD) + (people * NEEDS.water + (grows * FARM.water) / FARM.food) * bid(WATER)));
};
const beforeStore = (town: Town) =>
  Math.ceil(PLAN.reserve * town.people * (NEEDS.food * priceOf(town, FOOD) + NEEDS.water * priceOf(town, WATER)) * 1.3);
/** What it can spend on a good, or on people when there is no good. Food and water come before everything. */
export const purse = (here: Here, good: number | null = null) =>
  Math.max(0, cashOf(here) - (good === FOOD || good === WATER ? 0 : reserve(here.town)));

/** Prices for the next units from now on. What came or went since the plan was made counts. */
export function tiersNow(here: Here, good: number, side: 'buy' | 'sell'): PriceTier[] {
  const offer = here.town.plan?.offers.find((o) => o.good === good && o.side === side);
  if (!offer) return [];
  const now = stockOf(here, good);
  let past = Math.max(0, side === 'buy' ? now - offer.at : offer.at - now);
  const tiers: PriceTier[] = [];
  let left = side === 'buy' ? Infinity : now;
  let money = side === 'buy' ? purse(here, good) : Infinity;
  for (const [price, qty] of offer.tiers) {
    const skipped = Math.min(past, qty);
    past -= skipped;
    const n = Math.min(qty - skipped, left, Math.floor(money / price));
    if (n <= 0) {
      if (qty > skipped) break;
      continue;
    }
    tiers.push([price, n]);
    left -= n;
    money -= n * price;
  }
  return tiers;
}

export interface Offer {
  seat: number;
  /** What the company does. */
  side: Side;
  good: number;
  n: number;
  /** The worst price in cents that it takes for any unit. */
  limit: number | null;
}
/** How many units would change hands right now, for how much, and how many of them at which price. Nothing moves. */
export function dealNow(here: Here, { seat, side, good, n, limit }: Offer): { n: number; cash: number; parts: PriceTier[] } {
  const { cash: has, cashHeld } = here.state.accounts[seat];
  const parts: PriceTier[] = [];
  let done = 0,
    cash = 0;
  for (const [price, qty] of tiersNow(here, good, side === 'sell' ? 'buy' : 'sell')) {
    if (limit !== null && (side === 'sell' ? price < limit : price > limit)) break;
    let units = Math.min(n - done, qty);
    if (side === 'buy') units = Math.min(units, Math.floor((has - cashHeld - cash) / price));
    if (units <= 0) break;
    done += units;
    cash += units * price;
    parts.push([price, units]);
  }
  return { n: done, cash, parts };
}
/**
 * Somebody stands in the colony with goods, or with empty hands. Each unit has the price that counts at that moment, and
 * money and goods change hands together or not at all.
 */
export function trade(here: Here, offer: Offer): { n: number; cash: number } {
  const { town } = here;
  const { seat, side, good } = offer;
  const { n, cash } = dealNow(here, offer);
  const [from, to] = side === 'sell' ? [town.account, seat] : [seat, town.account];
  if (!n || !pay(here, from, to, cash)) return { n: 0, cash: 0 };
  if (side === 'sell') {
    // Carry a weighted acquisition cost for the electronics line. A posted
    // order or a wash on a different market cannot change the cost of stock.
    const costs = town.electronics?.costs;
    if (costs && costs[good] !== undefined) {
      const old = stockOf(here, good);
      costs[good] = Math.round((old * costs[good] + cash) / (old + n));
    }
    takeIn(here, good, n);
  } else giveOut(here, good, n);
  const mine = town.dealings[seat];
  if (mine) {
    mine[side === 'sell' ? 'sold' : 'bought'][good] += n;
    mine[side === 'sell' ? 'earned' : 'paid'] += cash;
  }
  const { deals } = here.state.accounts[town.account];
  if (deals) deals[side === 'sell' ? 'bought' : 'sold'][good] += n;
  recordVolume(here.state, side === 'sell' ? 'colonyBuys' : 'colonySells', good, n);
  town.now.units[good] = (town.now.units[good] ?? 0) + n;
  return { n, cash };
}

/** Whether the colony takes people yet. */
export const takesPeople = (tick: number) => tick >= FARE.opens * MINUTE;
/** The base fare for somebody who comes after `ahead` others, in cents. `money` is what it can spend on people. */
export function fareAfter(here: Here, ahead: number, money = purse(here)): number {
  const { tick } = here.state;
  const { plan, learned, people, homes, strength } = here.town;
  if (!plan || !takesPeople(tick)) return 0;
  const fare = 100 * fareNow({ minute: tick / MINUTE, people, homes, coming: plan.coming, learned, strength: strength / WHOLE, cash: money / 100 }, ahead);
  return Math.round(Math.max(Math.min(plan.person, fare), fare * FARE.least));
}
/** The same for the next people, in groups of about the same price. */
export function faresNow(here: Here, most = 40): PriceTier[] {
  const tiers: PriceTier[] = [];
  const money = purse(here);
  let left = money;
  for (let i = 0; i < most; i++) {
    // Whole credits are enough to read.
    const base = Math.floor(fareAfter(here, i, money) / 100) * 100;
    if (base <= 0 || base > left) break;
    left -= base;
    const last = tiers.at(-1);
    if (last && last[0] - base < Math.max(100, last[0] * 0.08)) last[1]++;
    else tiers.push([base, 1]);
  }
  return tiers;
}
export const shortOf = (tick: number, town: Town) => Math.max(0, wantedBy(tick) - town.people);
