import { CARGO_MASS, GOODS, RECIPES, STACK, distance, flightTime, stackSize, topSpeed, type Good, type Handling, type Stock } from '../../../shared';
import { bidsBy, sells } from './depth';
import { ladderAt, later, wantsAt } from './forecast';
import { WIND_DOWN, type ColonyFacts, type Facts, type Ladder, type Lode, type Party, type Place } from './facts';
import { FRESH, NOBODY, after, joined, quality, rations, type Supplies } from './people';
import { cost } from './prices';
import { program, type Program } from './program';

/**
 * Looks a few minutes ahead: it tries out rows of things its ship could do next, one after the other, on a simple picture
 * of the match, and keeps the best of them. The work is counted in steps and never in time, and there is no chance in it,
 * so every phone comes to the same answer. The rival only ever does the first thing of the best row, and looks again soon.
 */
export type Act =
  /** Digs at a rock or a wreck, for a while. */
  | { do: 'dig'; lode: number }
  /** Brings what it has to a station and sells it. */
  | { do: 'sell'; station: number }
  /** Takes people aboard at a station, with what they need on the way. */
  | { do: 'board'; station: number; people: number }
  /** Fetches people out of a wreck. */
  | { do: 'rescue'; rock: number }
  /** Buys something for the colony at a station. */
  | { do: 'load'; station: number; goods: Stock }
  /** Flies to the colony: people go ashore, and it sells what the colony buys. */
  | { do: 'land' }
  | { do: 'wait' };
export interface Plan {
  acts: Act[];
  /** Cents it brings, with goods that are still aboard, the seconds it takes, and both together. */
  gain: number;
  seconds: number;
  score: number;
  /** The best score of a row that begins with what it is doing already. */
  held?: number;
}
/** How far it looks, how many rows it goes on with, and how many things one row can go on with. */
export const DEPTH = 4;
export const WIDTH = 6;
/** Seconds into the future before it stops adding new jobs to a route. */
const HORIZON = 600;
/** Rocks it thinks about at every step, best first, and how many it picks once for all of a plan. */
const LODES = 3;
const PICKED = 8;
const WRECKS = 2;
/** Units it digs in one go before it thinks again. */
export const CHUNK = 100;
/** Seconds that coming alongside and the orders take. */
export const DOCK = 12;
/** Goods aboard count this much of what they are worth: they still have to be sold. */
const LATER = 0.8;
/** A trip to the colony may take this much longer than it reckons. */
export const LONGER = 1.2;
/** Seconds until it thinks again when it has nothing to do. */
const LOOKS = 30;
/** Seconds to spare at the end. Whatever comes later than that comes too late. */
export const SPARE = 20;
/**
 * Seconds in which a list of prices gets over most of what was sold or bought. Measured in the game: the next 80 units of
 * most goods still brought a fifth to a half less several minutes after the first 80 were sold.
 */
const RECOVERS = 600;
/** The same for goods at the colony, which uses them up. */
const USES = 300;
/** Seconds after which the colony still wants a third of the goods that it asks for now. Its needs change, and others bring some. */
const FADES = 300;
/**
 * Fares that nobody takes go up, but it does not reckon with more than this many times the present ones on top. In matches where nobody
 * came they went from 120 to more than 400 credits in 15 minutes.
 */
const RISES = 2.2;
/** Units of ice that it keeps for every bed. They make four times as much water. */
export const ICE_EACH = 2;
/** Something bought to be sold elsewhere has to bring this much more than it costs, for prices change on the way. */
const MARGIN = 1.15;
/** Share of the time that a machine really runs. */
export const RUNS = 0.6;
/** Different goods that it loads at a time. */
const LOADS = 3;
const N = GOODS.length;
const index = Object.fromEntries(GOODS.map((g, i) => [g, i])) as Record<Good, number>;
const FOOD = index.food,
  WATER = index.water,
  ICE = index.ice;
const SIZES = GOODS.map(stackSize);
/** Recipes by the number of the good, with the numbers of what goes into it. Null for ore. */
const MAKES = GOODS.map((g) => {
  const recipe = RECIPES[g as keyof typeof RECIPES] as (typeof RECIPES)[keyof typeof RECIPES] | undefined;
  return recipe ? { output: recipe.output, seconds: recipe.seconds, inputs: (Object.entries(recipe.inputs) as [Good, number][]).map(([h, k]) => [index[h], k] as const) } : null;
});

/** How far it has come in its head. */
export interface Node {
  t: number;
  x: number;
  y: number;
  have: number[];
  /** Units sold at the exchange and at the colony, and bought at both. */
  sold: number[];
  landed: number[];
  bought: number[];
  fetched: number[];
  cash: number;
  /** Exchange proceeds forgone when fetching our own supplies. These do not reduce the cash available to buy more. */
  used: number;
  /** Food and water that the colony has by then, in the order of its `needs`. */
  there: number[];
  /** Units dug out of each rock. */
  dug: Record<number, number>;
  party: Party;
  /** People that went ashore, less those that the colony wants more of since now, and people that it took from each station. */
  settled: number;
  taken: number[];
  /** Wrecks that it took people out of. */
  saved: readonly number[];
  acts: Act[];
}
/** A rock with what is the same about it for all of a plan. */
interface Dig extends Lode {
  list: [good: number, n: number][];
  units: number;
  /** Cents for a unit of what is in it, and units it digs there in a second. */
  each: number;
  speed: number;
}
export interface Model {
  facts: Facts;
  program: Program;
  worth: number[];
  keeps: number[];
  /** All goods, the dearest first. */
  order: number[];
  lodes: Map<number, Dig>;
  /** Seconds for trips that it has worked out already, by load and distance. */
  trips: Map<number, number>;
  /** How people who just came aboard fare, by their number, the time, and the share of their food. */
  fares: Map<number, Trial>;
  /** The share of what the colony asks for now that it goes on asking for. Without it, all of that fades away. */
  lasts?: number;
}
interface Trial {
  needs: Supplies;
  quality: number;
}
export function model(facts: Facts, p: Program = program(facts)): Model {
  const worth = GOODS.map((g) => p.worth[g]);
  const m: Model = { facts, program: p, worth, keeps: GOODS.map((g) => facts.keeps[g] ?? 0), order: GOODS.map((_, i) => i).sort((a, b) => worth[b] - worth[a] || a - b), lodes: new Map(), trips: new Map(), fares: new Map() };
  const { ship } = facts;
  const all = facts.lodes.map((l): Dig => {
    const list = (Object.entries(l.ores) as [Good, number][]).map(([g, n]): [number, number] => [index[g], n]);
    let units = 0,
      value = 0;
    for (const [i, n] of list) (units += n), (value += n * worth[i]);
    // Ore between bare rock takes longer.
    const cuts = ship.cuts * Math.min(1, 0.35 + 1.5 * l.rich);
    return { ...l, list, units, each: units ? value / units : 0, speed: Math.max(0.05, ship.care.measured ? cuts : Math.min(cuts, ship.carries)) };
  });
  // The best ones from where it is, and from the stations. Everything else is too far off or too poor to come up.
  const places = [ship, ...facts.stations];
  const score = (l: Dig) => {
    let best = 0;
    for (const from of places) best = Math.max(best, (l.calm * l.each * Math.min(CHUNK, l.units)) / (distance(from.x, from.y, l.x, l.y) / Math.max(1000, ship.handling.speed) + Math.min(CHUNK, l.units) / l.speed + 10));
    return best;
  };
  const ranked = all.map((l) => ({ l, value: score(l) })).filter(({ value }) => value > 0);
  ranked.sort((a, b) => b.value - a.value || a.l.id - b.l.id);
  for (const { l } of ranked.slice(0, PICKED)) m.lodes.set(l.id, l);
  return m;
}

