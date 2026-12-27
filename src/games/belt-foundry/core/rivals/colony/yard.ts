import { GOODS, GOOD_INFO, RECIPES, comingTo, distance, expand, freeAt, quote, stockInReach, usedDepot, type Command, type FabGood, type Good, type Stock } from '../../../shared';
import { build } from '../factory';
import { designOf, fit, shipAfter } from '../growth';
import { CHOICES, billOf, bundle, optionBy, planOf } from './design';
import type { Facts } from './facts';
import { model, rate } from './plan';
import type { Program } from './program';
import { craftOf } from './read';
import type { ColonySurvey } from './survey';

/**
 * Which rooms it builds next, and how it gets the parts. It plans the next minutes with the ship it has and with the ship it
 * would have, and takes the rooms only if what that earns more until the end pays for everything in them. Near the end nothing
 * does, and it stops building. What it lacks for them it buys, all of it for one station, and there the ship is fitted out.
 */

/** Share of the difference that it reckons with. A market takes less and less of the same, and others want it too. */
const SURE = 0.6;
/** Seconds ahead for which it thinks through what a ship would do. */
const AHEAD = 900;
/** Seconds until the parts are there, the rooms stand, and all is of use. */
const BUILDS = 110;
/** How much of what it finds out about the worth of a second counts at once. */
const LEARNS = 0.25;
/** What it has to be worth at least, in cents. */
const LEAST = 3000;
/** It pays at most this much of the usual value for a part. */
const DEAR = 2.2;
/** Without everything for the next rooms after this many ticks it gives them up, and thinks of them again so much later. */
const PATIENCE = 2400;
const LATER = 3000;
/** Rooms for a fight, for how long it is wary after one, and the share of its ship that they save. */
const GUARDS: ReadonlySet<string> = new Set(['a gun', 'a shield']);
const WARY = 6000;
const SAVES = 0.25;
/** Parts that are on no list of offers count this much, if its own machines can make them. */
const MADE_HERE = 1.7;

/** What a list of parts costs: cents to pay, and with those it has already at what they would bring. Null if some cannot be had. */
function priceOf(bill: Stock, { view, stock }: ColonySurvey, facts: Facts, { worth }: Program): { cash: number; price: number } | null {
  let cash = 0,
    price = 0;
  const top = Math.max(0, ...facts.ship.fabs);
  for (const good of GOODS) {
    const n = bill[good] ?? 0;
    if (!n) continue;
    const lying = facts.stations.reduce((sum, { lying }) => sum + (lying[good] ?? 0), 0);
    const has = Math.min(n, stock[good] + lying);
    price += has * worth[good];
    if (has === n) continue;
    const q = quote(view.market[good], 'buy', 0, n - has, { limit: GOOD_INFO[good].reference * DEAR });
    cash += q.cash;
    if (!q.left) continue;
    const made = Object.keys(expand({ [good]: q.left }).batches) as FabGood[];
    if (!made.length || made.some((g) => RECIPES[g].tier > top)) return null;
    price += q.left * GOOD_INFO[good].reference * MADE_HERE;
  }
  return { cash, price: price + cash };
}

