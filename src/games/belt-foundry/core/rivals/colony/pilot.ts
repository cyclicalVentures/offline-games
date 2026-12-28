import { CELL, GOODS, GOOD_INFO, RECIPES, comingTo, freeAt, headingTo, quote, slotsFor, units, usedDepot, type Command, type Good, type RivalShipView, type Stock } from '../../../shared';
import { helm, type Branches } from '../helm';
import { marketCheck, PACE } from '../purse';
import { recover } from '../recover';
import { shelter } from '../shut';
import { MISSES, far, homeward, isSafe } from '../survey';
import { unseen } from '../travel';
import { dangers, healthOf } from '../war';
import { WIND_DOWN, type Facts, type Ladder } from './facts';
import { CARGO, VISIT } from './mind';
import { FRESH, joined, rations } from './people';
import { ICE_EACH, SPARE, apply, callsNow, canArrive, goodsFrom, greedy, model, options, plan, provisions, root, surplus, trip, valueOf, type Act, type Plan } from './plan';
import { chance, seedOf } from './chance';
import type { Program } from './program';
import { longView, playOut } from './season';
import { making, voyages } from './voyage';
import type { ColonySurvey } from './survey';
import { inputs, isReady } from './yard';

/** Turns the plan of a colony rival into orders for its ship, and leaves the plan when something comes up. */

/** Ticks between two thoughts while it is in the middle of something, and cents by which another thing has to be better. */
const THINK = 120;
const SWITCH = 8000;
/** No ore out of a rock for this long, and it is no use. */
const IDLE = 450;
const FOLLOWS = 150;
const JUST = 300;
/** Ticks that it stays while its rooms are built, while goods and people come aboard, and while they get off. */
const FITTING = 1800;
const LOADING = 900;
/** Seconds that new rooms usually take, with the way there. */
const FITS = 150;
const LANDING = 1800;
/** What it has ordered is there or on its way by then. */
const SETTLES = 100;
/** It asks everybody to get off again after so long, and looks this often. */
const AGAIN = 100;
const LOOK = 20;
/** Nobody came aboard for so long: something is wrong, and it carries no people for a while. */
const NOBODY_CAME = 250;
/** So long after it called them they show up in what it sees. */
const CALLED = 25;
const SHY = 1800;
/** Close enough to a wreck. */
const NEAR = 4 * CELL;
/** Food and water for this much more than the trip should take. */
const LONGER = 1.3;
/** It pays this much more than usual for what its people need. */
const DEAR = 3;
/** Prices at the colony may fall by this much while its bots carry. */
const FALLS = 0.75;
/** As long as it knows of less ore than this, it looks for some between two jobs. */
const ENOUGH = 450;

interface Trip extends ColonySurvey {
  facts: Facts;
  program: Program;
  safe: boolean;
  hit: boolean;
  danger: RivalShipView[];
}
const underWay = (s: Trip) => s.ship.route.length > 0;
/** Alongside, and not just passing by. People only cross to a ship that lies still. */
const lies = ({ ship }: Trip, station: number) => ship.near.station === station && ship.still;
const same = (a: Act, b: Act) => a.do === b.do && ('lode' in a ? a.lode === (b as typeof a).lode : !('station' in a) || a.station === (b as typeof a).station);

/** It stopped, and is not where it wanted to be, whatever kept it from that. After a few times it rests for a while. */
function missed({ mind, view, replay38 }: Trip) {
  mind.colony.job = null;
  if (replay38) return null;
  mind.missed = (mind.missed ?? 0) + 1;
  if (mind.missed >= MISSES.most) mind.colony.later[VISIT] = view.tick + MISSES.rest;
  return null;
}