export const root = ({ facts }: Model): Node => ({
  t: 0,
  x: facts.ship.x,
  y: facts.ship.y,
  have: GOODS.map((g) => facts.aboard[g] ?? 0),
  // What lies at the exchanges already goes to the best bids, before anything that it still brings.
  sold: GOODS.map((g) => Math.max(0, facts.stations.reduce((n, { lying }) => n + (lying[g] ?? 0), 0) - (facts.keeps[g] ?? 0)) + (facts.depth?.waits[g] ?? 0)),
  landed: GOODS.map(() => 0),
  bought: GOODS.map(() => 0),
  fetched: GOODS.map(() => 0),
  cash: 0,
  used: 0,
  there: facts.colony?.needs?.map((need) => need.stock) ?? [],
  dug: {},
  party: facts.party,
  settled: 0,
  taken: facts.stations.map(() => 0),
  saved: [],
  acts: [],
});
const copy = (n: Node, act: Act): Node => ({ ...n, have: n.have.slice(), sold: n.sold.slice(), landed: n.landed.slice(), bought: n.bought.slice(), fetched: n.fetched.slice(), there: n.there.slice(), dug: { ...n.dug }, taken: [...n.taken], acts: [...n.acts, act] });
export function loadOf({ have }: Pick<Node, 'have'>): number {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += have[i];
  return sum;
}
export function slotsOf({ have }: Pick<Node, 'have'>): number {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += Math.ceil(have[i] / SIZES[i]);
  return sum;
}

/** The same ship with another load. */
export function loaded(h: Handling, change: number): Handling {
  const share = h.mass / Math.max(1, h.mass + change * CARGO_MASS);
  return { ...h, mass: h.mass / share, ahead: h.ahead * share, astern: h.astern * share, left: h.left * share, right: h.right * share, speed: topSpeed(h.ahead * share), turn: h.turn * share };
}
/** Real trips take this much longer than the sum, because of rocks and of other ships at the dock. */
const DETOURS = 1.1;
/** It works out trips for loads this far apart, and for distances that grow by this much, and goes in between for the rest. */
const HEAP = 60;
const STEPS = 1.35;
/** Whoever flies: from where, with what, and with how many people. */
type Flyer = Pick<Node, 'x' | 'y' | 'have'> & { party?: { n: number } };
/** Seconds to a place, with what and whom it has aboard at that moment. */
export function trip(m: Model, n: Flyer, to: Place): number {
  const far = Math.max(0, distance(n.x, n.y, to.x, to.y) - to.reach);
  if (far < 2000) return 0;
  const heap = Math.round(loadOf(n) / HEAP);
  const step = Math.floor(Math.log(far / 2000) / Math.log(STEPS));
  const low = 2000 * STEPS ** step;
  const share = (far - low) / (low * (STEPS - 1));
  const laden = !!n.party?.n;
  return timeFor(m, heap, step, laden) * (1 - share) + timeFor(m, heap, step + 1, laden) * share;
}
// Flight time depends only on the pushes, turn and distance. Identical empty hulls come up in many yard comparisons.
// Keep a bounded table of pure results, never a position, price, order or decision from another seat.
const flights = new Map<string, number>();
function timeFor({ facts: { ship }, trips }: Model, heap: number, step: number, laden: boolean): number {
  const key = (heap * 100 + step) * 2 + Number(laden);
  let seconds = trips.get(key);
  if (seconds === undefined) {
    const h = loaded(laden ? ship.laden : ship.handling, heap * HEAP - ship.load);
    const code = `${h.ahead},${h.astern},${h.left},${h.right},${h.turn},${step}`;
    seconds = flights.get(code);
    if (seconds === undefined) {
      seconds = (flightTime(h, 2000 * STEPS ** step) ?? 1e6) * DETOURS;
      if (flights.size >= 4096) flights.clear();
      flights.set(code, seconds);
    }
    trips.set(key, seconds);
  }
  return seconds;
}
/** Its machines work while it does something else, as long as they have what they need. */
function work({ facts, program: { makes } }: Model, n: Node, seconds: number) {
  let time = facts.ship.fabs.length * seconds * RUNS;
  for (const { good } of makes) {
    if (time <= 0) return;
    time -= run(n, index[good], time, 0);
  }
}
/** Makes as much of a good as time and ingredients allow, and says how long that took. */
function run(n: Node, good: number, time: number, deep: number): number {
  const { inputs, output, seconds } = MAKES[good]!;
  const { have } = n;
  let used = 0;
  // What is missing is made first, where that is possible.
  if (deep < 2) for (const [i, k] of inputs) if (have[i] < k * 2 && MAKES[i] && used < time) used += run(n, i, (time - used) / 2, deep + 1);
  let batches = Math.floor((time - used) / seconds);
  for (const [i, k] of inputs) batches = Math.min(batches, Math.floor(have[i] / k));
  if (batches <= 0) return used;
  for (const [i, k] of inputs) have[i] -= k * batches;
  have[good] += output * batches;
  return used + batches * seconds;
}
/** Time goes by: the machines run, and people eat, drink and breathe. */
function pass(m: Model, n: Node, seconds: number) {
  const { colony } = m.facts;
  if (colony) n.settled -= (Math.max(0, n.t + seconds - colony.opens) - Math.max(0, n.t - colony.opens)) * colony.grows;
  colony?.needs?.forEach((need, k) => (n.there[k] = later(need, n.there[k], n.t, seconds)));
  n.t += seconds;
  work(m, n, seconds);
  const calms = Math.min(1, seconds / RECOVERS),
    uses = Math.min(1, seconds / USES);
  for (let i = 0; i < N; i++) {
    if (n.sold[i]) n.sold[i] -= n.sold[i] * calms;
    if (n.bought[i]) n.bought[i] -= n.bought[i] * calms;
    if (n.landed[i]) n.landed[i] -= n.landed[i] * uses;
    if (n.fetched[i]) n.fetched[i] -= n.fetched[i] * uses;
  }
  if (!n.party.n) return;
  const { party, used } = after(n.party, m.facts.ship.care, seconds, { food: n.have[FOOD], water: n.have[WATER] });
  n.party = party;
  n.have[FOOD] -= used.food;
  n.have[WATER] -= used.water;
}
const go = (m: Model, n: Node, to: Place) => {
  pass(m, n, trip(m, n, to));
  n.x = to.x;
  n.y = to.y;
};

