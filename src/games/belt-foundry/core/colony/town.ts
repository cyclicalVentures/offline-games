import { FULL, GOODS, fareOf, freeAutomation, wantedBy, type ColonyQuotes, type Good, type PriceTier, type Stock, type TownView } from '../../shared';
import { bag, toStock } from '../bag';
import type { Account, State } from '../state';
import { cashOf, pay, stockOf, type Here } from './economy/accounts';
import { farmsRun, grow, moveIn, workers } from './economy/growth';
import { fareNow, type Outlook } from './economy/model';
import { EXPORTS, FARM, HOME, IMPORTS, MINUTE, OPENING, PLAN, WHOLE, type Bill } from './economy/numbers';
import { costNow, fareAfter, faresNow, purse, tiersNow, trade, type Offer } from './economy/offers';
import { NIU, openElectronics, planElectronics, runElectronics, shipElectronics } from './economy/neural';
import { mostIn, planFrom, useIn } from './economy/plan';
import { KEPT, learn, newLearned, newMinute } from './economy/response';
import { settle } from './economy/settle';
import { ESSENTIAL, SUPPLY, scarceOf, watch } from './economy/supply';
import type { Arrival, ColonyState, Dealings } from './state';
import type { Town } from './town-state';

/**
 * The colony as a buyer, a seller and a place that grows. This file belongs to the economy lane, with everything in
 * `economy/`. Money and goods only move through `economy/accounts.ts`.
 */

/** Before the first tick. `account` is the colony's own account, empty but for its money. Whatever is put into it here counts as there from the start. */
export function startTown(state: State, account: Account, index: number): Town {
  bag(OPENING.stock).forEach((n, good) => (account.stock[account.stock.length - 1][good] += n));
  return {
    // Nobody needs an NIU where automation is free, so the colony does not start that line.
    ...(!state.practice && !freeAutomation() && { electronics: openElectronics(state, account) }),
    account: index,
    homes: OPENING.homes,
    farms: OPENING.farms,
    // The first flight is a lesson about bringing the first people.
    people: state.practice ? 0 : OPENING.people,
    strength: WHOLE,
    owed: { food: 0, water: 0, grown: 0, farmWater: 0 },
    felt: { food: [0, 0], water: [0, 0] },
    sites: [],
    work: EXPORTS.map(() => null),
    made: EXPORTS.map(() => 0),
    before: EXPORTS.map(() => 0),
    lately: EXPORTS.map(() => 0),
    plan: null,
    learned: newLearned(),
    minutes: [],
    now: newMinute(),
    dealings: state.corps.map(() => ({ sold: bag(), earned: 0, bought: bag(), paid: 0 })),
    fares: state.corps.map(() => 0),
  };
}

const hereOf = (state: State, { town, station }: ColonyState): Here => ({ state, town, station });

/** Once a tick, after everybody and everything has moved, been paid for and handed over. */
export function runTown(state: State, colony: ColonyState) {
  const { town } = colony;
  const here = hereOf(state, colony);
  const busy = town.electronics && town.work.some((n) => n !== null);
  grow(here);
  if (town.electronics && !busy) runElectronics(here, town.electronics);
  if (state.tick % MINUTE === 0) turnMinute(here);
  if (!town.plan || state.tick % PLAN.every === 0) replan(state, colony, here);
  if (town.electronics) shipElectronics(state, here, town.electronics);
}

function turnMinute(here: Here) {
  const { town } = here;
  town.now.fare = fareAfter(here, 0);
  for (const { good, side, base } of town.plan?.offers ?? []) {
    const [first] = tiersNow(here, good, side);
    if (first) town.now.parts[good] = Math.round((first[0] * 1000) / base);
  }
  town.minutes.push(town.now);
  if (town.minutes.length > KEPT) town.minutes.shift();
  town.now = newMinute();
  town.lately = town.made.map((n, i) => n - town.before[i]);
  town.before = [...town.made];
  learn(town);
}

/** People who are aboard a ship or on their way to or from one. Everybody can count who has left the exchanges. */
const comingIn = ({ people }: ColonyState) => {
  let n = 0;
  for (const { owner, at } of people.list) if (owner !== null && at.on !== 'colony' && at.on !== 'dead') n++;
  return n;
};
/**
 * Units that bots are carrying in or are about to, from ships that lie there and hold them. Anybody else with water aboard may go anywhere,
 * so that does not count. They are not taken off what it bids for: `dealLeft` already does that for the bots.
 */
