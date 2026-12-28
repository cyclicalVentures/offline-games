import { GOODS, GOOD_INFO, RAW, RECIPES, addStock, bomOf, comingTo, distance, expand, freeAt, freightDue, inspect, quote, stockInReach, units, usedDepot, type Command, type FabGood, type Good, type ModuleType, type Stock } from '../../../shared';
import { build } from '../factory';
import { designOf } from '../growth';
import { CHOICES, OPTIONS, billOf, bundle, optionBy, placesOf, planOf, shipOf } from './design';
import { WIND_DOWN, type Facts } from './facts';
import { PACKAGES, find, foundBy, helped, isFound, isGuard, isLegal, type Package } from './packages';
import { apply, closing as homeFrom, earns, goOn, model, options, outlook, trip } from './plan';
import { CLOSES, STANDS, buying, stale, standing as ordersOf } from './offers';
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
export const SURE = 0.8;
/** Seconds ahead for which it thinks through what a ship would do. */
const AHEAD = 600;
/** Things that it thinks through in one look. A phone has little time for it. */
const TURNS = 3;
/** Trips with people that it thinks ahead. */
const TRIPS = 6;
const EMPTY = GOODS.map(() => 0);
/** It saves up or makes parts for this many seconds at most. */
export const SAVES_UP = 600;
/** Seconds until all is carried to its place and of use, once the parts are there, and some more for each room. */
const BUILDS = 60;
const EACH = 6;
/** How much of what it finds out about the worth of a second counts at once. */
export const LEARNS = 0.25;
/** While rooms are on their way it looks at that every so many ticks. */
export const PACED = 300;
/** What it has to be worth at least, in cents, and for a package this share of its price as well: with that money it could do something else soon. */
export const LEAST = 3000;
export const RETURN = 0.25;
/** Packages that it thinks about between two rounds through the steps of its plan, and how many it finds places for at once. */
const BETWEEN = 5;
const TRIES = 3;
/** The share of the price of a room that still counts for its owner when the match is over. That is nothing, for only cash wins. It is here to try out what rivals would build otherwise. */
export const KEEPS = { price: 0 };
/** It pays at most this much of the usual value for a part, and less for one that its own machines make, unless only a few are missing. */
const DEAR = 3;
const DEAR_OWN = 1.4;
const FEW = 12;
/** Share of the time that its machines really run. */
const RUNS = 0.6;
/** Without everything for the next rooms after this many ticks it gives them up, and thinks of them again so much later. */
export const PATIENCE = 4800;
export const LATER = 3000;
/** Rooms that were begun and still lack something after so many ticks are given up as well. */
const HOPELESS = 6000;
/** For how long it is wary after a fight, and the share of its ship that guns and shields save. The second ones save less than the first. */
export const WARY = 6000;
const SAVES = 0.25;
const SAVES_MORE = 0.12;
/** Seconds for which guns have to be of use. A ship is worth nothing when the match is over. */
export const LASTS = 480;
/** Cents that stay for food and water once it has beds, for each cabin. */
const mealsFor = (rooms: readonly { type: string }[], replay35 = false) => {
  const cabins = rooms.filter((m) => m.type === 'cabin').length;
  return replay35 && cabins ? 23_000 : 5_000 * cabins;
};

const recipeOf = (good: Good) => (RECIPES as Partial<Record<Good, (typeof RECIPES)[FabGood]>>)[good];
const limitOf = (good: Good, n: number, fabs: readonly number[]) => Math.ceil(GOOD_INFO[good].reference * (n > FEW && (recipeOf(good)?.tier ?? 9) <= Math.max(0, ...fabs) ? DEAR_OWN : DEAR));

/** Cents for so many units if it sold them instead. Nobody pays the first price for all of them. */
const brings = ({ bids }: Facts, good: Good, n: number) => proceeds(bids[good], good, 0, n);

/** Units a second that somebody who waits can count on, going by what changed hands in the last minutes. The others want some of that too. */
const MINUTES = 5;
const MINE = 0.4;
const lately = (view: ColonySurvey['view'], good: Good) =>
  (view.market[good].candles.reduce((n, [start, , , , , volume]) => n + (start > view.tick - MINUTES * 600 ? volume : 0), 0) * MINE) / (MINUTES * 60);