/** Include the last walk off the ship, and any wait until the settlement opens. */
export function canArrive(m: Model, n: Node, people: number, boarding = 0): boolean {
  const { colony, left } = m.facts;
  if (!colony?.fares.length) return false;
  const at = n.t + boarding + trip(m, { ...n, party: { n: people } }, colony) * LONGER;
  return Math.max(at, colony.opens) + DOCK + people / colony.walks <= left - SPARE;
}
/** What it would leave aboard when it sells: parts for its rooms, what its people need, and ingredients that are worth more than their price. */
function rest(m: Model, n: Node, i: number): number {
  let keep = m.keeps[i];
  // Ice for the water of the next people.
  if (i === ICE && m.keeps[WATER] && m.facts.ship.care.beds && m.facts.ship.fabs.length) keep += Math.ceil(m.facts.ship.care.beds * ICE_EACH);
  if (n.party.n && m.facts.colony && (i === FOOD || i === WATER)) keep += rations(n.party, m.facts.ship.care, trip(m, n, m.facts.colony) * LONGER)[i === FOOD ? 'food' : 'water'];
  return keep;
}

/** How much of its orders the colony still has so many seconds from now. */
export const stays = ({ lasts = 0 }: Model, seconds: number) => Math.max(lasts, Math.exp(-seconds / FADES));