function broughtIn(state: State, { station, town }: ColonyState, good: number): number {
  const bid = town.plan?.offers.find((o) => o.good === good && o.side === 'buy')?.tiers[0]?.[0] ?? 0;
  let n = 0;
  for (const corp of state.corps)
    for (const t of corp.transfers) {
      if (t.deal?.side !== 'sell' || t.station !== station || (t.deal.limit ?? 0) > bid) continue;
      n += t.left[good];
      for (const bot of corp.bots) if (bot.job?.transfer === t.id && bot.good === good) n += bot.n;
    }
  return n;
}
/** Looks at food and water before it plans, once each time, and writes down how urgent they are. */
function followSupply(state: State, colony: ColonyState, outlook: Outlook) {
  const { town } = colony;
  outlook.makes = !!town.plan?.makes[0] || town.work[0] !== null;
  town.supply = Object.fromEntries(
    ESSENTIAL.map((good) => {
      const had = town.dealings.reduce((n, d) => n + d.sold[good], 0);
      const look = { stock: outlook.stock[good], use: useIn(outlook, good), inbound: broughtIn(state, colony, good), had, base: outlook.base[good], most: mostIn(outlook, good) };
      // An older save knows nothing yet about what came before.
      const old = town.supply?.[good] ?? { ...scarceOf(town, good), had, base: look.base };
      return [good, watch(old, look, PLAN.every / MINUTE)];
    }),
  );
  outlook.scarce = town.supply;
}
function replan(state: State, colony: ColonyState, here: Here) {
  const { town } = colony;
  const account = state.accounts[town.account];
  const coming = comingIn(colony);
  const minute = state.tick / MINUTE;
  const outlook: Outlook = {
    minute,
    cash: cashOf(here) / 100,
    stock: account.stock[colony.station],
    people: town.people,
    strength: town.strength / WHOLE,
    workers: workers(town),
    homes: town.homes + town.sites.filter((s) => s.what === 'homes').length,
    farms: town.farms + town.sites.filter((s) => s.what === 'farm').length,
    coming,
    learned: town.learned,
    base: GOODS.map((_, g) => costNow(state.books[g], g)),
    // Most people arrive in good health and a fair mood.
    fare: fareNow({ minute: Math.max(minute, 10), people: town.people, homes: town.homes, coming, learned: town.learned, cash: purse(here) / 100, strength: town.strength / WHOLE }) * 1.35,
  };
  if (SUPPLY.holds) followSupply(state, colony, outlook);
  const plan = planFrom(outlook, state.tick);
  if (plan) {
    town.plan = plan;
    if (town.electronics) planElectronics(here, town.electronics, plan, outlook.base);
  } else if (town.plan) {
    // The old one stays for a while. After that it buys and builds nothing until it knows better, and goes on eating.
    town.plan.failed++;
    if (state.tick - town.plan.tick > PLAN.stale) town.plan = { ...town.plan, offers: [], homes: 0, farms: 0, makes: EXPORTS.map(() => false) };
  }
}

/**
 * Pays for those who arrived in this tick, all of them together: the order of the list never matters. Returns the base fare
 * for each of them, in the same order, or null for somebody the colony does not take. Those go back to their ship. The
 * money has changed hands when this returns. It is called at most once a tick, and only with somebody in the list.
 */
export function settleArrivals(state: State, colony: ColonyState, arrivals: readonly Arrival[]): (number | null)[] {
  const { town } = colony;
  const here = hereOf(state, colony);
  const bases = settle(arrivals, (ahead) => fareAfter(here, ahead), purse(here));
  arrivals.forEach(({ seat, health, happiness }, i) => {
    const base = bases[i];
    if (base === null) return;
    const cents = fareOf(base, health, happiness);
    if (!pay(here, town.account, seat, cents)) throw Error('The colony promised more than it has.');
    town.fares[seat] += cents;
    town.now.people++;
    moveIn(town, Math.round((health * WHOLE) / FULL));
    if (town.plan) town.plan.coming = Math.max(0, town.plan.coming - 1);
  });
  return bases;
}