/**
 * What a list of parts costs: cents to pay, cents with everything that it has already or digs for it at what that would bring,
 * what the ore for it that it still has to dig would bring, and the seconds until all of it is there. Whatever is not on offer it makes
 * itself. Null if some cannot be had.
 */
function priceOf(bill: Stock, { view, stock, mind }: ColonySurvey, facts: Facts, firstFab: boolean): { cash: number; price: number; ore: number; wait: number } | null {
  let cash = 0,
    apart = 0,
    price = 0,
    orders = 0;
  const { cuts, carries } = facts.ship;
  const fabs = firstFab ? [...facts.ship.fabs, 1] : facts.ship.fabs;
  const site = nearest(facts);
  const make: Stock = {};
  for (const good of GOODS) {
    const n = bill[good] ?? 0;
    if (!n) continue;
    const lying = facts.stations[site].lying[good] ?? 0;
    const has = Math.min(n, stock[good] + lying);
    price += brings(facts, good, has);
    if (has === n) continue;
    const q = quote(view.market[good], 'buy', site, n - has, { limit: limitOf(good, n - has, fabs) });
    cash += q.cash;
    apart += q.apart;
    if (!q.left) continue;
    if (mind.colony.rests && (recipeOf(good)?.tier ?? 9) > Math.max(0, ...fabs)) {
      // Nobody offers enough of it now, and it cannot make any. As fast as people traded it lately, it can get some with an order that waits.
      const each = limitOf(good, q.left, fabs);
      cash += q.left * each;
      orders = Math.max(orders, q.left / lately(view, good));
      continue;
    }
    if (!recipeOf(good)) return null;
    make[good] = q.left;
  }
  const { raw, batches, machineSeconds } = expand(make);
  if ((Object.keys(batches) as FabGood[]).some((g) => RECIPES[g].tier > Math.max(0, ...fabs))) return null;
  let digs = 0,
    ore = 0;
  for (const [g, n] of Object.entries(raw) as [Good, number][]) {
    const lacks = Math.max(0, n - stock[g]);
    price += brings(facts, g, n);
    if (lacks) ore += brings(facts, g, lacks);
    digs += lacks;
  }
  const freight = apart ? (freightDue(view, site, apart) - view.tick) / 10 : 0;
  const making = machineSeconds ? Math.max(machineSeconds / (fabs.length * RUNS), digs / Math.max(0.1, Math.min(cuts, carries))) : 0;
  return { cash, price: price + cash, ore, wait: Math.max(making, freight, orders) };
}

/** Reconcile the mining forecast with what actually sold. Do not count an order until it fills.
 * A full shift includes the trip, docking, handling, fighting and waiting for the next bid. */
export function receipts({ mind: { colony }, view, replay35 }: ColonySurvey) {
  const sold = (colony.sold ??= { fill: 0, minutes: [] });
  const minute = Math.floor(view.tick / 600);
  // A market order can fill on the same tick as the view that prompted it.
  for (const [key, f] of Object.entries(view.me.fills)) {
    if (Number(key) <= sold.fill) continue;
    sold.fill = Number(key);
    if (f.side !== 'sell') continue;
    const at = Math.floor(f.tick / 600);
    const last = sold.minutes.at(-1);
    if (last?.minute === at) last.cash += f.qty * f.price;
    else sold.minutes.push({ minute: at, cash: f.qty * f.price });
  }
  while (sold.minutes.length && sold.minutes[0].minute < minute - 10) sold.minutes.shift();
  if (replay35) return minute < 5 ? Infinity :
    sold.minutes.reduce((sum, m) => sum + m.cash, 0) / (Math.min(10, minute) * 60 + view.tick % 600 / 10);
  // Time with people aboard says nothing about its drills.
  const away = (sold.away ??= []);
  const act = colony.job?.act.do;
  if ((act === 'board' || act === 'land') && away.at(-1) !== minute) away.push(minute);
  while (away.length && away[0] < minute - 10) away.shift();
  if (minute < 5) return Infinity;
  return sold.minutes.reduce((sum, m) => sum + m.cash, 0) / Math.max(120, Math.min(10, minute) * 60 + view.tick % 600 / 10 - away.length * 60);
}

