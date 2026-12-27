import { GOODS, GOOD_INFO, RECIPES, addStock, comingTo, distance, expand, freeAt, quote, stockInReach, units, usedDepot, type Command, type FabGood, type Good, type Stock } from '../../../shared';
import { build } from '../factory';
import { designOf } from '../growth';
import { CHOICES, billOf, bundle, optionBy, planOf, shipOf } from './design';
import type { Facts } from './facts';
import type { Trial } from './mind';
import { earns, goOn, model, outlook } from './plan';
import { proceeds } from './prices';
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
/** It saves up or makes parts for this many seconds at most. */
const SAVES_UP = 480;
/** Seconds until all is carried to its place and of use, once the parts are there, and some more for each room. */
const BUILDS = 60;
const EACH = 6;
/** How much of what it finds out about the worth of a second counts at once. */
const LEARNS = 0.25;
/** What it has to be worth at least, in cents. */
const LEAST = 3000;
/** It pays at most this much of the usual value for a part, and less for one that its own machines make, unless only a few are missing. */
const DEAR = 3;
const DEAR_OWN = 1.4;
const FEW = 12;
/** Share of the time that its machines really run. */
const RUNS = 0.6;
/** Without everything for the next rooms after this many ticks it gives them up, and thinks of them again so much later. */
const PATIENCE = 4800;
const LATER = 3000;
/** Rooms that were begun and still lack something after so many ticks are given up as well. */
const HOPELESS = 6000;
/** Rooms for a fight, for how long it is wary after one, and the share of its ship that they save. */
const GUARDS: ReadonlySet<string> = new Set(['a gun', 'a shield']);
const WARY = 6000;
const SAVES = 0.25;
/** Cents that stay for food and water once it has beds. */
const MEALS = 6000;

const recipeOf = (good: Good) => (RECIPES as Partial<Record<Good, (typeof RECIPES)[FabGood]>>)[good];
const limitOf = (good: Good, n: number, fabs: readonly number[]) => Math.ceil(GOOD_INFO[good].reference * (n > FEW && (recipeOf(good)?.tier ?? 9) <= Math.max(0, ...fabs) ? DEAR_OWN : DEAR));

/** Cents for so many units if it sold them instead. Nobody pays the first price for all of them. */
const brings = ({ bids }: Facts, good: Good, n: number) => proceeds(bids[good], good, 0, n);

/**
 * What a list of parts costs: cents to pay, cents with everything that it has already or digs for it at what that would bring,
 * and the seconds until all of it is there. Whatever is not on offer it makes itself. Null if some cannot be had.
 */
function priceOf(bill: Stock, { view, stock }: ColonySurvey, facts: Facts): { cash: number; price: number; wait: number } | null {
  let cash = 0,
    price = 0;
  const { fabs, cuts, carries } = facts.ship;
  const make: Stock = {};
  for (const good of GOODS) {
    const n = bill[good] ?? 0;
    if (!n) continue;
    const lying = facts.stations.reduce((sum, { lying }) => sum + (lying[good] ?? 0), 0);
    const has = Math.min(n, stock[good] + lying);
    price += brings(facts, good, has);
    if (has === n) continue;
    const q = quote(view.market[good], 'buy', 0, n - has, { limit: limitOf(good, n - has, fabs) });
    cash += q.cash;
    if (!q.left) continue;
    if (!recipeOf(good)) return null;
    make[good] = q.left;
  }
  const { raw, batches, machineSeconds } = expand(make);
  if ((Object.keys(batches) as FabGood[]).some((g) => RECIPES[g].tier > Math.max(0, ...fabs))) return null;
  let digs = 0;
  for (const [g, n] of Object.entries(raw) as [Good, number][]) {
    price += brings(facts, g, n);
    digs += Math.max(0, n - stock[g]);
  }
  const wait = machineSeconds ? Math.max(machineSeconds / (fabs.length * RUNS), digs / Math.max(0.1, Math.min(cuts, carries))) : 0;
  return { cash, price: price + cash, wait };
}