/** Does one thing, or null when that makes no sense. */
export function apply(m: Model, before: Node, act: Act): Node | null {
  const { facts } = m;
  const n = copy(before, act);
  switch (act.do) {
    case 'dig': {
      const lode = m.lodes.get(act.lode);
      if (!lode || !facts.ship.cuts) return null;
      const gone = n.dug[lode.id] ?? 0;
      const there = lode.units;
      const room = Math.max(0, facts.ship.size - slotsOf(n) - 1) * STACK;
      const units = Math.min(CHUNK, there - gone, room);
      if (units < 8) return null;
      go(m, n, lode);
      for (const [i, k] of lode.list) n.have[i] += (units * k) / there;
      n.dug[lode.id] = gone + units;
      pass(m, n, units / lode.speed);
      // Bolts and strangers cost a part of it.
      if (lode.calm < 1) n.cash -= (1 - lode.calm) * units * 600;
      return n;
    }
    case 'sell': {
      const at = facts.stations[act.station];
      go(m, n, at);
      let moved = 0,
        cash = 0;
      // At the very end only a part of it gets off in time, and that is what brings most.
      const most = Math.floor((facts.left - SPARE - n.t - DOCK - 1) * facts.ship.carries);
      for (const i of m.order) {
        const k = Math.min(Math.floor(n.have[i] - rest(m, n, i)), most - moved);
        if (k < 1) continue;
        const brings = sells(facts, GOODS[i], n.sold[i], k, n.t);
        if (brings <= 0) continue;
        cash += brings;
        moved += k;
        n.sold[i] += k;
        n.have[i] -= k;
      }
      if (moved < 1) return null;
      pass(m, n, DOCK + moved / facts.ship.carries);
      if (n.t > facts.left - SPARE) return null;
      n.cash += cash;
      return n;
    }
    case 'load': {
      if (!facts.colony) return null;
      go(m, n, facts.stations[act.station]);
      let moved = 0;
      for (const [g, k] of Object.entries(act.goods) as [Good, number][]) {
        if (!buy(m, n, index[g], k)) return null;
        moved += k;
      }
      if (slotsOf(n) > facts.ship.size) return null;
      pass(m, n, DOCK + moved / facts.ship.carries);
      return n.t + trip(m, n, facts.colony) + DOCK > facts.left - SPARE ? null : n;
    }
    case 'board': {
      const { colony, ship } = facts;
      const at = facts.stations[act.station];
      const { people } = act;
      if (!colony?.fares.length || people < 1) return null;
      go(m, n, at);
      if (people > roomFor(m, n, act.station)) return null;
      const party = joined(n.party, { n: people, ...FRESH });
      const way = trip(m, { ...n, party }, colony) * LONGER + DOCK;
      if (n.t + way > facts.left - SPARE) return null;
      // Supplies bought ahead are available at that exchange only. Count each stock once per rollout.
      const stored = n.taken[act.station] ? {} : at.lying;
      const need = provisions(m, n, party, way, !n.party.n, stored);
      if (!need) return null;
      const fetch = (i: number, want: number) => {
        const k = Math.min(stored[GOODS[i]] ?? 0, Math.max(0, Math.ceil(want - n.have[i])));
        // Moving our own supplies does not earn their resale value a second time.
        n.used += sells(facts, GOODS[i], Math.max(0, n.sold[i] - k), k, n.t);
        n.have[i] += k;
        return k;
      };
      const fetched = fetch(WATER, need.water) + fetch(FOOD, need.food);
      brew(m, n, need.water);
      const water = Math.ceil(need.water - n.have[WATER]),
        food = Math.ceil(need.food - n.have[FOOD]);
      if ((water > 0 && !buy(m, n, WATER, water)) || (food > 0 && !buy(m, n, FOOD, food))) return null;
      // What is worth least goes ashore if food and water need its place.
      let ashore = 0;
      for (const [g, k] of Object.entries(surplus(m, n, slotsOf(n) - ship.size)) as [Good, number][]) {
        const i = index[g];
        n.cash += sells(facts, g, n.sold[i], k, n.t);
        n.sold[i] += k;
        n.have[i] -= k;
        ashore += k;
      }
      if (slotsOf(n) > ship.size) return null;
      pass(m, n, DOCK + (Math.max(0, water) + Math.max(0, food) + ashore + fetched) / ship.carries + people / colony.walks);
      if (!canArrive(m, n, party.n)) return null;
      n.party = joined(n.party, { n: people, ...FRESH });
      n.taken[act.station] += people;
      return n;
    }
    case 'rescue': {
      const { colony, ship } = facts;
      const wreck = facts.lost.find((l) => l.id === act.rock);
      if (!colony || !wreck || n.saved.includes(wreck.id)) return null;
      go(m, n, wreck);
      const party = { ...wreck.party, n: Math.min(wreck.party.n, ship.care.beds - n.party.n, ship.care.air - n.party.n) };
      const way = trip(m, { ...n, party }, colony) * LONGER + DOCK;
      if (party.n < 1 || n.t + way > facts.left - SPARE) return null;
      // Without water there is no air for them, and nobody sells any out there.
      const all = joined(n.party, party);
      if (rations(all, ship.care, way).water > n.have[WATER]) return null;
      pass(m, n, DOCK + party.n / colony.walks);
      n.party = all;
      n.saved = [...n.saved, wreck.id];
      return n;
    }
    case 'land': {
      const { colony, ship } = facts;
      if (!colony) return null;
      const left = n.t;
      go(m, n, colony);
      if (brews(m)) brewOn(m, n, n.t - left);
      let moved = 0,
        cash = 0;
      const still = stays(m, n.t);
      for (let i = 0; i < N; i++) {
        const g = GOODS[i];
        const k = Math.floor(n.have[i] - m.keeps[i]);
        const need = needFor(colony, i);
        if (need >= 0) {
          if (k < 1) continue;
          const pays = paysThen(m, n, need, 0);
          const takes = Math.min(k, Math.floor(wantsAt(pays, 0)));
          if (takes < 1) continue;
          cash += landed(pays, 0, takes);
          n.there[need] += takes;
          n.landed[i] += takes;
          n.have[i] -= takes;
          moved += takes;
          continue;
        }
        const bids = colony.bids[g];
        if (!bids?.length || k < 1) continue;
        let most = -n.landed[i];
        for (const [, qty] of bids) most += qty * still;
        const takes = Math.min(k, Math.floor(most));
        if (takes < 1) continue;
        cash += landed(bids, n.landed[i], takes);
        n.landed[i] += takes;
        n.have[i] -= takes;
        moved += takes;
      }
      if (!moved && !n.party.n) return null;
      // Whoever comes too early waits aboard.
      if (n.party.n && n.t < colony.opens) pass(m, n, colony.opens - n.t);
      pass(m, n, DOCK + Math.max(moved / ship.carries, n.party.n / colony.walks));
      if (n.t > facts.left - SPARE) return null;
      cash += faresFor(colony, n.settled, n.party.n) * quality(n.party);
      n.settled += n.party.n;
      n.party = NOBODY;
      n.cash += cash;
      // It does not fly back empty if the colony has something that sells for more elsewhere.
      const back = goodsFrom(m, n);
      for (const [g, k] of Object.entries(back) as [Good, number][]) {
        const i = index[g];
        n.cash -= cost(colony.asks[g]!, n.fetched[i], k)!;
        n.fetched[i] += k;
        n.have[i] += k;
        pass(m, n, k / ship.carries);
      }
      return n;
    }
    case 'wait':
      pass(m, n, 30);
      return n;
  }
}
/** The place of a good among those that the colony cannot do without, or -1. */
export const needFor = ({ needs }: ColonyFacts, i: number): number => needs?.findIndex((need) => need.good === i) ?? -1;
/** Seconds until the ship is at the colony with as much as it can load at an exchange, by way of the nearest one. */
function arrival(m: Model, n: Node): number {
  const { colony, stations, ship } = m.facts;
  const units = Math.max(0, ship.size - slotsOf(n) - 1) * SIZES[WATER];
  const have = n.have.slice();
  have[WATER] += units;
  let soon = Infinity;
  for (const at of stations) soon = Math.min(soon, trip(m, n, at) + trip(m, { x: at.x, y: at.y, have }, colony!));
  return soon + DOCK + units / ship.carries;
}
/** What it pays for food or water when a ship gets there after so many seconds more. */
export function paysThen({ facts: { colony } }: Model, n: Node, need: number, seconds: number): Ladder {
  const what = colony!.needs![need];
  return ladderAt(what, colony!.bids[GOODS[what.good]] ?? [], later(what, n.there[need], n.t, seconds), n.t + seconds, n.landed[what.good] >= 1);
}
/** Cents for units or people by a list of prices that ends where demand ends. */
function landed(list: readonly (readonly [number, number])[], before: number, n: number): number {
  let cash = 0,
    skip = before,
    rest = n;
  for (const [price, qty] of list) {
    const there = Math.max(0, qty - skip);
    skip = Math.max(0, skip - qty);
    const take = Math.min(there, rest);
    cash += take * price;
    rest -= take;
    if (rest <= 0) break;
  }
  return cash;
}

/** Cents for people in full health. While the colony waits for some, it offers more for each of the next ones. */
function faresFor({ fares, climbs, replay35 }: ColonyFacts, settled: number, n: number): number {
  if (!fares.length) return 0;
  return landed(fares, Math.max(0, settled), n) + Math.min(Math.max(0, -settled) * climbs, fares[0][0] * (replay35 ? 1.2 : RISES)) * n;
}