// Journal replay uses the old order of the investment choices and the single-trip estimate.
const CHOICES35: readonly (readonly string[])[] = [
  ...OPTIONS.filter((o) => !['berths', 'more berths', 'a counter'].includes(o.name)).map((o) => [o.name]),
  ['cabins', 'second engine'],
  ['more cabins', 'second engine'],
  ['more cabins', 'second engine', 'third crew'],
  ['more storage', 'second engine'],
  ['first fabricator', 'more storage'],
  ['first fabricator', 'cabins'],
  ['first fabricator', 'more cabins'],
];
function passage35(m: ReturnType<typeof model>, wait: number) {
  if (!m.facts.ship.care.beds || !m.facts.colony?.fares.length) return 0;
  const look = outlook(m, AHEAD, wait);
  let best = 0;
  for (const act of options(m, look.n)) {
    if (act.do !== 'board') continue;
    const boarded = apply(m, look.n, act);
    const landed = boarded && apply(m, boarded, { do: 'land' });
    if (landed) best = Math.max(best, earns(m, { ...look, n: landed }));
  }
  return best;
}

/**
 * Cents a second if it carries people from then on until the end, one trip after the other, and does what it did before for the rest
 * of the time, also until the first trip can arrive when the colony takes people. A single trip says too little: nobody builds rooms
 * for one. The search for the best next thing does not see it either, for a rock nearby crowds a long way off the list.
 */
export function passage(m: ReturnType<typeof model>, wait: number, otherwise: number) {
  if (m.facts.ship.care.replay35) return passage35(m, wait);
  const { colony, ship, stations, left } = m.facts;
  if (!ship.care.beds || !colony?.fares.length) return 0;
  const way = Math.min(...stations.map((at) => trip(m, { x: at.x, y: at.y, have: EMPTY, party: { n: ship.care.beds } }, colony)));
  const begins = Math.max(wait, colony.opens - way);
  const look = outlook(m, left, begins);
  const all = Math.max(60, look.until - wait);
  let best = 0,
    { n } = look;
  for (let i = 0; i < TRIPS; i++) {
    let next: typeof n | null = null,
      most = 0;
    for (const act of options(m, n)) {
      if (act.do !== 'board') continue;
      const boarded = apply(m, n, act);
      const there = boarded && apply(m, boarded, { do: 'land' });
      if (!there) continue;
      const time = there.t + homeFrom(m, there) - begins;
      const rate = (earns(m, { ...look, n: there, until: begins }) * Math.max(60, time) + otherwise * Math.max(0, all - time)) / all;
      if (rate > most) (most = rate), (next = there);
    }
    if (!next) break;
    best = Math.max(best, most);
    n = next;
  }
  return best;
}

const BUNKS = 'more bunks';
/** Rooms that were found may stand where a step of the plan wants something else. Then that step is gone for good. */
const fits = ({ done, mind: { colony } }: ColonySurvey, names: readonly string[]) => !colony.chosen.some(isFound) || isLegal(shipOf([...colony.chosen, ...bundle(names, done)]));
/** Steps for a package of rooms with the places that it finds for them on its ship. Null if there are none, or if the package is not for this ship. */
export function unplanned(s: ColonySurvey, { steps = [], rooms, after = [] }: Package): string[] | null {
  if ((steps.length && steps.every((n) => s.done.has(n))) || !after.every((n) => s.done.has(n))) return null;
  let more = bundle(steps, s.done);
  // The bunks of its plan come before any others.
  if (!s.done.has(BUNKS) && helped(standing(s, more), rooms).includes('quarters')) more = bundle([...steps, BUNKS], s.done);
  if (!fits(s, more)) return null;
  const found = find(standing(s, more), rooms, placesOf(new Set([...s.done, ...more])));
  return found && [...more, ...found];
}
/** Its ship with some more steps, and with whatever stands on it and is in no plan. */
export function standing({ mind, fit }: ColonySurvey, names: readonly string[]) {
  const { chosen } = mind.colony;
  const planned = new Set(shipOf(chosen).map((m) => `${m.type} ${m.x} ${m.y}`));
  return [...shipOf([...chosen, ...names]), ...fit.design.filter((m) => !planned.has(`${m.type} ${m.x} ${m.y}`))];
}
/**
 * What it earns more with these rooms until the end than they cost, and what a second is worth to it now. Null if they are for people and none
 * of them would get there in time.
 */
