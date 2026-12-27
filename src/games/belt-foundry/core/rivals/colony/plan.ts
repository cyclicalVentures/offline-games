import { CARGO_MASS, GOODS, MODULES, RECIPES, distance, flightTime, type Good, type Handling, type ModuleDef, type Stock } from '../../../shared';
import type { Facts, Lode, Party, Place } from './facts';
import { LIVING, after, joined, quality, rations } from './people';
import { cost, proceeds } from './prices';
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
/** Rocks it thinks about at every step, best first, and how many it picks once for all of a plan. */
const LODES = 3;
const PICKED = 8;
/** Units it digs in one go before it thinks again. */
const CHUNK = 100;
/** Seconds that coming alongside and the orders take. */
const DOCK = 12;
/** Goods aboard count this much of what they are worth: they still have to be sold. */
const LATER = 0.8;
/** Seconds to spare at the end. Whatever comes later than that comes too late. */
const SPARE = 20;
/** Fewer people than this are not worth the trip, and seconds it takes them for one that waits. */
const N = GOODS.length;
const index = Object.fromEntries(GOODS.map((g, i) => [g, i])) as Record<Good, number>;
export const FOOD = 'food' as Good;
export const WATER = 'water' as Good;
const stackOf = (MODULES.storage as ModuleDef).storage!.size;
/** Units of a good to a stack. */
export const stack = (g: Good) => (g === FOOD || g === WATER ? 5 : stackOf);

