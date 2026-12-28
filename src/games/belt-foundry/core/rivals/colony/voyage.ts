import { GOODS, MADE, RECIPES, stackSize, type Good, type MadeGood, type Stock } from '../../../shared';
import type { Chance } from './chance';
import { bidsBy, sells } from './depth';
import type { Ladder, Party } from './facts';
import { FRESH, NOBODY, joined } from './people';
import { CHUNK, DOCK, LONGER, RUNS, SPARE, apply, closing, loadOf, lodeValue, needFor, paysThen, provisions, slotsOf, stays, stockValue, trip, valueOf, type Act, type Model, type Node } from './plan';
import { cost } from './prices';
import type { Program } from './program';

/**
 * Puts trips together from what somebody really asks for and really sells at that moment: how many people, which goods and how much of each, ore for
 * its machines to work on along the way, what to dig, where to buy, and where to sell what comes back. No trip is written down anywhere. Each is a list of parts,
 * filled slot by slot with whatever brings most, tried out in the head with the same steps as everything else, and then changed a little by chance as
 * long as that makes it better. The work is counted in steps, so that every phone comes to the same answer.
 */
export interface Voyage {
  /** Rocks to dig at before anything else. */
  digs: number[];
  /** Whether what it has is sold at the exchange first. */
  sells: boolean;
  station: number;
  people: number;
  /** What it buys there, over what it has already, and what its machines make of that on the way. */
  goods: Stock;
  makes: Program['makes'];
  /** Rocks where it digs with that aboard before it sells at an exchange. Null for a trip to the colony. */
  belt: number[] | null;
  /** Where it sells what it has at the end, if anything. */
  last: number | null;
}
export interface Tried {
  voyage: Voyage;
  acts: Act[];
  end: Node;
  gain: number;
  seconds: number;
  score: number;
}
/** Steps that it may still try out. */
export interface Work {
  left: number;
}
/** Of what somebody pays now, it reckons with this much when it gets there. Others bring some too. */
const SAFE = 0.9;
/** Different goods that it buys for one trip. Each takes an order and somebody to carry it. */
const KINDS = 6;
/** Seconds that its machines have for ore that it takes along to a rock. */
const SHIFT = 150;
/** Times that it changes one of its best trips to see whether that is better. */
const CHANGES = 6;
const BEST = 3;

const index = Object.fromEntries(GOODS.map((g, i) => [g, i])) as Record<Good, number>;
const SIZES = GOODS.map(stackSize);
const WATER = index.water;

function step(m: Model, n: Node | null, act: Act, work: Work): Node | null {
  if (!n || work.left <= 0) return null;
  work.left--;
  return apply(m, n, act);
}

/** Something that it can take along: a good as it is, or what goes into one that its machines make on the way. */
interface Ware {
  good: Good;
  /** What goes into one batch, by number of the good. For a good as it is, that good itself. */
  parts: readonly (readonly [good: number, n: number])[];
  gives: number;
  /** Seconds that a machine needs for a batch. */
  seconds: number;
  /** Who pays for it, and units of that which are spoken for already. */
  pays: Ladder;
  gone: number;
}
/** Cents for units from one place in a list to another. */
function between(list: Ladder, from: number, to: number): number {
  let sum = 0,
    at = 0;
  for (const [price, qty] of list) {
    const a = Math.max(from, at),
      b = Math.min(to, at + qty);
    if (b > a) sum += (b - a) * price;
    if ((at += qty) >= to) break;
  }
  return sum;
}
const lengthOf = (list: Ladder) => list.reduce((n, [, qty]) => n + qty, 0);
const INPUTS = Object.fromEntries(MADE.map((g) => [g, (Object.entries(RECIPES[g].inputs) as [Good, number][]).map(([h, k]) => [index[h], k] as const)])) as unknown as Record<MadeGood, (readonly [number, number])[]>;