export function worthOf(s: ColonySurvey, facts: Facts, program: Program, names: readonly string[], costs: NonNullable<ReturnType<typeof costsOf>>, actual: number) {
  const { pace } = s.mind.colony;
  // Compare both ships at the same exchange, with the same quotes, rocks and time left.
  // A price change since the previous look is no reason to credit the next room with a profit.
  const now = modelOf(s, facts, program, null, facts.cash + costs.saved);
  const next = modelOf(s, facts, program, names, facts.cash + costs.saved - costs.cash);
  const income = (m: ReturnType<typeof model>) => earns(m, goOn(m, pace, outlook(m, AHEAD, costs.wait), TURNS));
  const estimate = income(now);
  // Use the same correction for ore on both hulls. A bad few minutes should not make a rival give up digging.
  const share = Math.max(0.4, Math.min(1, actual / Math.max(1, estimate)));
  const digs = estimate * share,
    would = income(next) * share;
  const current = Math.max(digs, passage(now, costs.wait, digs));
  const crossing = passage(next, costs.wait, would);
  // A bigger hold or a faster motor can still pay late. New passenger rooms need at least one payable arrival.
  if (next.facts.ship.care.beds > now.facts.ship.care.beds && !crossing) return null;
  return { now: current, gain: gainOf(Math.max(would, crossing) - current, facts.left - costs.wait, costs.price) };
}
/** Cents that rooms bring if they earn so much more a second for as long as they stand, which is until the end of the match and not of a look ahead, less what they cost. */
export const gainOf = (better: number, seconds: number, price: number, sure = SURE) => better * sure * seconds - price * (1 - KEEPS.price);

interface Weighed {
  gain: number;
  price: number;
  /** It has thought long enough for now. */
  tired: boolean;
}
/** Works out what some rooms are worth to it until the end. Null if it cannot have them before long, or if they are nothing for now. */
function weigh(s: ColonySurvey, facts: Facts, program: Program, names: readonly string[], actual: number): Weighed | null {
  const { mind, view, done, ship } = s;
  if (names.some((n) => done.has(n))) return null;
  const costs = costsOf(s, facts, names);
  // What it cannot have before long is no work.
  if (!costs || costs.wait > (s.replay35 ? 480 : SAVES_UP) || costs.wait + 120 >= facts.left) return null;
  const { price } = costs;
  if (!names.some(isGuard)) {
    const worth = worthOf(s, facts, program, names, costs, actual);
    if (!worth) return { gain: -Infinity, price, tired: true };
    mind.colony.pace += (worth.now - mind.colony.pace) * LEARNS;
    return { gain: worth.gain, price, tired: true };
  }
  // Guns and shields earn nothing. They save a part of what the ship is worth, once somebody has shown that it needs them.
  const shot = (s.replay35 || facts.left > LASTS) && Object.values(mind.feuds).some((tick) => view.tick - tick < WARY);
  if (!shot) return null;
  const bill = billOf(designOf(ship));
  return { gain: (names.some(isFound) ? SAVES_MORE : SAVES) * GOODS.reduce((n, g) => n + (bill[g] ?? 0) * program.worth[g], 0) - price, price, tired: false };
}
/**
 * Thinks about a few packages that are in no plan, and says whether it goes on with that the next time. With so many of them one always looks good by
 * chance. So it goes through all of them, and takes the best only if it still looks good when it thinks about it once more.
 */