/** Cents for everything aboard, if there is still time to sell it. */
export function stockValue(m: Model, n: Node): number {
  const { facts } = m;
  const load = loadOf(n);
  let near = Infinity;
  for (const s of facts.stations) near = Math.min(near, trip(m, n, s));
  const time = facts.left - SPARE - n.t - near - DOCK;
  if (time <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const k = n.have[i];
    if (k <= 0) continue;
    // Many units of the same are worth less, for each one sold makes the next one cheaper.
    const own = sells(facts, GOODS[i], n.sold[i], k, n.t + near + DOCK);
    // A recipe or a remote bid can make ore valuable, but only the exchange is near enough for this sale.
    sum += own;
  }
  return sum * LATER * Math.min(1, (time * facts.ship.carries) / Math.max(1, load));
}
/** What people aboard will still pay, once they are there. */
function partyValue(m: Model, n: Node): number {
  const { colony, ship, left } = m.facts;
  if (!colony || !n.party.n) return 0;
  const way = trip(m, n, colony) + DOCK;
  if (n.t + way > left - SPARE) return 0;
  const growing = Math.max(0, n.t + way - Math.max(n.t, colony.opens));
  return faresFor(colony, n.settled - growing * colony.grows, n.party.n) * quality(after(n.party, ship.care, Math.max(way, colony.opens - n.t), { food: n.have[FOOD], water: n.have[WATER] }).party) * 0.9;
}
export interface Judge {
  /** Cents a second that it earns on average. A row of things that takes longer has to bring that much more. */
  pace: number;
  start: number;
}
/** Money it has made by then, with what is still aboard. */
export const valueOf = (m: Model, n: Node) => n.cash - n.used + stockValue(m, n) + partyValue(m, n);

/** Everything that makes sense from here, not more than about a dozen things. */
export function options(m: Model, n: Node): Act[] {
  const { facts } = m;
  const { ship, colony, stations } = facts;
  const list: Act[] = [];
  const full = slotsOf(n) >= ship.size - 1;
  // With people aboard it does not dig or trade on the way, as long as it can still bring them there. They get hungry.
  const carries = !!colony && n.party.n > 0 && n.t + trip(m, n, colony) + DOCK < facts.left - SPARE;
  if (!full && ship.cuts && !carries) {
    const near = [...m.lodes.values()]
      .map((l) => ({ l, value: lodeValue(m, n, l) }))
      .filter(({ value }) => value > 0)
      .sort((a, b) => b.value - a.value || a.l.id - b.l.id)
      .slice(0, LODES);
    for (const { l } of near) list.push({ do: 'dig', lode: l.id });
  }
  if (!carries && n.party.n < Math.min(ship.care.beds, ship.care.air)) {
    for (const { id } of facts.lost.slice(0, WRECKS)) if (!n.saved.includes(id)) list.push({ do: 'rescue', rock: id });
  }
  const load = loadOf(n);
  const goods = carries ? null : cargoFor(m, n);
  stations.forEach((_, station) => {
    if (load >= (facts.left - n.t <= WIND_DOWN ? 1 : 10) && !carries) list.push({ do: 'sell', station });
    if (!colony) return;
    const people = roomFor(m, n, station);
    if (colony.fares.length && people > 0 && !carries) list.push({ do: 'board', station, people });
    if (goods && !carries) list.push({ do: 'load', station, goods });
  });
  // What it asks for by the time that the ship is there, and not only what it asks for now.
  const takes = (g: Good, i: number) => {
    if (n.have[i] + (i === WATER && colony!.needs && brews(m) ? n.have[ICE] * RECIPES.water.output : 0) <= 9) return false;
    const need = needFor(colony!, i);
    return need < 0 ? !!colony!.bids[g]?.length : wantsAt(paysThen(m, n, need, trip(m, n, colony!)), 0) >= 1;
  };
  if (colony && (n.party.n || GOODS.some(takes))) list.push({ do: 'land' });
  return list;
}
export function lodeValue(m: Model, n: Node, l: Dig): number {
  const units = Math.min(CHUNK, l.units - (n.dug[l.id] ?? 0));
  return units < 8 ? 0 : (l.calm * l.each * units) / (trip(m, n, l) + units / l.speed + 5);
}
/** Its machines make water out of ice, also on the way. */
function brew({ facts }: Model, n: Node, water: number) {
  const batches = facts.ship.fabs.length ? Math.min(Math.ceil((water - n.have[WATER]) / RECIPES.water.output), Math.floor(n.have[ICE])) : 0;
  if (batches <= 0) return;
  n.have[ICE] -= batches;
  n.have[WATER] += batches * RECIPES.water.output;
}
/** One of them makes water for the colony during a trip, no more than it takes and than there is room for. */
function brewOn(m: Model, n: Node, seconds: number) {
  const { ship, colony } = m.facts;
  const need = needFor(colony!, WATER);
  const ice = Math.floor(n.have[ICE] - m.keeps[ICE]);
  if (need < 0 || ice < 1) return;
  const { output, seconds: each } = RECIPES.water;
  const room = Math.max(0, ship.size - slotsOf(n) + Math.floor(ice / SIZES[ICE])) * SIZES[WATER];
  const wants = wantsAt(paysThen(m, n, need, 0), 0) - n.have[WATER];
  const batches = Math.max(0, Math.floor(Math.min(ice, (seconds * RUNS) / each, room / output, wants / output)));
  n.have[ICE] -= batches;
  n.have[WATER] += batches * output;
}
/**
 * Food and water to have aboard for so many people and so long a trip. Without water there is no air, so less than that is
 * no trip at all. Of the rest it takes what there is, and of food as much as pays: hungry people bring less, but on a short
 * trip not by much.
 */