/** Everything that somebody will pay for by the time that it is there, with the ways to come by it. */
function waresFor(m: Model, n: Node, seconds: number, colonial: boolean): Ware[] {
  const { colony, asks, ship } = m.facts;
  const list: Ware[] = [];
  const top = Math.max(0, ...ship.fabs);
  const still = stays(m, n.t + seconds);
  GOODS.forEach((good, i) => {
    const spare = Math.max(0, n.have[i] - m.keeps[i]);
    let pays: Ladder = bidsBy(m.facts, good, n.t + seconds),
      gone = n.sold[i] + spare;
    if (colonial) {
      const need = needFor(colony!, i);
      if (need >= 0) (pays = paysThen(m, n, need, seconds)), (gone = spare);
      else (pays = (colony!.bids[good] ?? []).map(([price, qty]) => [price, qty * still] as const)), (gone = n.landed[i] + spare);
    }
    if (!pays.length) return;
    if (colonial && asks[good].length) list.push({ good, parts: [[i, 1]], gives: 1, seconds: 0, pays, gone });
    const recipe = RECIPES[good as MadeGood];
    if (recipe && recipe.tier <= top && (colonial || i !== WATER)) list.push({ good, parts: good === 'water' ? [[index.ice, 1]] : INPUTS[good as MadeGood], gives: recipe.output, seconds: recipe.seconds, pays, gone });
  });
  return list;
}
/** What to buy at an exchange, and what the machines are to make of that and of what is there. */
export interface Manifest {
  goods: Stock;
  makes: Program['makes'];
}
/**
 * Fills the holds slot by slot, each with whatever brings most for its room at that moment, after there is room and money for what the people
 * need. Every slot more of the same good is worth less, for the buyer pays less and the exchange asks more, and the machines have only so much time. It stops where a slot brings
 * less than the time to carry it is worth. Ore that it has already costs what the exchange would pay for it.
 */
