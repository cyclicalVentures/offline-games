import { GOODS, GOOD_INFO, RECIPES, comingTo, distance, expand, freeAt, quote, stockInReach, usedDepot, type Command, type FabGood, type Good, type Stock } from '../../../shared';
import { build } from '../factory';
import { designOf, fit, shipAfter } from '../growth';
import { CHOICES, billOf, bundle, optionBy, planOf } from './design';
import type { Facts } from './facts';
import type { Trial } from './mind';
import { earns, goOn, model, outlook } from './plan';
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
/** Things that it thinks through in one look. A phone has little time for it. */
const TURNS = 2;
/** It saves up this many seconds for something better instead of taking what it can have now. */
const SAVES_UP = 150;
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

/** Thinks a little further about its next rooms, and decides once it has thought about all that it could have. */
export function invest(s: ColonySurvey, facts: Facts, program: Program) {
  const { mind, view, done, ship } = s;
  const { colony } = mind;
  const open = colony.chosen.filter((n) => !done.has(n));
  if (open.length) {
    colony.trial = null;
    colony.look = 0;
    if (view.tick - colony.since < PATIENCE || Object.keys(ship.ghosts).length) return;
    for (const n of open) colony.later[n] = view.tick + LATER;
    colony.chosen = colony.chosen.filter((n) => done.has(n));
    return;
  }
  if (facts.left < BUILDS + 60) return;
  const { trial } = colony;
  if (trial) {
    const m = modelOf(s, facts, program, trial);
    trial.outlook = goOn(m, colony.pace, trial.outlook, TURNS);
    if (!trial.outlook.over) return;
    const brings = earns(m, trial.outlook);
    colony.trial = null;
    if (trial.names) colony.yard[trial.names.join('+')] = (brings - colony.now) * SURE * Math.max(0, facts.left - BUILDS - waits(colony.pace, facts, trial.cash)) - trial.price;
    else {
      colony.now = brings;
      colony.pace = colony.pace * (1 - LEARNS) + brings * LEARNS;
    }
    return;
  }
  // First what the ship earns as it is.
  if (!colony.look) {
    colony.yard = {};
    colony.look = 1;
    return begin(s, facts, program, { names: null, cash: 0, price: 0 });
  }
  while (colony.look <= CHOICES.length) {
    const names = CHOICES[colony.look++ - 1];
    if (names.some((n) => done.has(n))) continue;
    const costs = costsOf(s, facts, program, names);
    // What it cannot have before long is no work.
    if (!costs || waits(colony.pace, facts, costs.cash) > SAVES_UP) continue;
    if (!names.some((n) => GUARDS.has(n))) return begin(s, facts, program, { names: [...names], ...costs });
    // Guns and shields earn nothing. They save a part of what the ship is worth, once somebody has shown that it needs them.
    const shot = Object.values(mind.feuds).some((tick) => view.tick - tick < WARY);
    if (shot) colony.yard[names.join('+')] = SAVES * GOODS.reduce((n, g) => n + (billOf(designOf(ship))[g] ?? 0) * program.worth[g], 0) - costs.price;
  }
  colony.look = 0;
  const worth = (names: readonly string[]) => colony.yard[names.join('+')] ?? -Infinity;
  const best = CHOICES.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  const costs = worth(best) >= LEAST ? costsOf(s, facts, program, best) : null;
  // If it has to save up for the best one, it does that and thinks about all of it again.
  if (!costs || costs.cash > facts.cash) return;
  colony.chosen.push(...bundle(best, done));
  colony.since = view.tick;
  colony.site = facts.stations.reduce((a, b, i) => (distance(b.x, b.y, ship.x, ship.y) < distance(facts.stations[a].x, facts.stations[a].y, ship.x, ship.y) ? i : a), 0);
}
/** Seconds until it has earned what is missing for something. */
const waits = (pace: number, { cash }: Facts, price: number) => Math.max(0, price - cash) / Math.max(pace, 100);
function begin(s: ColonySurvey, facts: Facts, program: Program, trial: Omit<Trial, 'outlook'>) {
  s.mind.colony.trial = { ...trial, outlook: outlook(modelOf(s, facts, program, trial), AHEAD) };
}
/** What these rooms and all that they need cost, or null when it cannot have them now. */
function costsOf(s: ColonySurvey, facts: Facts, program: Program, wanted: readonly string[]) {
  const { chosen, later } = s.mind.colony;
  const names = bundle(wanted, s.done);
  if (names.some((n) => (later[n] ?? 0) > s.view.tick)) return null;
  const plan = planOf([...chosen, ...names]);
  return priceOf(billOf(plan.slice(-names.length).flatMap(({ modules }) => modules)), s, facts, program);
}
/** Its facts, but with the ship that it thinks about, and nothing aboard. */
function modelOf({ mind, ship, done }: ColonySurvey, facts: Facts, program: Program, { names, cash }: Omit<Trial, 'outlook'>) {
  if (!names) return model({ ...facts, ship: craftOf(designOf(ship), 0, facts.ship.size, facts.ship) }, program);
  const now = planOf(mind.colony.chosen);
  // Whatever stands on this ship and is in no plan stays where it is.
  const extra = fit(designOf(ship), now, mind.scrapped).design.filter((m) => !shipAfter(now).some((p) => p.type === m.type && p.x === m.x && p.y === m.y));
  const grown = craftOf([...shipAfter(planOf([...mind.colony.chosen, ...bundle(names, done)])), ...extra], 0, 0, facts.ship);
  return model({ ...facts, cash: Math.max(0, facts.cash - cash), ship: { ...grown, slots: grown.size } });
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