function explore(s: ColonySurvey, facts: Facts, program: Program, actual: number): boolean {
  const { colony } = s.mind;
  const good = (w: Weighed) => w.gain >= Math.max(LEAST, w.price * (1 - KEEPS.price) * RETURN);
  for (let tries = 0; colony.look < CHOICES.length + BETWEEN; tries++) {
    // To find places takes time as well.
    if (tries >= TRIES) return true;
    const turn = colony.turn ?? 0;
    if (turn >= PACKAGES.length) {
      colony.turn = 0;
      const { liked } = colony;
      if (!liked) return false;
      const names = liked.names.split('+');
      const w = fits(s, names) ? weigh(s, facts, program, names, actual) : null;
      if (w && good(w)) colony.yard[liked.names] = w.gain;
      else delete colony.liked;
      return false;
    }
    colony.turn = turn + 1;
    const names = unplanned(s, PACKAGES[turn]);
    const w = names && weigh(s, facts, program, names, actual);
    if (!w) continue;
    if (good(w) && w.gain > (colony.liked?.gain ?? 0)) colony.liked = { names: names.join('+'), gain: w.gain };
    colony.look++;
    if (w.tired) return true;
  }
  return false;
}
/** Thinks a little further about its next rooms, and decides once it has thought about all that it could have. */
export function invest(s: ColonySurvey, facts: Facts, program: Program) {
  const { mind, view, done, ship } = s;
  const { colony } = mind;
  const actual = receipts(s);
  if (!s.replay35 && actual < Infinity) colony.earned = actual;
  const open = colony.chosen.filter((n) => !done.has(n));
  if (open.length) {
    colony.look = 0;
    // Fares go up while it waits for parts. It should know by then what its time is worth.
    if (!s.replay35 && ship.life && !facts.party.n && view.tick % PACED < 20) {
      const now = passage(modelOf(s, facts, program, null, facts.cash), 0, Math.min(colony.pace, actual));
      colony.pace += (Math.max(now, Math.min(colony.pace, actual)) - colony.pace) * LEARNS;
    }
    // It gets as much time again for each step.
    if (open.length < colony.open) colony.since = view.tick;
    colony.open = open.length;
    if (view.tick - colony.since < PATIENCE || Object.keys(ship.ghosts).length) return;
    for (const n of open) colony.later[n] = view.tick + LATER;
    colony.chosen = colony.chosen.filter((n) => done.has(n));
    return;
  }
  colony.open = 0;
  if (facts.left <= WIND_DOWN || Object.keys(ship.ghosts).length || facts.party.n) return;
  if (!colony.look) colony.yard = {};
  const choices = s.replay35 ? CHOICES35 : CHOICES;
  while (colony.look < choices.length) {
    const names = choices[colony.look++];
    const w = fits(s, names) ? weigh(s, facts, program, names, actual) : null;
    if (w && w.gain > -Infinity) colony.yard[names.join('+')] = w.gain;
    if (w?.tired) return;
  }
  // The steps of its plan come first. It only thinks of anything else if none of them is worth it.
  if (!s.replay35 && !Object.values(colony.yard).some((gain) => gain >= LEAST) && explore(s, facts, program, actual)) return;
  colony.look = 0;
  const [best, gain] = Object.entries(colony.yard).reduce((a, b) => (b[1] > a[1] ? b : a), ['', -Infinity]);
  if (gain < LEAST) return;
  const names = best.split('+');
  const costs = costsOf(s, facts, names);
  if (!costs || costs.wait > (s.replay35 ? 480 : SAVES_UP) || costs.wait + 120 >= facts.left) return;
  // It saves up for the first of these rooms and thinks about all of it again. The others can follow one by one.
  const all = bundle(names, done);
  const begins = costsOf(s, facts, all.slice(0, 1));
  if (!begins || begins.cash > facts.cash) return;
  colony.chosen.push(...all);
  // There are other places on that ship.
  delete colony.turn;
  delete colony.liked;
  colony.since = view.tick;
  colony.site = nearest(facts);
}
export const nearest = ({ stations, ship }: Facts) =>
  stations.reduce((a, b, i) => (distance(b.x, b.y, ship.x, ship.y) < distance(stations[a].x, stations[a].y, ship.x, ship.y) ? i : a), 0);