export function manifest(m: Model, n: Node, station: number, people: number, pace: number, colonial = true): Manifest {
  // With little room every slot has to bring as much as it can. With room to spare every unit that somebody wants does, and what it makes itself costs less.
  const [a, b] = [true, false].map((tight) => filled(m, n, station, people, pace, colonial, tight));
  const { goods, makes } = b.gain > a.gain ? b : a;
  return { goods, makes };
}
function filled(m: Model, n: Node, station: number, people: number, pace: number, colonial: boolean, tight: boolean): Manifest & { gain: number } {
  const { colony, ship, stations, cash, asks, buys } = m.facts;
  const goods: Stock = {};
  const none = { goods, makes: [], gain: 0 };
  if (!buys || (colonial && !colony)) return none;
  const at = { ...n, x: stations[station].x, y: stations[station].y };
  const party: Party = people ? joined(n.party, { n: people, ...FRESH }) : NOBODY;
  const way = colonial ? trip(m, { ...at, party }, colony!) : SHIFT;
  let room = ship.size - slotsOf(n) - 1,
    purse = cash + n.cash;
  if (people) {
    const stored = n.taken[station] ? {} : stations[station].lying;
    const need = provisions(m, n, party, way * LONGER + DOCK, !n.party.n, stored);
    if (!need) return none;
    for (const g of ['food', 'water'] as const) {
      const i = index[g];
      const lacks = Math.max(0, Math.ceil(need[g] - n.have[i]));
      room -= Math.ceil(lacks / SIZES[i]);
      purse -= cost(asks[g], n.bought[i], Math.max(0, lacks - (stored[g] ?? 0))) ?? 0;
    }
  }
  // While it digs, the holds have to take ore as well.
  if (!colonial) room = Math.floor(room / 2);
  purse /= 1.03;
  const wares = waresFor(m, n, trip(m, n, stations[station]) + way + DOCK * 2, colonial);
  const bought = n.bought.slice(),
    own = n.have.map((k, i) => Math.max(0, k - m.keeps[i])),
    ashore = n.sold.slice();
  /** Seconds of all machines together, and of the one that makes water. */
  let time = ship.fabs.length * (way + DOCK) * RUNS,
    brews = (way + DOCK) * RUNS;
  // Carrying it aboard and off again takes time in which the ship could earn something.
  const carry = (pace * 1.5) / ship.carries;
  const made = new Map<Good, number>();
  /** Units of each good that somebody will get from this trip already. */
  const given = new Map<Good, number>();
  let gain = 0;
  /** Cents to pay, cents forgone, units to carry and slots that they take, for so many batches more. */
  const weigh = ({ parts, gives, good, seconds }: Ware, k: number) => {
    let price = 0,
      lost = 0,
      units = 0,
      slots = 0;
    for (const [i, each] of parts) {
      const mine = Math.min(own[i], each * k),
        buy = each * k - mine,
        has = n.have[i] + (goods[GOODS[i]] ?? 0);
      if (mine) lost += sells(m.facts, GOODS[i], ashore[i], mine, n.t);
      price += between(asks[GOODS[i]], bought[i], bought[i] + buy);
      units += buy;
      slots += Math.ceil((has + buy) / SIZES[i]) - Math.ceil(has / SIZES[i]);
    }
    // Water takes far more room than the ice for it.
    if (seconds) slots = Math.max(slots, Math.ceil((k * gives) / SIZES[index[good]]) - parts.length);
    return { price, lost, units, slots };
  };
  for (let turns = 0; turns < ship.size * 2; turns++) {
    let best: { ware: Ware; k: number; price: number; slots: number; brings: number } | null = null,
      most = 0;
    for (const ware of wares) {
      const { parts, gives, seconds, pays } = ware;
      const from = ware.gone + (given.get(ware.good) ?? 0);
      const fresh = parts.filter(([i]) => !goods[GOODS[i]] && own[i] < 1).length;
      if (fresh && Object.keys(goods).length + fresh > KINDS) continue;
      const whole = parts.reduce((sum, [i, each]) => sum + each / SIZES[i], 0);
      let k = Math.min(Math.max(1, Math.floor(1 / whole)), (lengthOf(pays) - from) / gives);
      if (seconds) k = Math.min(k, (ware.good === 'water' ? Math.min(time, brews) : time) / seconds);
      for (const [i, each] of parts) k = Math.min(k, (own[i] + lengthOf(asks[GOODS[i]]) - bought[i]) / each);
      k = Math.floor(k);
      if (k < 1) continue;
      let costs = weigh(ware, k);
      // Not a whole lot, but as much of it as there is money for.
      if (costs.price > purse) (k = Math.floor((k * purse) / costs.price)), (costs = weigh(ware, k));
      const { price, lost, units, slots } = costs;
      if (k < 1 || price > purse || slots > room) continue;
      const brings = between(pays, from, from + k * gives) * SAFE - price - lost - units * carry;
      const each = brings / (tight ? Math.max(0.5, slots) : k * gives);
      if (each > most) (most = each), (best = { ware, k, price, slots, brings });
    }
    if (!best) break;
    const { ware, k, price, slots, brings } = best;
    gain += brings;
    given.set(ware.good, (given.get(ware.good) ?? 0) + k * ware.gives);
    for (const [i, each] of ware.parts) {
      const mine = Math.min(own[i], each * k),
        buy = each * k - mine;
      own[i] -= mine;
      ashore[i] += mine;
      bought[i] += buy;
      if (buy) goods[GOODS[i]] = (goods[GOODS[i]] ?? 0) + buy;
    }
    if (ware.seconds) {
      made.set(ware.good, (made.get(ware.good) ?? 0) + k * ware.gives);
      time -= k * ware.seconds;
      if (ware.good === 'water') brews -= k * ware.seconds;
    }
    purse -= price;
    room -= slots;
  }
  for (const g of Object.keys(goods) as Good[]) goods[g] = Math.ceil(goods[g]!);
  return { gain, goods, makes: [...made].flatMap(([good, k]) => (good === 'water' ? [] : [{ good: good as MadeGood, n: Math.ceil(k) }])) };
}