/** Thinks, and begins with the first thing of the best plan. */
function think(s: Trip): Command[] {
  const { mind, view, facts, program } = s;
  const { colony } = mind;
  colony.thought = view.tick;
  const m = model(facts, program);
  // Pick among nearby viable deposits and plan a single round trip. The yard
  // still compares the same upgrades, and passenger care uses the full forecast.
  const relaxed = s.difficulty === 'relaxed';
  if (relaxed) {
    const near = [...m.lodes.values()].sort((a, b) => far(facts.ship, a) - far(facts.ship, b) || a.id - b.id);
    for (const lode of near.slice(2)) m.lodes.delete(lode.id);
  }
  if (colony.brain === 'search') {
    const course = composed(s, m);
    return course ? begin(s, course) : [];
  }
  const best = colony.brain === 'ahead' ? plan(m, colony.pace, relaxed ? { depth: 2, width: 2 } : {}) : greedy(m);
  const next = (!s.replay35 && colony.brain === 'ahead' && callsNow(m, best, colony.earned ?? colony.pace)) || best;
  return next ? begin(s, next) : [];
}
/** Steps that it may try out for trips of its own making, and for each look at what comes after one of them. */
const WORK = 90;
const AFTER = 90;
/** How far it looks besides, and how many trips of its own it thinks through to the end. */
const GLANCE = { depth: 3, width: 4 };
const TRIPS = 2;
/** Cents by which something new has to be better than what it had in mind or is at, for its looks ahead differ by about that, and ticks for which it remembers that. */
const STICKS = 15_000;
const TURNS_BACK = 25_000;
export const KNOWS = 3000;
type Course = Plan & { makes?: Program['makes'] };
/**
 * The best thing to do next. It puts trips together from what is asked for and sold right now, takes what the usual look ahead finds, and what it had in
 * mind before. For each of them it plays the rest of the match in its head, and the one after which it has most in the end wins. So a rock on
 * the way, a trip that has to leave now and one that can wait are all weighed alike. The score is what it has in the end, in cents.
 */
function composed(s: Trip, seen: ReturnType<typeof model>, doing?: Act): Course | null {
  const { mind, view, ship } = s;
  const { colony } = mind;
  const { pace, course } = colony;
  const from = root(seen);
  const rows: Pick<Course, 'acts' | 'makes'>[] = [];
  const add = (acts: Act[], makes?: Program['makes']) => {
    const key = JSON.stringify(acts);
    if (acts.length && !rows.some((row) => JSON.stringify(row.acts) === key)) rows.push({ acts, ...(makes?.length && { makes }) });
  };
  // What it is at, or what it wanted to do next, comes first.
  const known = course && view.tick - course.tick < KNOWS ? course : null;
  if (doing || known) add([...(doing ? [doing] : []), ...(known?.acts ?? [])], known?.makes);
  const old = rows.length;
  if (doing) add([doing]);
  const usual = plan(seen, pace, { ...GLANCE, ...(doing && { doing }) });
  if (usual) add(usual.acts);
  const trips = voyages(seen, from, { pace, work: { left: WORK }, luck: chance(seedOf(view)), ...(doing?.do === 'dig' && { rock: doing.lode }) });
  for (const { acts, voyage } of trips.slice(0, TRIPS)) add(acts, voyage.makes);
  const m = longView(seen);
  const start = valueOf(m, from);
  let best: Course | null = null,
    held = -Infinity;
  rows.forEach(({ acts, makes }, i) => {
    let n: ReturnType<typeof apply> = from;
    const does = making(m, makes ?? []);
    for (const act of acts) if (!(n = apply(does, n, act))) return;
    const work = { left: AFTER };
    const { end } = playOut(m, n, work);
    // When it runs out of steps before the end, the rest goes on as it went until there, but not better than usual.
    const rest = work.left > 8 ? 0 : Math.max(0, m.facts.left - SPARE - end.t);
    const score = valueOf(m, end) - start + rest * Math.min(pace, Math.max(0, (valueOf(m, end) - start) / Math.max(1, end.t)));
    if (doing ? same(acts[0], doing) : i < old) held = Math.max(held, score);
    if (!best || score > best.score) best = { acts, ...(makes && { makes }), gain: valueOf(m, n) - start, seconds: n.t, score };
  });
  if (!best) return null;
  let next: Course = best;
  // The first row is what it had in mind.
  if (!doing && old && next.score < held + STICKS && held > -Infinity) next = { ...next, ...rows[0], score: held };
  if (next.score <= 0) return null;
  const [act, ...rest] = next.acts;
  if (!doing) colony.course = { acts: rest, tick: view.tick, ...(next.makes && { makes: next.makes }) };
  if (act.do !== 'load') return { ...next, held };
  // The order for its bots says how much is to be aboard in the end, and the plan how much comes on top of what is there.
  const goods = Object.fromEntries((Object.entries(act.goods) as [Good, number][]).map(([g, n]) => [g, n + (ship.cargo.stock[g] ?? 0)])) as Stock;
  return { ...next, acts: [{ ...act, goods }, ...rest], held };
}
function begin(s: Trip, { acts: [act] }: Plan): Command[] {
  const { mind, view, id } = s;
  const { colony } = mind;
  if (colony.job && same(colony.job.act, act) && underWay(s)) return [];
  colony.job = { act, since: view.tick, stage: 'way' };
  // Without rooms to come, what it needs next goes to where it goes next.
  if ('station' in act && s.steps.every(({ step }) => !step.modules.length)) colony.site = act.station;
  mind.gain = { ore: 0, tick: view.tick };
  mind.errand = { kind: 'idle', target: 0, since: view.tick };
  switch (act.do) {
    case 'dig':
      mind.errand = { kind: 'mine', target: act.lode, since: view.tick };
      return [{ type: 'mine', ship: id, rock: act.lode, queue: false }];
    case 'sell':
    case 'load':
    case 'board':
      return s.ship.near.station === act.station && !underWay(s) ? [] : [{ type: 'visitDepot', ship: id, station: act.station, queue: false }];
    case 'rescue': {
      const wreck = s.facts.lost.find((l) => l.id === act.rock)!;
      const away = far(s.ship, wreck);
      if (away <= wreck.reach + NEAR) return [];
      // To the side of it that it comes from.
      const to = (a: number, b: number) => Math.round(a + ((b - a) * wreck.reach) / away);
      return [{ type: 'move', ship: id, x: to(wreck.x, s.ship.x), y: to(wreck.y, s.ship.y), heading: s.ship.heading, queue: false }];
    }
    case 'land': {
      const { station } = view.colony!;
      return s.ship.near.station === station && !underWay(s) ? [] : [{ type: 'visitDepot', ship: id, station, queue: false }];
    }
    default:
      colony.job = null;
      return [];
  }
}