export function provisions(m: Model, n: Pick<Node, 'have' | 'bought' | 'settled' | 'cash'>, party: Party, way: number, fresh = false, stored: Stock = {}): Supplies | null {
  const { asks, ship, colony } = m.facts;
  const { care } = ship;
  /** It can only spend what it has. With less than for a full table it still goes, with a smaller one. */
  let purse = care.replay35 ? Infinity : m.facts.cash + n.cash;
  // It asks the same again and again for people who all come aboard alike.
  const time = Math.ceil(way / 10) * 10;
  const trial = (share: number): Trial => {
    const key = fresh ? party.n * 1e6 + time * 10 + share * 2 : -1;
    let t = m.fares.get(key);
    if (!t || !fresh) {
      const needs = rations(party, care, time);
      t = { needs, quality: quality(after(party, care, time, { food: Math.ceil(needs.food * share), water: needs.water }).party) };
      m.fares.set(key, t);
    }
    return t;
  };
  const all = trial(1).needs;
  const there = n.have[WATER] + (stored.water ?? 0) + (ship.fabs.length ? Math.floor(n.have[ICE]) * RECIPES.water.output : 0) + unsold(asks.water, n.bought[WATER]);
  const breath = Math.ceil((care.airWater * party.n * way * LONGER) / 60);
  if (there < breath) return null;
  const drinks = (k: number) => cost(asks.water, n.bought[WATER], Math.max(0, k - (there - unsold(asks.water, n.bought[WATER])))) ?? Infinity;
  let water = Math.min(all.water, Math.floor(there));
  if (!care.replay35) {
    if (drinks(water) > purse) water = breath;
    purse -= drinks(water);
    if (purse < 0) return null;
  }
  const owned = n.have[FOOD] + (stored.food ?? 0);
  const most = Math.min(all.food, Math.floor(owned + unsold(asks.food, n.bought[FOOD])));
  let best = care.replay35 ? most : Math.min(most, Math.floor(owned)),
    pays = -Infinity;
  for (const share of [1, 0.5, 0]) {
    const food = Math.ceil(most * share);
    const costs = cost(asks.food, n.bought[FOOD], Math.max(0, food - owned)) ?? Infinity;
    if (costs > purse) continue;
    const brings = faresFor(colony!, n.settled, party.n) * (most === all.food && water === all.water ? trial(share).quality : quality(after(party, care, way, { food, water }).party)) - costs;
    if (brings > pays) [best, pays] = [food, brings];
  }
  return { food: best, water };
}
/** Goods to put ashore so that so many slots are free, those that are worth least first. */
export function surplus(m: Model, n: Pick<Node, 'have'>, slots: number): Stock {
  const goods: Stock = {};
  if (slots <= 0) return goods;
  const stacks = n.have
    .flatMap((k, i) => (i === FOOD || i === WATER || k - m.keeps[i] < 1 ? [] : [{ i, each: m.worth[i] * Math.min(SIZES[i], k) }]))
    .sort((a, b) => a.each - b.each || a.i - b.i);
  let left = slots;
  for (const { i } of stacks) {
    if (left <= 0) break;
    const most = Math.floor(n.have[i] - m.keeps[i]);
    const all = Math.ceil(n.have[i] / SIZES[i]);
    // The last stack is seldom a full one, and that goes first.
    let k = Math.min(most, n.have[i] - (all - 1) * SIZES[i]);
    let free = k > 0 ? 1 : 0;
    while (free < left && k + SIZES[i] <= most) (k += SIZES[i]), free++;
    if (Math.floor(k) < 1) continue;
    goods[GOODS[i]] = Math.ceil(k);
    left -= free;
  }
  return goods;
}
function unsold(list: Ladder, before: number): number {
  let sum = 0;
  for (const [, qty] of list) sum += qty;
  return sum - before;
}
/** Beds for people of that station: free ones with air, and somebody to sleep in them by then. */
export function roomFor({ facts: { ship, stations } }: Model, n: Node, station: number): number {
  const { care } = ship;
  const { waiting, comes } = stations[station];
  return Math.floor(Math.min(care.beds - n.party.n, care.air - n.party.n, waiting + comes * n.t - n.taken[station]));
}
/** Takes goods from the exchange if there are so many and it can pay for them. */
function buy({ facts }: Model, n: Node, i: number, k: number): boolean {
  const price = cost(facts.asks[GOODS[i]], n.bought[i], k);
  if (price === null || price > facts.cash + n.cash) return false;
  n.cash -= price;
  n.bought[i] += k;
  n.have[i] += k;
  return true;
}
/** Whether it has a machine that can make water on the way to a colony that needs some. */
const brews = ({ facts: { ship, colony } }: Model): boolean => ship.fabs.length > 0 && !!colony?.needs;
interface Ware {
  good: Good;
  asks: Ladder;
  /** Units that are gone already from what the other side sells and buys. */
  gone: number;
  bid: number;
  wants: number;
  /** What the other side pays for one unit after the other, and units of that which are spoken for. */
  bids?: Ladder;
  spoken?: number;
  /** Units in a slot, if what is made of it on the way takes more room than it does. */
  size?: number;
}
/** The price at some place in a list, and units until the next price. */
function levelAt(list: Ladder, before: number): readonly [price: number, qty: number] | null {
  let to = 0;
  for (const [price, qty] of list) if ((to += qty) - before >= 1e-6) return [price, to - before];
  return null;
}
/** Units of a good that still bring more than they cost, along both lists at once, with the cents for them and what they bring on top. */
function pays({ asks, gone, spoken = 0, wants }: Ware, bids: Ladder, most: number, cash: number): { k: number; price: number; gain: number } {
  let k = 0,
    price = 0,
    gain = 0;
  while (k < most) {
    const ask = levelAt(asks, gone + k),
      bid = levelAt(bids, spoken + k);
    if (!ask || !bid || bid[0] <= ask[0] * MARGIN) break;
    const n = Math.floor(Math.min(Math.ceil(Math.min(ask[1], bid[1])), most - k, wants - k, (cash - price) / ask[0]));
    if (n < 1) break;
    k += n;
    price += n * ask[0];
    gain += n * (bid[0] - ask[0]);
  }
  return { k, price, gain };
}
/** The same choice by what whole loads cost and bring, and not by the best price on each side. */
function pickDeep(wares: Ware[], slots: number, cash: number): Stock {
  const goods: Stock = {};
  let room = slots;
  while (room >= 1 && Object.keys(goods).length < LOADS) {
    let best: { good: Good; k: number; price: number; slots: number } | null = null,
      most = 0;
    for (const w of wares) {
      if (goods[w.good] || !w.bids || w.wants < 1 || !w.asks.length) continue;
      const size = w.size ?? SIZES[index[w.good]];
      const { k, price, gain } = pays(w, w.bids, Math.floor(room * size), cash);
      const each = gain / Math.max(1, Math.ceil(k / size));
      if (k >= 2 && each > most) (most = each), (best = { good: w.good, k, price, slots: Math.ceil(k / size) });
    }
    if (!best) break;
    goods[best.good] = best.k;
    cash -= best.price;
    room -= best.slots;
  }
  return goods;
}
/** What of these goods is worth taking along, the best first, for as much room and money as there is. */
function pick(wares: Ware[], slots: number, cash: number, deep = false): Stock {
  if (deep) return pickDeep(wares, slots, cash / 1.1);
  let room = slots;
  const best = wares
    .flatMap((w) => (w.asks.length && w.wants > 0 && w.bid > w.asks[0][0] * MARGIN ? [{ ...w, size: w.size ?? SIZES[index[w.good]], each: (w.bid - w.asks[0][0]) * (w.size ?? SIZES[index[w.good]]) }] : []))
    .sort((a, b) => b.each - a.each || index[a.good] - index[b.good]);
  const goods: Stock = {};
  for (const { good, asks, gone, bid, wants, size } of best) {
    if (room < 1 || Object.keys(goods).length >= LOADS) break;
    // Only as far up the list as that still pays.
    const cheap = asks.filter(([price]) => bid > price * MARGIN);
    const k = Math.floor(Math.min(wants, unsold(cheap, gone), room * size, cash / 1.1 / cheap[cheap.length - 1][0]));
    const price = k >= 2 ? cost(asks, gone, k) : null;
    if (price === null || price > cash) continue;
    goods[good] = k;
    room -= Math.ceil(k / size);
    cash -= price;
  }
  return goods;
}
/** What it could buy at an exchange and sell to the colony for more. */
export function cargoFor(m: Model, n: Node): Stock | null {
  const { colony, ship, cash, asks, buys } = m.facts;
  const room = ship.size - slotsOf(n) - 1;
  if (!colony || !buys || room < 1) return null;
  const wares = (Object.entries(colony.bids) as [Good, Ladder][]).flatMap(([good, bids]): Ware[] => {
    const i = index[good];
    if (needFor(colony, i) >= 0) return [];
    return [{ good, asks: asks[good], gone: n.bought[i], bid: bids[0]?.[0] ?? 0, wants: unsold(bids, n.landed[i]) - n.have[i], bids, spoken: n.landed[i] + n.have[i] }];
  });
  // Food and water by what is left when the ship gets there, also when nobody asks for any now.
  if (colony.needs?.length) {
    const seconds = arrival(m, n);
    colony.needs.forEach((need, k) => {
      const i = need.good;
      const pays = paysThen(m, n, k, seconds);
      if (!pays.length) return;
      const ware = (g: Good, each: number): Ware[] => {
        const list = asks[g];
        if (!list.length) return [];
        const wants = (wantsAt(pays, (list[0][0] / each) * MARGIN) - n.have[i]) / each - (each > 1 ? n.have[index[g]] : 0);
        const spoken = (n.have[i] + (each > 1 ? n.have[index[g]] * each : 0)) / each;
        return [{ good: g, asks: list, gone: n.bought[index[g]], bid: pays[0][0] * each, wants, size: SIZES[i] / each, bids: pays.map(([price, qty]) => [price * each, qty / each] as const), spoken }];
      };
      const worth = (w: Ware) => Math.min(w.wants, unsold(w.asks, w.gone), room * w.size!) * (w.bid - w.asks[0][0]);
      // Water as it is, or ice for its machines to make water of on the way, whichever brings more. The colony wants no more of it either way.
      const [best] = [...ware(GOODS[i], 1), ...(i === WATER && brews(m) ? ware('ice', RECIPES.water.output) : [])].sort((a, b) => worth(b) - worth(a));
      if (best) wares.push(best);
    });
  }
  const goods = pick(wares, room, cash + n.cash, !!m.facts.depth);
  return Object.keys(goods).length ? goods : null;
}
/** What it could buy at the colony and sell at the exchange for more. */
export function goodsFrom(m: Model, n: Node): Stock {
  const { colony, ship, cash, stations, depth } = m.facts;
  // By the time that it is back there.
  const back = depth ? n.t + DOCK + Math.min(...stations.map((at) => trip(m, n, at))) : 0;
  const wares = (Object.entries(colony!.asks) as [Good, Ladder][]).map(([good, asks]): Ware => {
    const i = index[good];
    const bids = bidsBy(m.facts, good, back);
    return { good, asks, gone: n.fetched[i], bid: bids[0]?.[0] ?? 0, wants: unsold(bids, n.sold[i]) - n.have[i], bids, spoken: n.sold[i] + n.have[i] };
  });
  return pick(wares, ship.size - slotsOf(n) - 1, cash + n.cash, !!depth);
}