/** The same picture with machines that make this first. */
export const making = (m: Model, makes: Program['makes']): Model => (makes.length ? { ...m, program: { ...m.program, makes: [...makes, ...m.program.makes] } } : m);
/** A trip in its head from some moment on, part by part. Null as soon as one part of it cannot be done. */
function sail(model: Model, from: Node, voyage: Voyage, work: Work): Node | null {
  const m = making(model, voyage.makes);
  let n: Node | null = from;
  for (const lode of voyage.digs) n = step(m, n, { do: 'dig', lode }, work);
  if (voyage.sells) n = step(m, n, { do: 'sell', station: voyage.station }, work);
  if (Object.keys(voyage.goods).length) n = step(m, n, { do: 'load', station: voyage.station, goods: voyage.goods }, work);
  if (voyage.belt) {
    for (const lode of voyage.belt) n = step(m, n, { do: 'dig', lode }, work) ?? n;
    return step(m, n, { do: 'sell', station: voyage.last ?? voyage.station }, work);
  }
  if (voyage.people) n = step(m, n, { do: 'board', station: voyage.station, people: voyage.people }, work);
  const there = step(m, n, { do: 'land' }, work);
  if (!there) return null;
  if (voyage.last !== null && loadOf(there) >= 10) return step(m, there, { do: 'sell', station: voyage.last }, work) ?? there;
  return there;
}
interface Judge {
  pace: number;
  start: number;
}
function judged(m: Model, from: Node, voyage: Voyage, end: Node, { pace, start }: Judge): Tried {
  const gain = valueOf(m, end) - start;
  const seconds = Math.max(1, end.t + closing(m, end) - from.t);
  return { voyage, acts: end.acts, end, gain, seconds, score: gain - pace * seconds };
}
/** Beds that it can fill at a station, with whoever waits there by the time that it comes. */
const bedsFor = (m: Model, n: Node, station: number): number => {
  const { ship, stations, colony } = m.facts;
  if (!colony?.fares.length) return 0;
  const { waiting, comes } = stations[station];
  return Math.max(0, Math.floor(Math.min(ship.care.beds - n.party.n, ship.care.air - n.party.n, waiting + comes * (n.t + trip(m, n, stations[station])) - n.taken[station])));
};
export interface Search {
  pace: number;
  work: Work;
  /** Rocks that it thinks of digging at on the way, at most. */
  digs?: number;
  /** For changes. Without it, it only looks at what it puts together itself. */
  luck?: Chance;
  /** The rock that it is at or on its way to. It thinks of that one in any case. */
  rock?: number;
}
/** The best rocks from there. */
export const rocksFrom = (m: Model, n: Node, most: number): number[] =>
  !m.facts.ship.cuts || slotsOf(n) + CHUNK / 20 >= m.facts.ship.size
    ? []
    : [...m.lodes.values()].map((l) => ({ id: l.id, value: lodeValue(m, n, l) })).filter(({ value }) => value > 0).sort((a, b) => b.value - a.value || a.id - b.id).slice(0, most).map(({ id }) => id);