/** What these rooms and all that they need cost, and when they would stand, or null when it cannot have them now. */
export function costsOf(s: ColonySurvey, facts: Facts, wanted: readonly string[]) {
  const { chosen, later } = s.mind.colony;
  const names = bundle(wanted, s.done);
  if (names.some((n) => (later[n] ?? 0) > s.view.tick)) return null;
  const plan = planOf([...chosen, ...names]);
  const modules = plan.slice(-names.length).flatMap(({ modules }) => modules);
  // Whatever only moves to another place costs nothing.
  const bill = addStock(billOf(modules), billOf(plan.slice(-names.length).flatMap(({ instead = [] }) => instead)), -1);
  // It can only count on a new fabricator for the steps after it has actually paid for that machine.
  const firstFab = names.length > 1 && (names[0] === 'first fabricator' || (isFound(names[0]) && !facts.ship.fabs.length && !!foundBy(names[0])?.modules.some(({ type }) => type === 'fab1')));
  const costs = priceOf(bill, s, facts, firstFab);
  if (!costs) return null;
  // It makes parts while it earns the money for the others.
  const reserve = mealsFor(modules, s.replay35);
  const saved = Math.max(0, costs.cash + reserve - facts.cash);
  // The same drills dig what it sells for that and what it makes the rest of, one after the other.
  const saves = (s.replay35 ? saved : Math.max(0, costs.cash + reserve + costs.ore - facts.cash)) / Math.max(s.mind.colony.pace, 100);
  const builds = BUILDS + EACH * modules.filter((m) => m.type !== 'corridor').length;
  return { ...costs, saved, builds, wait: Math.max(costs.wait, saves) + builds };
}
/** Its facts, but with the ship that it thinks about, and nothing aboard. */
export function modelOf(s: ColonySurvey, facts: Facts, program: Program, names: readonly string[] | null, cash: number) {
  if (!names) return model({ ...facts, cash, ship: craftOf(designOf(s.ship), 0, facts.ship.size, facts.ship, undefined, facts.ship.care.replay35) }, program);
  const grown = craftOf(standing(s, bundle(names, s.done)), 0, 0, facts.ship, undefined, facts.ship.care.replay35);
  // The saving time above includes the working cash needed for a first load.
  return model({ ...facts, cash, ship: { ...grown, slots: grown.size } });
}

/** Whether everything for the next of its rooms is aboard or at the station where it has them built. */
export function isReady(s: ColonySurvey): boolean {
  const { view, mind, steps, ship } = s;
  const [next] = steps;
  // A repair or an unfinished room can be the only reason to fly back.
  if (!next || next.step.name === 'supplies') return false;
  const lying = freeAt(view, mind.colony.site);
  const { bill } = next;
  const ready = GOODS.every((g) => (bill[g] ?? 0) <= (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) + (lying[g] ?? 0));
  if (ready) return next.step.name !== 'repairs' || units(ship.shortfall) > 0;
  if (s.replay35) {
    if (ship.near.station === mind.colony.site || s.slots < 2) return false;
    const raw = inputs(s);
    return GOODS.some((g) => (raw[g] ?? 0) > s.stock[g] && lying[g]);
  }
  // Once it lies there its bots fetch them. Until then it keeps its course, or it turns round in front of the station for ever.
  if (ship.near.station === mind.colony.site && ship.still) return false;
  // It flies back for ingredients only if all that it lacks is there and fits into its holds at once.
  const raw = inputs(s);
  const lacks = GOODS.map((g) => Math.max(0, (raw[g] ?? 0) - s.stock[g]));
  const slots = lacks.reduce((n, k) => n + Math.ceil(k / ship.cargo.size), 0);
  return slots > 0 && slots < s.slots && GOODS.every((g, i) => lacks[i] <= (lying[g] ?? 0));
}

/** Ingredients for the very next refit when the exchange has run out of a part or asks too much.
 * The machines can work on the return journey. Bots must fetch the ingredients at the right exchange first. */