/** Thinks a little further about its next rooms, and decides once it has thought about all that it could have. */
export function invest(s: ColonySurvey, facts: Facts, program: Program) {
  const { mind, view, done, ship } = s;
  const { colony } = mind;
  const open = colony.chosen.filter((n) => !done.has(n));
  if (open.length) {
    colony.trial = null;
    colony.look = 0;
    // It gets as much time again for each step.
    if (open.length < colony.open) colony.since = view.tick;
    colony.open = open.length;
    if (view.tick - colony.since < PATIENCE || Object.keys(ship.ghosts).length) return;
    for (const n of open) colony.later[n] = view.tick + LATER;
    colony.chosen = colony.chosen.filter((n) => done.has(n));
    return;
  }
  colony.open = 0;
  if (facts.left < BUILDS + 60) return;
  const { trial } = colony;
  if (trial) {
    const m = modelOf(s, facts, program, trial);
    trial.outlook = goOn(m, colony.pace, trial.outlook, TURNS);
    if (!trial.outlook.over) return;
    const gets = earns(m, trial.outlook);
    colony.trial = null;
    if (trial.names) colony.yard[trial.names.join('+')] = (gets - colony.now) * SURE * Math.max(0, facts.left - trial.wait) - trial.price;
    else {
      colony.now = gets;
      colony.pace = colony.pace * (1 - LEARNS) + gets * LEARNS;
    }
    return;
  }
  // First what the ship earns as it is.
  if (!colony.look) {
    colony.yard = {};
    colony.look = 1;
    return begin(s, facts, program, { names: null, cash: 0, price: 0, wait: 0 });
  }
  while (colony.look <= CHOICES.length) {
    const names = CHOICES[colony.look++ - 1];
    if (names.some((n) => done.has(n))) continue;
    const costs = costsOf(s, facts, names);
    // What it cannot have before long is no work.
    if (!costs || costs.wait > SAVES_UP) continue;
    if (!names.some((n) => GUARDS.has(n))) return begin(s, facts, program, { names: [...names], ...costs });
    // Guns and shields earn nothing. They save a part of what the ship is worth, once somebody has shown that it needs them.
    const shot = Object.values(mind.feuds).some((tick) => view.tick - tick < WARY);
    if (shot) colony.yard[names.join('+')] = SAVES * GOODS.reduce((n, g) => n + (billOf(designOf(ship))[g] ?? 0) * program.worth[g], 0) - costs.price;
  }
  colony.look = 0;
  const worth = (names: readonly string[]) => colony.yard[names.join('+')] ?? -Infinity;
  const best = CHOICES.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  const costs = worth(best) >= LEAST ? costsOf(s, facts, best) : null;
  if (!costs) return;
  // It saves up for the first of these rooms and thinks about all of it again. The others can follow one by one.
  const all = bundle(best, done);
  const first = costsOf(s, facts, all.slice(0, 1));
  if (!first || first.cash > facts.cash) return;
  colony.chosen.push(...all);
  colony.since = view.tick;
  colony.site = facts.stations.reduce((a, b, i) => (distance(b.x, b.y, ship.x, ship.y) < distance(facts.stations[a].x, facts.stations[a].y, ship.x, ship.y) ? i : a), 0);
}
function begin(s: ColonySurvey, facts: Facts, program: Program, trial: Omit<Trial, 'outlook'>) {
  s.mind.colony.trial = { ...trial, outlook: outlook(modelOf(s, facts, program, trial), AHEAD, trial.wait) };
}
/** What these rooms and all that they need cost, and when they would stand, or null when it cannot have them now. */
function costsOf(s: ColonySurvey, facts: Facts, wanted: readonly string[]) {
  const { chosen, later } = s.mind.colony;
  const names = bundle(wanted, s.done);
  if (names.some((n) => (later[n] ?? 0) > s.view.tick)) return null;
  const plan = planOf([...chosen, ...names]);
  const modules = plan.slice(-names.length).flatMap(({ modules }) => modules);
  // Whatever only moves to another place costs nothing.
  const bill = addStock(billOf(modules), billOf(plan.slice(-names.length).flatMap(({ instead = [] }) => instead)), -1);
  const costs = priceOf(bill, s, facts);
  if (!costs) return null;
  // It makes parts while it earns the money for the others.
  const saves = Math.max(0, costs.cash - facts.cash) / Math.max(s.mind.colony.pace, 100);
  return { ...costs, wait: Math.max(costs.wait, saves) + BUILDS + EACH * modules.filter((m) => m.type !== 'corridor').length };
}
/** Its facts, but with the ship that it thinks about, and nothing aboard. */
function modelOf({ mind, ship, done, fit }: ColonySurvey, facts: Facts, program: Program, { names, cash }: Omit<Trial, 'outlook'>) {
  if (!names) return model({ ...facts, ship: craftOf(designOf(ship), 0, facts.ship.size, facts.ship) }, program);
  const { chosen } = mind.colony;
  // Whatever stands on this ship and is in no plan stays where it is.
  const planned = new Set(shipOf(chosen).map((m) => `${m.type} ${m.x} ${m.y}`));
  const extra = fit.design.filter((m) => !planned.has(`${m.type} ${m.x} ${m.y}`));
  const grown = craftOf([...shipOf([...chosen, ...bundle(names, done)]), ...extra], 0, 0, facts.ship);
  return model({ ...facts, cash: Math.max(0, facts.cash - cash), ship: { ...grown, slots: grown.size } });
}