/** What to bring to a station: everything but parts for its rooms and what its machines are about to use. */
function unload({ ship, keeps, stock, program, facts }: Trip): Stock {
  const goods: Stock = {};
  const needs: Stock = { ...keeps };
  // Keep the same reserves as the planner. Keeping another sixty units of every
  // possible ingredient here can send a full ship back to sell the same ore forever.
  if (facts.ship.care.beds && facts.ship.fabs.length && needs.water) needs.ice = Math.max(needs.ice ?? 0, facts.ship.care.beds * ICE_EACH);
  if (facts.party.n && facts.colony) {
    const m = model(facts, program);
    const { food, water } = rations(facts.party, facts.ship.care, (trip(m, root(m), facts.colony) + 60) * LONGER);
    needs.food = (needs.food ?? 0) + food;
    needs.water = (needs.water ?? 0) + water;
  }
  for (const g of GOODS) {
    const free = (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0);
    const n = Math.min(free, stock[g] - (needs[g] ?? 0));
    if (n > 0) goods[g] = n;
  }
  return goods;
}

/** Brings goods aboard from the station it is at, and buys what does not lie there yet. `done` once all of it is aboard. */
function stockUp({ view, id, ship }: Trip, station: number, goods: Stock): { orders: Command[]; done: boolean } {
  const orders: Command[] = [];
  const load: Stock = {};
  const lying = freeAt(view, station),
    coming = comingTo(view, station);
  let done = true,
    cash = view.me.cash - view.me.cashHeld,
    // Nothing can be bought that has no place to lie.
    room = view.me.depot.capacity - usedDepot(view.me.depot);
  for (const g of Object.keys(goods) as Good[]) {
    let n = goods[g]! - (ship.cargo.stock[g] ?? 0);
    for (const t of Object.values(view.me.transfers)) if (t.to === id && t.from === 'depot') n -= (t.left[g] ?? 0) + (t.carried[g] ?? 0);
    if (goods[g]! > (ship.cargo.stock[g] ?? 0)) done = false;
    if (n <= 0) continue;
    const here = Math.min(n, lying[g] ?? 0);
    if (here) load[g] = here;
    const rest = Math.min(room, n - here - (coming[g] ?? 0));
    if (rest <= 0) continue;
    const q = quote(view.market[g], 'buy', station, rest, { maxSpend: cash, limit: GOOD_INFO[g].reference * DEAR });
    if (!q.filled) continue;
    cash -= q.cash;
    room -= q.filled;
    orders.push({ type: 'placeOrder', kind: 'market', side: 'buy', good: g, station, qty: q.filled, limit: null, stop: null, maxSpend: q.cash });
  }
  if (units(load)) orders.unshift({ type: 'transfer', from: 'depot', to: id, goods: load });
  return { orders, done };
}
const ordered = (orders: Command[]) => orders.filter((c) => c.type === 'placeOrder');
/** Food and water to have in its holds for so many more people, and what of that is not there yet. Null when there is too little water for the way. */
function neededFor(s: Trip, station: number, count: number, m = model(s.facts, s.program)): { stock: Stock; lacks: Stock } | null {
  const { facts, ship, view } = s;
  const { care, fabs } = facts.ship;
  const way = trip(m, { ...root(m), ...facts.stations[station], party: { n: facts.party.n + count } }, facts.colony!) * LONGER + 30;
  const incoming = comingTo(view, station);
  const stored = facts.stations[station].lying;
  const need = provisions(m, root(m), joined(facts.party, { n: count, ...FRESH }), way, false, {
    water: (stored.water ?? 0) + (incoming.water ?? 0),
    food: (stored.food ?? 0) + (incoming.food ?? 0),
  });
  if (!need) return null;
  // Bots take some of it to the counters and to the generators. That is still there.
  const there = (g: 'food' | 'water') => Object.values(ship.modules).reduce((n, room) => n + (room.fab ? 0 : (room.input?.stock[g] ?? 0)), ship.cargo.stock[g] ?? 0);
  const lacks = { water: Math.max(0, need.water - there('water')), food: Math.max(0, need.food - there('food')) };
  // Whatever nobody sells its machines make on the way. But all that people breathe is aboard before they are.
  const breath = Math.ceil((care.airWater * (facts.party.n + count) * way) / 60);
  const sold = view.market.water.asks.reduce((n, [, k]) => n + k, 0) + (stored.water ?? 0) + (incoming.water ?? 0);
  const brewed = fabs.length ? Math.min(s.stock.ice * RECIPES.water.output, Math.max(0, need.water - breath), Math.max(0, lacks.water - sold)) : 0;
  return { stock: { water: (ship.cargo.stock.water ?? 0) + Math.max(0, lacks.water - brewed), food: (ship.cargo.stock.food ?? 0) + lacks.food }, lacks };
}
/** Orders for the job at hand are given again until they are taken, but never twice in a row. */
const carrying = ({ view, id }: Trip) => Object.values(view.me.transfers).some((t) => (t.from === id || t.to === id) && t.state === 'moving');
const free = ({ ship }: Trip, g: Good) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0);