/**
 * Seconds until everything aboard is money and the ship is back where there is something to do. A row of things that ends
 * far out or with a full hold costs that as well, or digging would always look better than selling.
 */
export function closing(m: Model, n: Node): number {
  const { colony, stations, left, ship } = m.facts;
  const home = (from: Flyer) => {
    let near = Infinity;
    for (const s of stations) near = Math.min(near, trip(m, from, s));
    return near;
  };
  let time = 0;
  if (colony && n.party.n) time = trip(m, n, colony) + DOCK + n.party.n / colony.walks + home({ x: colony.x, y: colony.y, have: n.have });
  else {
    const load = loadOf(n);
    const out = colony && distance(n.x, n.y, colony.x, colony.y) <= colony.reach + 1000;
    if (load >= 10) time = home(n) + DOCK + load / ship.carries;
    else if (out) time = home(n);
  }
  return Math.max(0, Math.min(time, left - n.t));
}
const finish = (m: Model, n: Node, { pace, start }: Judge): Plan => {
  const gain = valueOf(m, n) - start;
  const seconds = n.t + closing(m, n);
  return { acts: n.acts, gain, seconds, score: gain - pace * seconds };
};
interface Search {
  /** What it is doing right now. */
  doing?: Act;
  /** Not from where the ship is, but from some later moment. */
  from?: Node;
  depth?: number;
  width?: number;
}
/** The best row of things to do from here on, or null when there is nothing to do at all. */
export function plan(m: Model, pace: number, { doing, from = root(m), depth: deep = DEPTH, width = WIDTH }: Search = {}): Plan | null {
  // A fare is earned only on arrival. Charging the ship for passengers already aboard
  // would make even an immediate landing look unprofitable after the food and water.
  const judge = { pace, start: from.cash - from.used + stockValue(m, from) };
  let best: Plan | null = null,
    /** What brings most a second. */
    quick: Plan | null = null,
    held = -Infinity;
  const goesOn = (act: Act) => !!doing && act.do === doing.do && ('lode' in act ? act.lode === (doing as typeof act).lode : !('station' in act) || act.station === (doing as typeof act).station);
  let front = [from];
  for (let depth = 0; depth < deep && front.length; depth++) {
    const next: { n: Node; p: Plan }[] = [];
    for (const n of front)
      for (const act of options(m, n)) {
        const to = apply(m, n, act);
        if (!to || to.t > m.facts.left - SPARE) continue;
        const p = finish(m, to, judge);
        // A long last leg still gets valued. It cannot start another job beyond the horizon.
        if (depth + 1 < deep && to.t < from.t + HORIZON) next.push({ n: to, p });
        if (doing && goesOn(p.acts[0])) held = Math.max(held, p.score);
        if (!best || p.score > best.score + 1e-6) best = p;
        if (p.gain > 0 && (!quick || p.gain * quick.seconds > quick.gain * p.seconds * (1 + 1e-9))) quick = p;
      }
    if (!next.length) break;
    next.sort((a, b) => b.p.score - a.p.score);
    front = spreadOut(next, width, from.acts.length);
  }
  // If it takes its time to be worth more than anything brings, a short errand for nothing would look best and it would never leave.
  if (!m.facts.ship.care.replay35 && best && best.score < 0 && quick) best = quick;
  // Nothing is better than something that brings nothing.
  return best && best.gain > 0 ? { ...best, held } : null;
}
/**
 * A trip with people that should not wait any longer. The search looks at one trip and always finds one more rock to dig before it, for
 * people pay more the later they come. But a match has room for only so many trips. This says when the job that it would rather do
 * first takes one of them away, and the trip pays more a second than the ship has really `earned` lately.
 */