/** Trips that make sense from there, the best first: with people and without, with goods and without, from either exchange, right away or after some digging. */
export function voyages(m: Model, from: Node, { pace, work, digs = 1, luck, rock }: Search): Tried[] {
  const { colony, stations, ship, left } = m.facts;
  const judge: Judge = { pace, start: from.cash - from.used + stockValue(m, from) };
  const list: Tried[] = [];
  const seen = new Set<string>();
  const attempt = (voyage: Voyage) => {
    const key = JSON.stringify(voyage);
    if (seen.has(key)) return;
    seen.add(key);
    const end = sail(m, from, voyage, work);
    if (end && end.t <= left - SPARE) list.push(judged(m, from, voyage, end, judge));
  };
  const plain = { digs: [], goods: {}, makes: [], belt: null };
  const order = () => list.sort((a, b) => b.score - a.score);
  if (from.party.n) {
    // Whoever is aboard gets hungry. They go there now.
    if (colony) stations.forEach((_, last) => attempt({ ...plain, sells: false, station: 0, people: 0, last }));
    return order();
  }
  const spare = GOODS.reduce((sum, _, i) => sum + Math.max(0, from.have[i] - m.keeps[i]), 0);
  const rocks = rocksFrom(m, from, digs);
  if (rock !== undefined && m.lodes.has(rock) && !rocks.includes(rock)) rocks.push(rock);
  for (const first of [[], ...rocks.map((id) => [id])]) {
    let start: Node | null = from;
    for (const lode of first) start = step(m, start, { do: 'dig', lode }, work);
    if (!start) continue;
    for (const sells of spare >= 10 || first.length ? [true, false] : [false])
      stations.forEach((_, station) => {
        const sold = sells ? step(m, start, { do: 'sell', station }, work) : start;
        if (!sold) return;
        const base = { digs: first, sells, station, belt: null, last: station };
        if (colony) {
          const beds = bedsFor(m, sold, station);
          for (const people of beds ? [beds, 0] : [0]) {
            const more = manifest(m, sold, station, people, pace);
            if (Object.keys(more.goods).length || more.makes.length) attempt({ ...base, people, ...more });
            // What it has aboard may be what they want there.
            if (people || !sells) attempt({ ...base, people, goods: {}, makes: [] });
          }
        }
        // Ore for its machines, which they work on while it digs somewhere.
        if (!ship.fabs.length || first.length) return;
        const more = manifest(m, sold, station, 0, pace, false);
        if (!more.makes.length || !Object.keys(more.goods).length) return;
        const near = rocksFrom(m, { ...sold, x: stations[station].x, y: stations[station].y }, 1);
        if (near.length) attempt({ ...base, people: 0, ...more, belt: near });
      });
  }
  order();
  if (luck) for (let i = 0; i < CHANGES && work.left > 6 && list.length; i++) {
    const tried = luck.one(list.slice(0, BEST))!;
    const next = changed(m, from, tried.voyage, luck);
    if (next) attempt(next), order();
  }
  return list;
}
/** The same trip with one thing about it different. */
function changed(m: Model, from: Node, voyage: Voyage, luck: Chance): Voyage | null {
  const { stations, ship } = m.facts;
  const goods = { ...voyage.goods };
  const kinds = Object.keys(goods) as Good[];
  const good = luck.one(kinds);
  const digs = voyage.belt ?? voyage.digs;
  const withDigs = (list: number[]): Voyage => (voyage.belt ? { ...voyage, belt: list } : { ...voyage, digs: list });
  const what = luck.weighed({ fewer: voyage.people > 1 ? 1 : 0, less: good ? 2 : 0, trade: kinds.length > 1 ? 1 : 0, other: stations.length > 1 ? 1 : 0, dig: ship.cuts && digs.length < 3 ? 1.5 : 0, now: digs.length > (voyage.belt ? 1 : 0) ? 1 : 0, keep: voyage.sells ? 1 : 0 });
  switch (what) {
    case 'fewer':
      return { ...voyage, people: Math.max(1, voyage.people - 1 - Math.floor(luck.roll() * 2)) };
    case 'less': {
      const k = goods[good!]! - stackSize(good!) * (1 + Math.floor(luck.roll() * 3));
      if (k >= 2) goods[good!] = k;
      else delete goods[good!];
      return Object.keys(goods).length || voyage.people ? { ...voyage, goods } : null;
    }
    case 'trade': {
      const to = luck.one(kinds.filter((g) => g !== good))!;
      const size = stackSize(good!);
      goods[to]! += stackSize(to);
      if (goods[good!]! - size >= 2) goods[good!]! -= size;
      else delete goods[good!];
      return { ...voyage, goods };
    }
    case 'other':
      return { ...voyage, last: luck.one(stations.map((_, i) => i).filter((i) => i !== voyage.last)) };
    case 'dig': {
      const lode = luck.one([...digs, ...m.lodes.keys()]);
      return lode === null || slotsOf(from) + (CHUNK / 20) * (digs.length + 1) >= ship.size ? null : withDigs([...digs, lode]);
    }
    case 'now':
      return withDigs(digs.slice(1));
    case 'keep':
      return { ...voyage, sells: false };
    default:
      return null;
  }
}