/**
 * A bot stands in the colony with `n` units to sell, or with empty hands to buy up to `n`. Returns how many units changed
 * hands and for how many cents, 0 for none. The money and the colony's own goods have moved when this returns. The
 * caller moves what the company has. Each call goes by the prices of that moment.
 */
export function tradeAtColony(
  state: State,
  colony: ColonyState,
  deal: Offer,
): { n: number; cash: number } {
  return trade(hereOf(state, colony), deal);
}

/** For the results. */
export const dealingsOf = (_: State, { town }: ColonyState, seat: number): Dealings => town.dealings[seat];

/**
 * All that the prices of a moment come from. Whatever else they should depend on one day has to be in this list too. Plans are
 * replaced and never changed, but for the people in `coming`.
 */
const basisOf = (here: Here): unknown[] => {
  const { plan, learned, people, homes, strength } = here.town;
  return [here.state.tick, plan, plan?.coming, learned.fare, people, homes, strength, cashOf(here), ...(plan?.offers ?? []).map((o) => stockOf(here, o.good))];
};
/** The last prices of each colony. Everybody who looks in the same moment sees the same ones, so they are worked out once. */
const quoted = new WeakMap<Town, { basis: unknown[]; quotes: ColonyQuotes }>();
/** Prices for everything, as anybody could have them right now. Nobody may change what this returns. */
export function quotesOf(state: State, colony: ColonyState): ColonyQuotes {
  const here = hereOf(state, colony);
  const basis = basisOf(here);
  const last = quoted.get(colony.town);
  if (last && last.basis.length === basis.length && last.basis.every((v, i) => v === basis[i])) return last.quotes;
  const quotes = quotesNow(here);
  quoted.set(colony.town, { basis, quotes });
  return quotes;
}
function quotesNow(here: Here): ColonyQuotes {
  const { state, town } = here;
  const list = (goods: readonly number[], side: 'buy' | 'sell') =>
    Object.fromEntries(goods.flatMap((g) => {
      const tiers = tiersNow(here, g, side);
      return tiers.length ? [[GOODS[g], tiers] as [Good, PriceTier[]]] : [];
    }));
  const made = town.plan?.tick ?? 0;
  return {
    bids: list(IMPORTS, 'buy'),
    asks: list([...EXPORTS.map((e) => e.good), NIU], 'sell'),
    fares: faresNow(here),
    made,
    next: state.tick - (state.tick % PLAN.every) + PLAN.every,
  };
}
/** What everybody sees of it. */
export function townView(state: State, colony: ColonyState): TownView {
  const { town, station } = colony;
  const here = hereOf(state, colony);
  const account = state.accounts[town.account];
  const { plan } = town;
  /** What the next one needs, and how much of that lies there. */
  const works = (what: 'homes' | 'farm', bill: Bill) => {
    const done: Stock = {},
      missing: Stock = {};
    for (const [g, n] of bill) {
      const has = Math.min(n, stockOf(here, g));
      if (has) done[GOODS[g]] = has;
      if (has < n) missing[GOODS[g]] = n - has;
    }
    return { what, done, missing };
  };
  return {
    population: town.people,
    healthy: workers(town),
    wanted: Math.floor(wantedBy(state.tick)),
    brought: Object.fromEntries(colony.people.tallies.map((t, seat) => [seat, t.delivered])),
    homes: town.homes,
    cash: account.cash,
    stock: toStock(account.stock[station]),
    farms: { built: town.farms, working: farmsRun(here) ? town.farms : 0 },
    works: [
      ...town.sites.map(({ what }) => ({ what, done: Object.fromEntries((what === 'homes' ? HOME : FARM.bill).map(([g, n]) => [GOODS[g], n])) as Stock, missing: {} })),
      ...(plan?.homes ? [works('homes', HOME)] : []),
      ...(plan?.farms ? [works('farm', FARM.bill)] : []),
    ],
    makes: Object.fromEntries([...EXPORTS, { good: NIU }].flatMap(({ good }, i) => (town.lately[i] ? [[GOODS[good], town.lately[i]]] : []))),
    short: IMPORTS.filter((g) => !stockOf(here, g) && plan?.offers.some((o) => o.good === g && o.tiers.length)).map((g) => GOODS[g]),
    quotes: quotesOf(state, colony),
  };
}