export function callsNow(m: Model, best: Plan | null, earned: number): Plan | null {
  const { colony, left } = m.facts;
  if (!colony?.fares.length || m.facts.party.n || best?.acts[0].do === 'board') return null;
  const from = root(m);
  const start = stockValue(m, from);
  let trip: Plan | null = null,
    there = 0;
  for (const act of options(m, from)) {
    if (act.do !== 'board') continue;
    const boarded = apply(m, from, act);
    const landed = boarded && apply(m, boarded, { do: 'land' });
    if (!landed) continue;
    const gain = valueOf(m, landed) - start,
      seconds = landed.t + closing(m, landed);
    if (trip && gain / seconds <= trip.gain / trip.seconds) continue;
    trip = { acts: [act], gain, seconds, score: gain - earned * seconds };
    there = landed.t;
  }
  if (!trip || trip.score <= 0) return null;
  /** Trips that still fit in after some other job. The last one does not have to come back. */
  const trips = (after: number) => Math.floor((left - SPARE - after - there * LONGER) / (trip!.seconds * LONGER)) + 1;
  const first = best && apply(m, from, best.acts[0]);
  return trips(first ? first.t : LOOKS) < trips(0) ? trip : null;
}
/** Not all of the best rows may begin the same way, or a longer trip that pays later is gone before anybody sees that. */
function spreadOut(list: { n: Node; p: Plan }[], width: number, first: number): Node[] {
  const front: Node[] = [];
  const kinds = new Map<string, number>();
  for (const { n } of list) {
    const last = n.acts[n.acts.length - 1];
    const key = n.acts[first].do + last.do + ('station' in last ? last.station : '');
    const k = kinds.get(key) ?? 0;
    if (k >= 3) continue;
    kinds.set(key, k + 1);
    front.push(n);
    if (front.length >= width) break;
  }
  return front;
}
/** The simple way, to compare with: whatever brings most a second by itself, without a thought for what comes after it. */
export function greedy(m: Model): Plan | null {
  const n = root(m);
  const judge = { pace: 0, start: n.cash - n.used + stockValue(m, n) };
  let best: Plan | null = null;
  for (const act of options(m, n)) {
    const to = apply(m, n, act);
    if (!to || to.t > m.facts.left - SPARE) continue;
    const p = finish(m, to, judge);
    p.score = p.gain / Math.max(10, p.seconds);
    if (!best || p.score > best.score) best = p;
  }
  return best;
}
/** Things in a row that it thinks through at most to find out what a ship is good for, and how it looks for each of them. */
const TURNS = 7;
const QUICK = { depth: 3, width: 3 };
/** The ship empty at a station. Two ships can only be compared if both begin alike, and not one with a full hold. */
export function start(m: Model): Node {
  const { stations, ship } = m.facts;
  const at = stations.reduce((a, b) => (distance(b.x, b.y, ship.x, ship.y) < distance(a.x, a.y, ship.x, ship.y) ? b : a));
  return { ...root(m), x: at.x, y: at.y, have: GOODS.map(() => 0), party: NOBODY };
}
/** A ship on its way through the next minutes, in the head of a rival. Plain data, so that it can go on with it later. */
export interface Outlook {
  n: Node;
  /** What it was worth at the beginning, and when that was. */
  before: number;
  begins: number;
  until: number;
  turns: number;
  over: boolean;
}
/** It begins so many seconds from now, when that ship stands. */
export function outlook(m: Model, seconds: number, begins = 0): Outlook {
  const n = start(m);
  pass(m, n, begins);
  return { n, before: valueOf(m, n), begins, until: Math.min(begins + seconds, m.facts.left - SPARE), turns: 0, over: false };
}
/** Goes on with it for some turns. What the ship would do is thought through one thing after the other, as in a match. */
export function goOn(m: Model, pace: number, look: Outlook, turns: number): Outlook {
  let { n } = look;
  for (let i = 0; i < turns; i++) {
    if (look.turns + i >= TURNS || n.t >= look.until) return { ...look, n, over: true };
    const next = plan(m, pace, { ...QUICK, from: n });
    if (!next || next.gain <= 0) return { ...look, n, over: true };
    // Two things of every plan, for the second one seldom changes.
    let to: Node | null = n;
    for (const act of next.acts.slice(n.acts.length, n.acts.length + 2)) if (to === n || to!.t < look.until) to = apply(m, to!, act) ?? to;
    if (to === n) return { ...look, n, over: true };
    n = to!;
  }
  return { ...look, n, turns: look.turns + turns, over: look.turns + turns >= TURNS || n.t >= look.until };
}
/**
 * Cents a second that a ship earns if it goes on like this for some minutes. Prices fall by what it sells and come back
 * slowly, so this is far less than the best thing of the moment brings.
 */
export const earns = (m: Model, { n, before, begins, until }: Outlook) => Math.max(0, valueOf(m, n) - before) / Math.max(until - begins, n.t + closing(m, n) - begins, 60);
/** All of it at once. */
export const rate = (m: Model, pace: number, seconds: number) => earns(m, goOn(m, pace, outlook(m, seconds), TURNS));
