import { clamp, wantedBy, type PriceTier } from '../../../shared';
import type { Book } from '../../state';
import type { Town } from '../town-state';
import { cashOf, giveOut, pay, stockOf, takeIn, type Here } from './accounts';
import { fareNow } from './model';
import { FARE, FOOD, MINUTE, NEEDS, PLAN, WATER, WHOLE, usual } from './numbers';

/**
 * What a good costs at the exchanges, in cents, as far as the colony believes it. Half of it is what the good usually
 * costs, so that nobody can push the colony's price far with an order that is only there to be seen.
 */
export function costNow(book: Book | undefined, good: number): number {
  const real = book?.asks[0]?.limit ?? book?.last?.price ?? usual(good);
  return Math.round((usual(good) * (1 + clamp(real / usual(good), 0.6, 1.8))) / 2);
}

const priceOf = (town: Town, good: number, usually: number) => town.plan?.offers.find((o) => o.good === good)?.base ?? usually;
/** Money that is kept back for food and water, in cents. */
export const reserve = ({ people, ...town }: Town) =>
  Math.ceil(PLAN.reserve * people * (NEEDS.food * priceOf({ people, ...town }, FOOD, usual(FOOD)) + NEEDS.water * priceOf({ people, ...town }, WATER, usual(WATER))) * 1.3);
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

/**
 * Somebody stands in the colony with goods, or with empty hands. Each unit has the price that counts at that moment, and
 * money and goods change hands together or not at all.
 */
export function trade(here: Here, { seat, side, good, n, limit }: { seat: number; side: 'buy' | 'sell'; good: number; n: number; limit: number | null }) {
  const { town, state } = here;
  let done = 0,
    cash = 0;
  for (const [price, qty] of tiersNow(here, good, side === 'sell' ? 'buy' : 'sell')) {
    if (limit !== null && (side === 'sell' ? price < limit : price > limit)) break;
    let units = Math.min(n - done, qty);
    if (side === 'buy') units = Math.min(units, Math.floor((state.accounts[seat].cash - state.accounts[seat].cashHeld - cash) / price));
    if (units <= 0) break;
    done += units;
    cash += units * price;
    if (done === n) break;
  }
  if (!done) return { n: 0, cash: 0 };
  const [from, to] = side === 'sell' ? [town.account, seat] : [seat, town.account];
  if (!pay(here, from, to, cash)) return { n: 0, cash: 0 };
  if (side === 'sell') takeIn(here, good, done);
  else giveOut(here, good, done);
  const mine = town.dealings[seat];
  if (mine) {
    mine[side === 'sell' ? 'sold' : 'bought'][good] += done;
    mine[side === 'sell' ? 'earned' : 'paid'] += cash;
  }
  town.now.units[good] = (town.now.units[good] ?? 0) + done;
  return { n: done, cash };
}

/** Whether the colony takes people yet. */
export const takesPeople = (tick: number) => tick >= FARE.opens * MINUTE;
/** The base fare for somebody who comes after `ahead` others, in cents. */
export function fareAfter(here: Here, ahead: number): number {
  const { tick } = here.state;
  const { plan, learned, people, homes, strength } = here.town;
  if (!plan || !takesPeople(tick)) return 0;
  const fare = fareNow({ minute: tick / MINUTE, people, homes, coming: plan.coming, learned, strength: strength / WHOLE, cash: purse(here) / 100 }, ahead);
  // Never less than a little, but also never more than would leave everybody else without food.
  return Math.max(Math.round(Math.min(plan.person, fare * 100)), Math.min(Math.round(learned.fare * FARE.least), purse(here)));
}
/** The same for the next people, in groups of about the same price. */
export function faresNow(here: Here, most = 40): PriceTier[] {
  const tiers: PriceTier[] = [];
  let money = purse(here);
  for (let i = 0; i < most; i++) {
    // Whole credits are enough to read.
    const base = Math.floor(fareAfter(here, i) / 100) * 100;
    if (base <= 0 || base > money) break;
    money -= base;
    const last = tiers.at(-1);
    if (last && last[0] - base < Math.max(100, last[0] * 0.08)) last[1]++;
    else tiers.push([base, 1]);
  }
  return tiers;
}
export const shortOf = (tick: number, town: Town) => Math.max(0, wantedBy(tick) - town.people);