export function inputs(s: ColonySurvey): Stock {
  const { view, mind, steps, ship, stock } = s;
  const next = steps[0];
  if (!next || next.step.name === 'supplies') return {};
  const tier = Math.max(0, ...Object.values(ship.modules).map((m) => m.fab?.tier ?? 0));
  if (!tier) return {};
  const site = mind.colony.site;
  const there = addStock(freeAt(view, site), comingTo(view, site));
  const make: Stock = {};
  for (const [g, n] of Object.entries(next.bill) as [Good, number][]) {
    const left = n - stock[g] - (there[g] ?? 0);
    if (left > 0 && (recipeOf(g)?.tier ?? Infinity) <= tier) make[g] = left;
  }
  return expand(make).raw;
}

/** Buys what is missing for the next rooms, those that come first before the others, and the dearest goods first. */
export function shop(s: ColonySurvey): Command[] {
  const { view, mind, ship } = s;
  const { site, job } = mind.colony;
  if (job?.act.do === 'board' || job?.act.do === 'load' || job?.act.do === 'land') return [];
  // No more orders for future buildings or journeys after their last possible departure.
  const left = ((view.colony?.clock.ends ?? Infinity) - view.tick) / 10;
  if (left < 120 && s.steps[0]?.step.name !== 'repairs') return [];
  const fabs = Object.values(ship.modules).flatMap((m) => (m.fab ? [m.fab.tier] : []));
  const lying = freeAt(view, site),
    coming = comingTo(view, site);
  const there = Object.fromEntries(GOODS.map((g) => [g, (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) + (lying[g] ?? 0) + (coming[g] ?? 0)])) as Record<Good, number>;
  let cash = view.me.cash - view.me.cashHeld - mealsFor(Object.values(ship.modules), s.replay35);
  // Nothing can be bought that has no place to lie.
  let room = view.me.depot.capacity - usedDepot(view.me.depot);
  const { rests, drafts } = mind.colony;
  /** What it has orders for already that wait in the book. */
  const waits: Stock = {};
  if (rests) for (const [, { good, side, qty, filled }] of ordersOf(view)) if (side === 'buy') waits[good] = (waits[good] ?? 0) + qty - filled;
  if (rests) {
    const needs = addStock(addStock({}, s.now), inputs(s));
    const back = stale(view, left, ({ side, good }) => side === 'buy' && (needs[good] ?? 0) <= there[good]).filter((id) => view.me.orders[id].side === 'buy');
    if (back.length) return back.map((order) => ({ type: 'cancelOrder', order }));
  }
  /** Orders for what is missing of these parts. */
  const buys = (bill: Stock) => {
    const list: { command: Command; cash: number }[] = [];
    for (const good of Object.keys(bill) as Good[]) {
      const n = Math.min(Math.ceil(bill[good]! - there[good] - (waits[good] ?? 0)), room);
      if (n <= 0) continue;
      const limit = limitOf(good, n, fabs);
      const split = rests && left > CLOSES + STANDS && first?.step.name !== 'repairs' && !waits[good] ? buying(view, good, n, limit, Math.max(0, cash), { station: site, seconds: STANDS, each: drafts?.adds ?? 0 }) : null;
      // Whatever its own machines can make does not have to come from others when nobody offers any.
      const rest = split && (recipeOf(good)?.tier ?? 9) <= Math.max(0, ...fabs) ? Math.min(split.rest, n - split.now, quote(view.market[good], 'buy', site, n, { limit }).filled - split.now) : (split?.rest ?? 0);
      if (split && rest > 0) {
        waits[good] = rest;
        cash -= rest * split.limit;
        room -= rest;
        list.push({ command: { type: 'placeOrder', kind: 'limit', side: 'buy', good, station: site, qty: rest, limit: split.limit, stop: null, maxSpend: null }, cash: split.better });
      }
      const q = quote(view.market[good], 'buy', site, split ? split.now : n, { limit, maxSpend: Math.max(0, cash) });
      if (!q.filled) continue;
      cash -= q.cash;
      room -= q.filled;
      list.push({ command: { type: 'placeOrder', kind: 'market', side: 'buy', good, station: site, qty: q.filled, limit: null, stop: null, maxSpend: q.cash }, cash: q.cash });
    }
    return list.sort((a, b) => b.cash - a.cash).map(({ command }) => command);
  };
  const first = s.steps[0];
  if (!first) return [];
  const orders = buys(first.bill);
  if (orders.length || first.step.name === 'supplies') return orders;
  // Whoever makes up its own ship has many small steps. As soon as it has all that the first one takes, it buys for the next.
  if (mind.colony.brain === 'search') {
    const bill: Stock = { ...first.bill };
    for (const { step, bill: more } of s.steps.slice(1)) {
      if (step.name === 'supplies' || (Object.keys(bill) as Good[]).some((g) => bill[g]! > there[g])) break;
      const next = buys(addStock(bill, more));
      if (next.length) return next;
    }
  }
  // Do not spend the last of the budget on a later room while the first one lacks parts.
  return buys(inputs(s));
}
/** Below this share of its strength in percent a room does not work, what rivals give up for an airlock, least important first. */
const SOUND = 30;
const SPARES: readonly ModuleType[] = ['plating', 'wedge', 'bathroom', 'cannon', 'shield', 'cafeteria', 'beam', 'drill'];
/** Whoever makes up its own ship may have none of those with polymer in it. Then it does without some beds for a while, as long as somebody still lives there to do the work. */
const BEDS: readonly ModuleType[] = ['cabin', 'quarters'];
/** Free slots for what comes out of a room. */
const CLEAR = 3;
/**
 * Its last airlock is shot to pieces, and what it takes to mend it is not aboard. It could lie beside an exchange for ever, for nothing comes
 * in any other way. So it puts off what is still to be built and takes a room apart that holds what it lacks. Null as long as there is no
 * call for that.
 */