/** Looks at one more room, and decides once it has looked at all of them. */
export function invest(s: ColonySurvey, facts: Facts, program: Program) {
  const { mind, view, done, ship } = s;
  const { colony } = mind;
  const open = colony.chosen.filter((n) => !done.has(n));
  if (open.length) {
    if (view.tick - colony.since < PATIENCE || Object.keys(ship.ghosts).length) return;
    for (const n of open) colony.later[n] = view.tick + LATER;
    colony.chosen = colony.chosen.filter((n) => done.has(n));
    return;
  }
  const list = CHOICES.filter((names) => names.every((n) => !done.has(n) && !((colony.later[n] ?? 0) > view.tick)));
  if (!list.length || facts.left < BUILDS + 60) return;
  // One that it has to think about at a time. What it cannot have now anyway is no work.
  while (colony.look < list.length) {
    const names = list[colony.look++];
    const worth = worthOf(s, facts, program, names);
    if (worth === null) continue;
    colony.yard[names.join('+')] = worth;
    return;
  }
  colony.look = 0;
  const worth = (names: readonly string[]) => colony.yard[names.join('+')] ?? -1;
  const best = list.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  const pays = worth(best) >= LEAST;
  colony.yard = {};
  if (!pays) return;
  colony.chosen.push(...bundle(best, done));
  colony.since = view.tick;
  colony.site = facts.stations.reduce((a, b, i) => (distance(b.x, b.y, ship.x, ship.y) < distance(facts.stations[a].x, facts.stations[a].y, ship.x, ship.y) ? i : a), 0);
}
/** What a room earns until the end beyond what it costs, in cents. Both ships are looked at in the same moment, for a second is not always worth the same. */
function worthOf(s: ColonySurvey, facts: Facts, program: Program, wanted: readonly string[]): number | null {
  const { mind, ship, done, view } = s;
  const names = bundle(wanted, done);
  if (names.some((n) => (mind.colony.later[n] ?? 0) > view.tick)) return null;
  const plan = planOf([...mind.colony.chosen, ...names]);
  const costs = priceOf(billOf(plan.slice(-names.length).flatMap(({ modules }) => modules)), s, facts, program);
  if (!costs || costs.cash > facts.cash) return null;
  // Guns and shields earn nothing. They save a part of what the ship is worth, once somebody has shown that it needs them.
  if (wanted.some((n) => GUARDS.has(n))) {
    const shot = Object.values(mind.feuds).some((tick) => view.tick - tick < WARY);
    return shot ? SAVES * GOODS.reduce((n, g) => n + (billOf(designOf(ship))[g] ?? 0) * program.worth[g], 0) - costs.price : null;
  }
  // Whatever stands on this ship and is in no plan stays where it is.
  const extra = fit(designOf(ship), planOf(mind.colony.chosen), mind.scrapped).design.filter((m) => !shipAfter(planOf(mind.colony.chosen)).some((p) => p.type === m.type && p.x === m.x && p.y === m.y));
  const grown = craftOf([...shipAfter(plan), ...extra], facts.ship.load, facts.ship.slots, facts.ship);
  const now = rate(model({ ...facts, ship: craftOf(designOf(ship), facts.ship.load, facts.ship.slots, facts.ship) }, program), mind.colony.pace, AHEAD);
  mind.colony.pace = mind.colony.pace * (1 - LEARNS) + now * LEARNS;
  const then = rate(model({ ...facts, cash: facts.cash - costs.cash, ship: { ...grown, slots: facts.ship.slots + grown.size - facts.ship.size } }), mind.colony.pace, AHEAD);
  return (then - now) * SURE * Math.max(0, facts.left - BUILDS) - costs.price;
}

/** Parts for the next rooms that are neither aboard nor at the station where it wants to have them built. */
function lacking({ view, mind, steps, ship }: ColonySurvey): Stock {
  const { site } = mind.colony;
  const lack: Stock = {};
  const lying = freeAt(view, site);
  const free = (g: Good) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) + (lying[g] ?? 0);
  const bill = steps.filter(({ step }) => step.modules.length).reduce((sum, { bill }) => (GOODS.forEach((g) => bill[g] && (sum[g] = (sum[g] ?? 0) + bill[g]!)), sum), {} as Stock);
  for (const g of GOODS) if ((bill[g] ?? 0) > free(g)) lack[g] = bill[g]! - free(g);
  return lack;
}
export const isReady = (s: ColonySurvey) => s.steps.some(({ step }) => step.modules.length) && !Object.keys(lacking(s)).length;

/** Buys what is missing for the next rooms, the dearest goods first. */
export function shop(s: ColonySurvey): Command[] {
  const { view, mind } = s;
  const { site } = mind.colony;
  const lack = lacking(s);
  const coming = comingTo(view, site);
  let cash = view.me.cash - view.me.cashHeld;
  // Nothing can be bought that has no place to lie.
  let room = view.me.depot.capacity - usedDepot(view.me.depot);
  const list: { command: Command; cash: number }[] = [];
  for (const good of Object.keys(lack) as Good[]) {
    const n = Math.min(lack[good]! - (coming[good] ?? 0), room);
    if (n <= 0) continue;
    const q = quote(view.market[good], 'buy', site, n, { limit: GOOD_INFO[good].reference * DEAR, maxSpend: cash });
    if (!q.filled) continue;
    cash -= q.cash;
    room -= q.filled;
    list.push({ command: { type: 'placeOrder', kind: 'market', side: 'buy', good, station: site, qty: q.filled, limit: null, stop: null, maxSpend: Math.ceil(q.cash * 1.05) }, cash: q.cash });
  }
  return list.sort((a, b) => b.cash - a.cash).map(({ command }) => command);
}
/** Lays out the next rooms as soon as its bots can get to everything for them. */
export const raise = (s: ColonySurvey): Command[] =>
  build({ ...s, ship: { ...s.ship, cargo: { ...s.ship.cargo, stock: stockInReach(s.view, s.id), held: {} } } });
export const chosenSteps = (names: readonly string[]) => names.map((name) => optionBy(name)!).filter(Boolean);