/** Whether everything for the next of its rooms is aboard or at the station where it has them built. */
export function isReady({ view, mind, steps, ship }: ColonySurvey): boolean {
  const next = steps.findIndex(({ step }) => step.modules.length);
  if (next < 0) return false;
  const lying = freeAt(view, mind.colony.site);
  const bill = steps.slice(0, next + 1).reduce((sum, { bill }) => addStock(sum, bill), {} as Stock);
  return GOODS.every((g) => (bill[g] ?? 0) <= (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) + (lying[g] ?? 0));
}

/** Buys what is missing for the next rooms, those that come first before the others, and the dearest goods first. */
export function shop(s: ColonySurvey): Command[] {
  const { view, mind, ship } = s;
  const { site } = mind.colony;
  const fabs = Object.values(ship.modules).flatMap((m) => (m.fab ? [m.fab.tier] : []));
  const lying = freeAt(view, site),
    coming = comingTo(view, site);
  const there = Object.fromEntries(GOODS.map((g) => [g, (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) + (lying[g] ?? 0) + (coming[g] ?? 0)])) as Record<Good, number>;
  let cash = view.me.cash - view.me.cashHeld - (Object.values(ship.modules).some((m) => m.type === 'cabin') ? MEALS : 0);
  // Nothing can be bought that has no place to lie.
  let room = view.me.depot.capacity - usedDepot(view.me.depot);
  /** Orders for what is missing of these parts. */
  const buys = (bill: Stock) => {
    const list: { command: Command; cash: number }[] = [];
    for (const good of Object.keys(bill) as Good[]) {
      const n = Math.min(Math.ceil(bill[good]! - there[good]), room);
      if (n <= 0) continue;
      const q = quote(view.market[good], 'buy', site, n, { limit: limitOf(good, n, fabs), maxSpend: Math.max(0, cash) });
      if (!q.filled) continue;
      cash -= q.cash;
      room -= q.filled;
      list.push({ command: { type: 'placeOrder', kind: 'market', side: 'buy', good, station: site, qty: q.filled, limit: null, stop: null, maxSpend: Math.ceil(q.cash * 1.05) }, cash: q.cash });
    }
    return list.sort((a, b) => b.cash - a.cash).map(({ command }) => command);
  };
  const bill: Stock = {};
  for (const step of s.steps) {
    addStock(bill, step.bill);
    const orders = buys(bill);
    if (orders.length) return orders;
  }
  return [];
}
/** Lays out the next rooms as soon as its bots can get to everything for them, and gives up on some for which it never gets the parts. */
export function raise(s: ColonySurvey): Command[] {
  const { mind, view, ship, id } = s;
  if (Object.keys(ship.ghosts).length && units(ship.shortfall) && view.tick - mind.colony.since > HOPELESS) {
    mind.colony.since = view.tick;
    return [{ type: 'cancelRefit', ship: id }];
  }
  return build({ ...s, ship: { ...ship, cargo: { ...ship.cargo, stock: stockInReach(view, id), held: {} } } });
}
export const chosenSteps = (names: readonly string[]) => names.map((name) => optionBy(name)!).filter(Boolean);