export function unlock({ view, ship, id, stock, mind, slots }: ColonySurvey): Command[] | null {
  const rooms = Object.values(ship.modules);
  if (!ship.still || rooms.some((m) => m.type === 'airlock' && m.health >= SOUND)) return null;
  const short = (Object.keys(bomOf('airlock', view.project)) as Good[]).filter((g) => ship.shortfall[g] && !stock[g]);
  if (!short.length) return null;
  if (rooms.some((m) => m.leaving)) return [];
  const all = designOf(ship);
  const needed = all.filter((m) => !ship.ghosts[m.id!] || m.type === 'airlock');
  if (needed.length < all.length && inspect(needed, view.project).buildable) return [{ type: 'refit', ship: id, modules: needed }];
  const search = mind.colony.brain === 'search';
  const free = (g: Good) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0);
  if (search && slots < CLEAR) {
    // What was in a room needs a place to lie, or it is lost. There is more ore out there.
    const [ore] = RAW.filter((g) => free(g) > 0).sort((a, b) => free(b) - free(a));
    if (ore) return [{ type: 'jettison', ship: id, goods: { [ore]: Math.min(free(ore), CLEAR * ship.cargo.size) } }];
  }
  for (const type of search ? [...SPARES, ...BEDS] : SPARES) {
    if (!short.some((g) => bomOf(type, view.project)[g])) continue;
    if (type === 'cabin' ? ship.life?.taken : type === 'quarters' && needed.filter((m) => m.type === type).length < 2) continue;
    for (const part of needed) {
      const rest = all.filter((m) => m !== part);
      if (part.type === type && !ship.ghosts[part.id!] && inspect(rest, view.project).buildable) return [{ type: 'refit', ship: id, modules: rest }];
    }
  }
  return null;
}
/** Lays out the next rooms as soon as its bots can get to everything for them, and gives up on some for which it never gets the parts. */
export function raise(s: ColonySurvey): Command[] {
  const { mind, view, ship, id } = s;
  if (Object.keys(ship.ghosts).length && units(ship.shortfall) && view.tick - mind.colony.since > HOPELESS) {
    mind.colony.since = view.tick;
    return [{ type: 'cancelRefit', ship: id }];
  }
  const orders = build({ ...s, ship: { ...ship, cargo: { ...ship.cargo, stock: stockInReach(view, id), held: {} } } });
  // A hit can remove a supporting corridor between choosing rooms and ordering them.
  return orders.filter((c) => c.type !== 'refit' || inspect(c.modules, view.project).buildable);
}
export const chosenSteps = (names: readonly string[]) => names.map((name) => optionBy(name)!).filter(Boolean);