interface Node {
  t: number;
  x: number;
  y: number;
  have: number[];
  /** Units sold at the exchange and at the colony, and bought. */
  sold: number[];
  landed: number[];
  bought: number[];
  cash: number;
  /** Units dug out of each rock. */
  dug: Record<number, number>;
  party: Party;
  /** People that went ashore, and that it took from each station. */
  settled: number;
  taken: number[];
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
  lodes: Map<number, Dig>;
}
export function model(facts: Facts, p: Program = program(facts)): Model {
  const worth = GOODS.map((g) => p.worth[g]);
  const m: Model = { facts, program: p, worth, keeps: GOODS.map((g) => facts.keeps[g] ?? 0), lodes: new Map() };
  const { ship } = facts;
  const all = facts.lodes.map((l): Dig => {
    const list = (Object.entries(l.ores) as [Good, number][]).map(([g, n]): [number, number] => [index[g], n]);
    let units = 0,
      value = 0;
    for (const [i, n] of list) (units += n), (value += n * worth[i]);
    // Ore between bare rock takes longer.
    return { ...l, list, units, each: units ? value / units : 0, speed: Math.max(0.05, Math.min(ship.cuts * Math.min(1, 0.35 + 1.5 * l.rich), ship.carries)) };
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

const root = ({ facts }: Model): Node => ({
  t: 0,
  x: facts.ship.x,
  y: facts.ship.y,
  have: GOODS.map((g) => facts.aboard[g] ?? 0),
  sold: GOODS.map(() => 0),
  landed: GOODS.map(() => 0),
  bought: GOODS.map(() => 0),
  cash: 0,
  dug: {},
  party: facts.party,
  settled: 0,
  taken: facts.stations.map(() => 0),
  acts: [],
});
const copy = (n: Node, act: Act): Node => ({ ...n, have: [...n.have], sold: [...n.sold], landed: [...n.landed], bought: [...n.bought], dug: { ...n.dug }, taken: [...n.taken], acts: [...n.acts, act] });
const loadOf = (n: Node) => n.have.reduce((a, b) => a + b, 0);
const slotsOf = (n: Node) => n.have.reduce((a, k, i) => a + Math.ceil(k / stack(GOODS[i])), 0);

/** The same ship with another load. */
export function loaded(h: Handling, change: number): Handling {
  const share = h.mass / Math.max(1, h.mass + change * CARGO_MASS);
  return { ...h, mass: h.mass / share, ahead: h.ahead * share, speed: h.speed * share, turn: h.turn * share };
}
/** Seconds to a place, with what is aboard at that moment. */
export function trip({ facts: { ship } }: Model, n: Pick<Node, 'x' | 'y' | 'have'>, to: Place): number {
  const far = Math.max(0, distance(n.x, n.y, to.x, to.y) - to.reach);
  if (far < 2000) return 0;
  return flightTime(loaded(ship.handling, n.have.reduce((a, b) => a + b, 0) - ship.load), far) ?? 1e6;
}
/** Its machines work while it does something else, as long as they have what they need. */
function work({ facts, program: { makes } }: Model, n: Node, seconds: number) {
  let time = facts.ship.fabs.length * seconds * 0.6;
  for (const { good } of makes) {
    if (time <= 0) return;
    time -= run(n, good, time, 0);
  }
}
/** Makes as much of a good as time and ingredients allow, and says how long that took. */
function run(n: Node, good: Good, time: number, deep: number): number {
  const recipe = RECIPES[good as keyof typeof RECIPES];
  let used = 0;
  // What is missing is made first, where that is possible.
  if (deep < 2)
    for (const [g, k] of Object.entries(recipe.inputs) as [Good, number][])
      if (n.have[index[g]] < k * 2 && RECIPES[g as keyof typeof RECIPES] && used < time) used += run(n, g, (time - used) / 2, deep + 1);
  let batches = Math.floor((time - used) / recipe.seconds);
  for (const [g, k] of Object.entries(recipe.inputs) as [Good, number][]) batches = Math.min(batches, Math.floor(n.have[index[g]] / k));
  if (batches <= 0) return used;
  for (const [g, k] of Object.entries(recipe.inputs) as [Good, number][]) n.have[index[g]] -= k * batches;
  n.have[index[good]] += recipe.output * batches;
  return used + batches * recipe.seconds;
}
/** Time goes by: the machines run, and people eat, drink and breathe. */
function pass(m: Model, n: Node, seconds: number) {
  n.t += seconds;
  work(m, n, seconds);
  if (!n.party.n) return;
  const { care } = m.facts.ship;
  const need = rations(seconds, care);
  const eat = Math.min(n.have[index[FOOD]] ?? 0, need.food * n.party.n),
    drink = Math.min(n.have[index[WATER]] ?? 0, need.water * n.party.n);
  n.party = after(n.party, care, seconds, need.food ? eat / (need.food * n.party.n) : 1, need.water ? drink / (need.water * n.party.n) : 1);
  if (index[FOOD] !== undefined) n.have[index[FOOD]] -= eat;
  if (index[WATER] !== undefined) n.have[index[WATER]] -= drink;
}
const go = (m: Model, n: Node, to: Place) => {
  pass(m, n, trip(m, n, to));
  n.x = to.x;
  n.y = to.y;
};
/** What it would leave aboard when it sells: parts for its rooms, what its people need, and ingredients that are worth more than their price. */
function rest(m: Model, n: Node, i: number): number {
  const g = GOODS[i];
  let keep = m.keeps[i];
  if (n.party.n && m.facts.colony && (g === FOOD || g === WATER)) keep += rations(trip(m, n, m.facts.colony) * 1.3, m.facts.ship.care)[g as 'food' | 'water'] * n.party.n;
  return keep;
}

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
      const room = Math.max(0, facts.ship.size - slotsOf(n) - 1) * stackOf;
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
      for (let i = 0; i < N; i++) {
        const k = Math.floor(n.have[i] - rest(m, n, i));
        if (k < 1) continue;
        const brings = proceeds(facts.bids[GOODS[i]], GOODS[i], n.sold[i], k);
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
      const at = facts.stations[act.station];
      if (!facts.colony) return null;
      go(m, n, at);
      let moved = 0;
      for (const [g, k] of Object.entries(act.goods) as [Good, number][]) {
        const price = cost(facts.asks[g], n.bought[index[g]], k);
        if (price === null || price > facts.cash + n.cash) return null;
        n.cash -= price;
        n.bought[index[g]] += k;
        n.have[index[g]] += k;
        moved += k;
      }
      if (slotsOf(n) > facts.ship.size) return null;
      pass(m, n, DOCK + moved / facts.ship.carries);
      return n;
    }
    case 'board': {
      const { colony, ship } = facts;
      const at = facts.stations[act.station];
      const { people } = act;
      if (!colony || people < 1 || people + n.party.n > ship.care.beds || people > at.waiting - n.taken[act.station]) return null;
      go(m, n, at);
      const way = trip(m, n, colony) * 1.25 + 20;
      if (n.t + way > facts.left - SPARE) return null;
      let moved = 0;
      // Rations for the way, bought where people come aboard.
      const need = rations(way, ship.care);
      for (const g of [FOOD, WATER]) {
        const i = index[g];
        if (i === undefined) continue;
        const k = Math.ceil(need[g as 'food' | 'water'] * (people + n.party.n) - n.have[i]);
        if (k <= 0) continue;
        const price = cost(facts.asks[g] ?? [], n.bought[i], k);
        if (price === null || price > facts.cash + n.cash) return null;
        n.cash -= price;
        n.bought[i] += k;
        n.have[i] += k;
        moved += k;
      }
      if (slotsOf(n) > ship.size) return null;
      pass(m, n, DOCK + Math.max(moved / ship.carries, people / colony.walks));
      n.party = joined(n.party, { n: people, ...LIVING.start });
      n.taken[act.station] += people;
      return n;
    }
    case 'land': {
      const { colony, ship } = facts;
      if (!colony) return null;
      go(m, n, colony);
      let moved = 0,
        cash = 0;
      for (let i = 0; i < N; i++) {
        const g = GOODS[i];
        const bids = colony.bids[g];
        const k = Math.floor(n.have[i] - m.keeps[i]);
        if (!bids?.length || k < 1) continue;
        let most = -n.landed[i];
        for (const [, qty] of bids) most += qty;
        const takes = Math.min(k, most);
        if (takes < 1) continue;
        cash += landed(bids, n.landed[i], takes);
        n.landed[i] += takes;
        n.have[i] -= takes;
        moved += takes;
      }
      if (!moved && !n.party.n) return null;
      pass(m, n, DOCK + Math.max(moved / ship.carries, n.party.n / colony.walks));
      if (n.t > facts.left - SPARE) return null;
      cash += landed(colony.fares, n.settled, n.party.n) * quality(n.party);
      n.settled += n.party.n;
      n.party = { n: 0, health: 0, happiness: 0 };
      n.cash += cash;
      return n;
    }
    case 'wait':
      pass(m, n, 30);
      return n;
  }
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

/** Cents for everything aboard, if there is still time to sell it. */
function stockValue(m: Model, n: Node): number {
  const { facts, worth } = m;
  const load = loadOf(n);
  let near = Infinity;
  for (const s of facts.stations) near = Math.min(near, trip(m, n, s));
  if (n.t + near + DOCK + (load / facts.ship.carries) * 0.7 > facts.left - SPARE) return 0;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const k = n.have[i];
    if (k <= 0) continue;
    // Many units of the same are worth less, for each one sold makes the next one cheaper.
    const own = proceeds(facts.bids[GOODS[i]], GOODS[i], n.sold[i], k);
    sum += Math.max(own, Math.min(k, 40) * worth[i]);
  }
  return sum * LATER;
}
/** What people aboard will still pay, once they are there. */
function partyValue(m: Model, n: Node): number {
  const { colony, ship, left } = m.facts;
  if (!colony || !n.party.n) return 0;
  const way = trip(m, n, colony) + DOCK;
  if (n.t + way > left - SPARE) return 0;
  return landed(colony.fares, n.settled, n.party.n) * quality(after(n.party, ship.care, way)) * 0.9;
}
export interface Judge {
  /** Cents a second that it earns on average. A row of things that takes longer has to bring that much more. */
  pace: number;
  start: number;
}
const gainOf = (m: Model, n: Node, start: number) => n.cash + stockValue(m, n) + partyValue(m, n) - start;
export const startOf = (m: Model) => {
  const n = root(m);
  return stockValue(m, n) + partyValue(m, n);
};

/** Everything that makes sense from here, not more than about a dozen things. */
export function options(m: Model, n: Node): Act[] {
  const { facts } = m;
  const { ship, colony, stations } = facts;
  const list: Act[] = [];
  const full = slotsOf(n) >= ship.size - 1;
  if (!full && ship.cuts) {
    const near = [...m.lodes.values()]
      .map((l) => ({ l, value: lodeValue(m, n, l) }))
      .filter(({ value }) => value > 0)
      .sort((a, b) => b.value - a.value || a.l.id - b.l.id)
      .slice(0, LODES);
    for (const { l } of near) list.push({ do: 'dig', lode: l.id });
  }
  const load = loadOf(n);
  stations.forEach((_, station) => {
    if (load >= 10) list.push({ do: 'sell', station });
    if (!colony) return;
    const free = ship.care.beds - n.party.n;
    const most = Math.min(free, stations[station].waiting - n.taken[station]);
    if (most > 0) list.push({ do: 'board', station, people: most });
    const goods = cargoFor(m, n);
    if (goods) list.push({ do: 'load', station, goods });
  });
  if (colony && (n.party.n || GOODS.some((g, i) => colony.bids[g]?.length && n.have[i] > 9))) list.push({ do: 'land' });
  return list;
}
function lodeValue(m: Model, n: Node, l: Dig): number {
  const units = Math.min(CHUNK, l.units - (n.dug[l.id] ?? 0));
  return units < 8 ? 0 : (l.calm * l.each * units) / (trip(m, n, l) + units / l.speed + 5);
}
/** What it could buy at a station and sell to the colony for more, the best first, as much as fits in. */
function cargoFor(m: Model, n: Node): Stock | null {
  const { facts } = m;
  const { colony, ship } = facts;
  let room = ship.size - slotsOf(n) - 1,
    cash = facts.cash + n.cash;
  if (!colony || room < 1) return null;
  const list = (Object.entries(colony.bids) as [Good, readonly (readonly [number, number])[]][])
    .flatMap(([good, bids]) => {
      const ask = facts.asks[good][0]?.[0];
      const [bid] = bids;
      return ask && bid && bid[0] > ask * 1.15 ? [{ good, each: (bid[0] - ask) * stack(good), qty: bids.reduce((a, [, k]) => a + k, 0) - n.landed[index[good]] - n.have[index[good]] }] : [];
    })
    .sort((a, b) => b.each - a.each || index[a.good] - index[b.good]);
  const goods: Stock = {};
  for (const { good, qty } of list) {
    const asks = facts.asks[good];
    const there = asks.reduce((a, [, k]) => a + k, 0) - n.bought[index[good]];
    const k = Math.floor(Math.min(qty, there, room * stack(good), (cash * 0.9) / asks[0][0] / 1.3));
    if (k < 5) continue;
    const price = cost(asks, n.bought[index[good]], k);
    if (price === null || price > cash) continue;
    goods[good] = k;
    room -= Math.ceil(k / stack(good));
    cash -= price;
    if (room < 1 || Object.keys(goods).length >= 3) break;
  }
  return Object.keys(goods).length ? goods : null;
}

const finish = (m: Model, n: Node, { pace, start }: Judge): Plan => {
  const gain = gainOf(m, n, start);
  return { acts: n.acts, gain, seconds: n.t, score: gain - pace * n.t };
};
/** The best row of things to do from here on, or null when there is nothing to do at all. */
export function plan(m: Model, pace: number, doing?: Act): Plan | null {
  const judge = { pace, start: startOf(m) };
  let best: Plan | null = null,
    held = -Infinity;
  const goesOn = (act: Act) => !!doing && act.do === doing.do && ('lode' in act ? act.lode === (doing as typeof act).lode : !('station' in act) || act.station === (doing as typeof act).station);
  let front = [root(m)];
  for (let depth = 0; depth < DEPTH && front.length; depth++) {
    const next: { n: Node; p: Plan }[] = [];
    for (const n of front)
      for (const act of options(m, n)) {
        const to = apply(m, n, act);
        if (!to || to.t > m.facts.left - SPARE) continue;
        const p = finish(m, to, judge);
        next.push({ n: to, p });
        if (goesOn(p.acts[0])) held = Math.max(held, p.score);
        if (!best || p.score > best.score + 1e-6) best = p;
      }
    next.sort((a, b) => b.p.score - a.p.score);
    front = spreadOut(next);
  }
  return best && { ...best, held };
}
/** Not all of the best rows may begin the same way, or a longer trip that pays later is gone before anybody sees that. */
function spreadOut(list: { n: Node; p: Plan }[]): Node[] {
  const front: Node[] = [];
  const kinds = new Map<string, number>();
  for (const { n } of list) {
    const last = n.acts[n.acts.length - 1];
    const key = n.acts[0].do + last.do + ('station' in last ? last.station : '');
    const k = kinds.get(key) ?? 0;
    if (k >= 3) continue;
    kinds.set(key, k + 1);
    front.push(n);
    if (front.length >= WIDTH) break;
  }
  return front;
}
/** The simple way, to compare with: whatever brings most a second by itself, without a thought for what comes after it. */
export function greedy(m: Model): Plan | null {
  const judge = { pace: 0, start: startOf(m) };
  const n = root(m);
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