const DUTIES: Branches<Trip> = {
  flee: (s) => {
    const { mind, view, facts } = s;
    if (!s.hit || s.safe || view.tick - mind.fled <= 600 || (mind.war && !s.danger.length)) return null;
    // On the way to the colony it leaves everybody behind who stays in the belt. Turning round takes longer and costs the trip.
    if (!s.replay35 && facts.party.n && mind.colony.job?.act.do === 'land' && underWay(s)) return null;
    mind.fled = view.tick;
    mind.colony.job = null;
    mind.errand = { kind: 'home', target: 0, since: view.tick };
    return [homeward(s, s.id)];
  },
  'go home': (s) => {
    const { mind, view } = s;
    if (mind.errand.kind !== 'home' || !underWay(s)) return null;
    return view.tick - Math.max(mind.errand.since, mind.met) <= FOLLOWS ? [] : null;
  },
  'step aside': (s) => (s.mind.errand.kind === 'aside' && underWay(s) ? [] : null),
  'make room': (s) => {
    const { mind, view, ship, id } = s;
    if (mind.blocked < 2) return null;
    mind.blocked = 0;
    const [near] = Object.values(view.rocks).sort((a, b) => far(ship, a) - far(ship, b));
    const away = near ? Math.max(1, far(ship, near)) : 1;
    const at = (a: number, b: number) => Math.round(a + ((a - b) / away) * 30 * CELL);
    mind.errand = { kind: 'aside', target: 0, since: view.tick };
    mind.colony.job = null;
    return [{ type: 'move', ship: id, x: at(ship.x, near?.x ?? 0), y: at(ship.y, near?.y ?? 0), heading: ship.heading, queue: false }];
  },
  /** Without an airlock nothing comes aboard or leaves it anywhere, so no trip is of any use, see `unlock`. */
  'shut in': (s) => {
    const orders = shelter(s);
    if (orders) s.mind.colony.job = null;
    return orders;
  },
  'take over a wreck': (s) => {
    const { mind, view, ship, id, danger } = s;
    if (mind.errand.kind === 'claim') {
      if (ship.claim !== undefined && view.tick - mind.errand.since < 1500) return [];
      mind.skip[mind.errand.target] = view.tick + 6000;
      mind.errand = { kind: 'idle', target: 0, since: view.tick };
    }
    const wreck = danger.length || s.facts.party.n || s.facts.left <= WIND_DOWN ? null : recover(s);
    if (wreck === null) return null;
    mind.colony.job = null;
    mind.errand = { kind: 'claim', target: wreck, since: view.tick };
    return [{ type: 'claim', ship: id, rock: wreck }];
  },
  'fetch ingredients': (s) => {
    const { mind, view, id, ship, stock, facts } = s;
    const { job } = mind.colony;
    if (!lies(s, mind.colony.site) || facts.party.n || !s.steps.length || facts.left < 120 || job?.act.do === 'board' || job?.act.do === 'load') return null;
    const active = Object.values(view.me.transfers).some((t) => t.to === id && t.from === 'depot' && t.state === 'moving');
    if (active) return [];
    const here = facts.stations[mind.colony.site].lying;
    const load: Stock = {};
    let slots = s.slots - 1;
    for (const [g, need] of Object.entries(inputs(s)) as [Good, number][]) {
      const n = Math.min(need - stock[g], here[g] ?? 0, slots * ship.cargo.size);
      if (n > 0) {
        load[g] = n;
        slots -= Math.ceil(n / ship.cargo.size);
      }
    }
    return units(load) ? [{ type: 'transfer', from: 'depot', to: id, goods: load }] : null;
  },
  /** Its bots take parts from the station, so it stays until the new rooms stand. But it does not wait for parts that nobody has. */
  'fit out': (s) => {
    const { view, ship, mind } = s;
    const { station } = ship.near;
    if (!Object.keys(ship.ghosts).length || station === null || station === view.colony?.station) return null;
    const since = mind.colony.fits ?? 0;
    if (s.replay35) return view.tick - since < FITTING ? [] : null;
    if (view.tick - since < SETTLES) return [];
    const lying = freeAt(view, station);
    if ((Object.entries(ship.shortfall) as [Good, number][]).some(([g, n]) => n > (lying[g] ?? 0))) {
      // Once they are there it has all of the time for them again.
      mind.colony.fits = view.tick - SETTLES;
      return null;
    }
    return view.tick - since < FITTING ? [] : null;
  },
  dig: (s) => {
    const { mind, view, ship, slots, facts } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'dig') return null;
    if (isReady(s)) return (mind.colony.job = null);
    const { lode } = job.act;
    const { tick } = view;
    const rock = view.rocks[lode];
    const left = rock?.stock ? units(rock.stock) : 0;
    if (ship.activity !== 'mining' || !mind.gain.ore || left < mind.gain.ore) mind.gain = { ore: left, tick };
    const idle = tick - mind.gain.tick > IDLE;
    const known = !!rock && (rock.stock ? left > 0 : rock.ores.length > 0);
    if (known && slots > 1 && ship.route.length && !idle) {
      if (tick - mind.colony.thought < THINK || facts.left < 30) return [];
      return rethink(s);
    }
    if (rock && (!ship.route.length || idle)) mind.skip[lode] = tick + 3000;
    mind.colony.job = null;
    return null;
  },
  sell: (s) => {
    const { mind, view, ship, id } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'sell') return null;
    const { station } = job.act;
    const away = ship.near.station !== station;
    // On the way to have its next rooms built it does not think of anything else.
    if (away && underWay(s)) return view.tick - mind.colony.thought < THINK || (station === mind.colony.site && isReady(s)) ? [] : rethink(s);
    const moves = Object.entries(view.me.transfers).filter(([, t]) => t.station === station && t.from === id);
    if (job.stage === 'way' && !away) {
      const goods = unload(s);
      // It comes for its next rooms, not to sell. They can only be built, or their ingredients fetched, once it lies still.
      if (!units(goods)) return !s.replay35 && underWay(s) && isReady(s) ? [] : (mind.colony.job = null);
      job.stage = 'work';
      job.since = view.tick;
      return [{ type: 'transfer', from: id, to: 'depot', goods }];
    }
    if (!away && moves.some(([, t]) => t.state === 'moving') && view.tick - job.since < 1800) return [];
    if (away && job.stage === 'way') missed(s);
    mind.colony.job = null;
    return moves.length ? moves.map(([transfer]) => ({ type: 'cancelTransfer', transfer: Number(transfer) })) : null;
  },
  board: (s) => {
    const { mind, view, ship, id, facts } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'board' || !facts.colony) return null;
    const { station, people } = job.act;
    if (!lies(s, station)) {
      if (!underWay(s)) return job.stage === 'way' ? missed(s) : (mind.colony.job = null);
      // What it lacks for them may lie at the other exchange, and then it takes a while. So it is ordered from out here.
      const need = neededFor(s, station, Math.min(people, ship.life?.free ?? 0));
      return need ? ordered(stockUp(s, station, need.stock).orders) : [];
    }
    if (job.stage === 'way') Object.assign(job, { stage: 'work', since: view.tick });
    const wait = view.tick - job.since;
    if (job.stage === 'work') {
      // Everything for the trip is aboard before anybody is called, or they sit there without air while it still shops.
      const { life } = ship;
      const count = Math.min(people, life?.free ?? 0, view.colony!.waiting[station].count);
      const all = facts.party.n + count;
      if (count < 1 || wait > LOADING) {
        if (count) mind.colony.shy = view.tick + SHY;
        return (mind.colony.job = null);
      }
      const m = model(facts, s.program);
      // The fare or time remaining may have changed while bots fetched supplies.
      if (!canArrive(m, root(m), all, count / facts.colony.walks)) return (mind.colony.job = null);
      const need = neededFor(s, station, count, m);
      // There is not enough water to be had here for all of the way. Nobody is taken on such a trip.
      if (!need) {
        mind.colony.shy = view.tick + SHY;
        return (mind.colony.job = null);
      }
      const { stock, lacks } = need;
      // What is worth least goes ashore if food and water need its place. It is sold from there.
      const ashore = carrying(s) ? {} : surplus(m, root(m), slotsFor(lacks) - (ship.cargo.slots - ship.cargo.used));
      for (const g of Object.keys(ashore) as Good[]) ashore[g] = Math.min(ashore[g]!, free(s, g));
      const orders: Command[] = units(ashore) ? [{ type: 'transfer', from: id, to: 'depot', goods: ashore }] : [];
      const more = stockUp(s, station, stock);
      orders.push(...more.orders);
      if (orders.length || !more.done || (life?.air.people ?? 0) < all) return orders;
      Object.assign(job, { stage: 'back', since: view.tick });
      return [{ type: 'board', ship: id, count }];
    }
    const aboard = Object.values(view.colony!.people).filter((p) => p.berth?.ship === id);
    if (wait < NOBODY_CAME && (wait < CALLED || aboard.some((p) => p.state === 'boarding'))) return [];
    if (!aboard.length) mind.colony.shy = view.tick + SHY;
    mind.colony.job = null;
    // Whoever has not left the station by then stays there.
    return aboard.some((p) => p.place === 'depot') ? [{ type: 'board', ship: id, count: 0 }] : null;
  },
  rescue: (s) => {
    const { mind, view, ship, id, facts } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'rescue') return null;
    const { rock } = job.act;
    if (underWay(s)) return [];
    if (job.stage === 'way') {
      Object.assign(job, { stage: 'work', since: view.tick });
      return ship.near.station === null ? [{ type: 'rescue', ship: id, rock }] : [];
    }
    const coming = Object.values(view.colony?.people ?? {}).some((p) => p.berth?.ship === id && p.state === 'boarding');
    if (coming && view.tick - job.since < LOADING) return [];
    if (view.tick - job.since < NOBODY_CAME && facts.lost.some((l) => l.id === rock)) return [];
    // Whoever is still there could not get out, or there were not beds for all of them.
    mind.skip[rock] = view.tick + SHY;
    return (mind.colony.job = null);
  },
  load: (s) => {
    const { mind, view, ship } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'load') return null;
    if (s.facts.left < 30) return (mind.colony.job = null);
    const { station, goods } = job.act;
    if (ship.near.station !== station) return underWay(s) ? ordered(stockUp(s, station, goods).orders) : job.stage === 'way' ? missed(s) : (mind.colony.job = null);
    if (job.stage === 'way') Object.assign(job, { stage: 'work', since: view.tick });
    const { orders, done } = stockUp(s, station, goods);
    const wait = view.tick - job.since;
    if (!done && wait < LOADING && (orders.length || wait < SETTLES || carrying(s) || units(comingTo(view, station)))) return orders;
    // Nothing moves, so somebody else has bought it, or there is no place for it.
    if (!done) mind.colony.later[CARGO] = view.tick + SHY;
    return (mind.colony.job = null);
  },
  land: (s) => {
    const { mind, view, id, facts } = s;
    const { job } = mind.colony;
    const { colony } = facts;
    if (job?.act.do !== 'land' || !colony) return null;
    const passengers = Object.values(view.colony!.people).filter((p) => p.ship === id || p.berth?.ship === id);
    // People are no longer marked aboard while they walk to the airlock. Wait for
    // the actual crossing, even if the ship is still settling at its berth.
    if (job.stage === 'work' && view.tick - job.since < LANDING && passengers.some((p) => p.state === 'leaving')) return [];
    // With people aboard it keeps its course. Prices may have changed in the meantime.
    if (!lies(s, view.colony!.station)) return !underWay(s) ? (mind.colony.job = null) : facts.party.n || view.tick - mind.colony.thought < THINK ? [] : rethink(s);
    const wait = view.tick - job.since;
    if (job.stage === 'way') {
      Object.assign(job, { stage: 'work', since: view.tick });
      const orders: Command[] = facts.party.n ? [{ type: 'disembark', ship: id, people: null, least: null }] : [];
      for (const [good, bids] of Object.entries(colony.bids) as [Good, Ladder][]) {
        const qty = Math.min(free(s, good) - (s.keeps[good] ?? 0), bids.reduce((n, [, k]) => n + k, 0));
        if (qty > 0 && bids.length) orders.push({ type: 'deal', ship: id, side: 'sell', good, qty, limit: Math.max(1, Math.floor(bids[0][0] * FALLS * 0.7)) });
      }
      return orders.slice(0, PACE.room);
    }
    const people = passengers.length > 0;
    // Whoever was still on the way to a bed did not hear it, and whoever was turned back may be taken now.
    if (job.stage === 'work' && wait < LANDING && wait % AGAIN < LOOK && passengers.some((p) => p.state === 'aboard')) return [{ type: 'disembark', ship: id, people: null, least: null }];
    if (wait < LANDING && (carrying(s) || (people && facts.colony!.fares.length))) return [];
    if (job.stage === 'work') {
      // It does not fly back empty if the colony has something that sells for more elsewhere.
      Object.assign(job, { stage: 'back', since: view.tick });
      const m = model(facts, s.program);
      const orders = (Object.entries(goodsFrom(m, root(m))) as [Good, number][]).map(([good, qty]): Command => ({ type: 'deal', ship: id, side: 'buy', good, qty, limit: Math.ceil((colony.asks[good]!.at(-1)![0]) / FALLS) }));
      if (orders.length) return orders;
    }
    mind.colony.job = null;
    const stuck = Object.entries(view.me.transfers).filter(([, t]) => t.from === id || t.to === id);
    return stuck.length ? stuck.map(([transfer]) => ({ type: 'cancelTransfer', transfer: Number(transfer) })) : null;
  },
  'look around': (s) => (s.mind.errand.kind === 'scout' && underWay(s) && s.view.tick - s.mind.errand.since < 1800 ? [] : null),
  think: (s) => {
    const { mind, view, ship, id, facts } = s;
    if ((mind.colony.later[VISIT] ?? 0) > view.tick) return [];
    // Everything for the next rooms is there: it has them built first, and sells what it has at the same place.
    if (isReady(s) && !facts.party.n && (s.replay35 || !lastCall(s))) return begin(s, { acts: [{ do: 'sell', station: mind.colony.site }], gain: 0, seconds: 0, score: 0 });
    // Plan the next routine trip at the market check. People already aboard
    // and the last trip before closing cannot wait for that.
    if (s.difficulty === 'relaxed' && !facts.party.n && facts.left >= 120 && !marketCheck(view.tick, view.seat)) return [];
    // It knows of too little ore: between two jobs it has a look at places nobody has seen.
    const known = facts.lodes.reduce((n, l) => n + (l.calm > 0.3 ? units(l.ores) : 0), 0);
    if (known < ENOUGH && facts.left > 300 && !facts.party.n && mind.errand.kind !== 'scout' && s.slots > 4) {
      const spot = unseen(view, ship);
      if (spot) {
        mind.colony.job = null;
        mind.errand = { kind: 'scout', target: 0, since: view.tick };
        return [{ type: 'move', ship: id, ...spot, heading: headingTo(spot.x - ship.x, spot.y - ship.y), queue: false }];
      }
    }
    return think(s);
  },
};
/** Whether people can still be brought there in time if it leaves now, but not any more once it has new rooms. */
function lastCall({ facts, program }: Trip): boolean {
  const { care } = facts.ship;
  if (!care.beds || !facts.colony?.fares.length) return false;
  const goes = (left: number) => {
    const m = model({ ...facts, left }, program);
    const from = root(m);
    return options(m, from).some((act) => {
      const on = act.do === 'board' ? apply(m, from, act) : null;
      return !!on && !!apply(m, on, { do: 'land' });
    });
  };
  return !goes(facts.left - FITS) && goes(facts.left);
}
/** In the middle of something it only changes its mind when that is clearly better. */
function rethink(s: Trip): Command[] {
  if (s.difficulty === 'relaxed') return [];
  const { mind, view, facts, program } = s;
  const { colony } = mind;
  colony.thought = view.tick;
  if (colony.brain === 'simple') return [];
  const m = model(facts, program);
  const best: Course | null = colony.brain === 'search' ? composed(s, m, colony.job!.act) : plan(m, colony.pace, { doing: colony.job!.act });
  const call = !s.replay35 && colony.brain === 'ahead' && colony.job!.act.do === 'dig' && callsNow(m, best, colony.earned ?? colony.pace);
  if (call) return begin(s, call);
  if (!best || same(best.acts[0], colony.job!.act) || best.score < (best.held ?? -Infinity) + (colony.brain === 'search' ? TURNS_BACK : SWITCH)) return [];
  if (colony.brain === 'search') colony.course = { acts: best.acts.slice(1), tick: view.tick, ...(best.makes?.length && { makes: best.makes }) };
  return begin(s, best);
}

export function pilot(s: ColonySurvey, facts: Facts, program: Program): Command[] {
  const { mind, ship, view } = s;
  if (ship.near.station !== null) delete mind.missed;
  const strength = healthOf(ship);
  const hit = strength < mind.strength - 30 && Object.values(mind.feuds).some((t) => view.tick - t < JUST);
  mind.strength = strength;
  const safe = isSafe(s, ship);
  return helm({ ...s, facts, program, safe, hit, danger: safe ? [] : dangers(s) }, 'main', DUTIES);
}
