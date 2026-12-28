import { GOODS, GOOD_INFO, type ModuleType } from '../../../shared';
import { designOf } from '../growth';
import { chance, seedOf, type Chance } from './chance';
import { billCost } from './depth';
import { billOf } from './design';
import { WIND_DOWN, type Facts } from './facts';
import { foundBy, isGuard } from './packages';
import { model } from './plan';
import { program as programFor, type Program } from './program';
import { season, type Season, type Strains } from './season';
import { MACHINE, complete, invent, kindsOf, layOut } from './shapes';
import type { ColonySurvey } from './survey';
import { LASTS, LATER, LEARNS, LEAST, PACED, PATIENCE, SAVES_UP, SURE, WARY, costsOf, modelOf, nearest, receipts, standing } from './yard';

/**
 * Finds out by itself what to build. At every look it makes up one more list of rooms, finds places for them, asks what the parts cost and how
 * long they take, and plays the rest of the match with that ship and with the one it has. The best few lists stay and are changed further. A list is only
 * built when it still pays after a second look at the prices of that moment. While the parts come together it goes on asking whether
 * the rest is still worth its price, and drops it when it is not.
 *
 * All that is kept is a short list of names with numbers, so it goes into a save like everything else. One look costs a fixed number of steps.
 */
export interface Draft {
  rooms: string;
  gain: number;
  price: number;
  tick: number;
  /** How often it has worked out what that brings. */
  times: number;
}
export interface Drafts {
  pool: Draft[];
  /** Looks since it last decided on something. */
  looks: number;
  /** What holds its present ship up, and the cents a second that it brings from now on. */
  strains: Strains | null;
  rate: number;
  /** Cents a second more that it would bring with the rooms that it has decided on. */
  adds?: number;
  /** Lists that it has made up, decided on, and dropped before they stood. */
  made: number;
  built: number;
  dropped: number;
}
export const newDrafts = (): Drafts => ({ pool: [], looks: 0, strains: null, rate: 0, made: 0, built: 0, dropped: 0 });

/** Lists that it keeps, looks before it decides, and how often one of those is a second look at the best list so far. */
const KEEP = 6;
const ROUND = 10;
const AGAIN = 4;
/** It makes up so many at most until one can be had at all. */
const TRIES = 4;
/** What it thought this many ticks ago is old. */
const OLD = 1800;
/** Guns and shields save this share of the ship, and no more than so many times their price. */
const SAVES = 0.2;
const WORTH = 1.5;
/** It does not even look for places for rooms that cost more than it has, with what it will earn in this many seconds. */
const REACH = 500;

const START: Strains = { beds: 0.6, hold: 0.2, fly: 0.3, dig: 0.4, hands: 0.3, power: 0.1, make: 0.4, care: 0 };
const priceOf = (rooms: readonly ModuleType[]) => {
  const bill = billOf(rooms.map((type) => ({ type })));
  return GOODS.reduce((sum, g) => sum + (bill[g] ?? 0) * GOOD_INFO[g].reference, 0);
};
/** What these rooms are worth when it has to build one or the other of them again, at what parts usually cost. */
const priceIn = ({ depth }: Facts, rooms: readonly ModuleType[]) => {
  if (!depth) return priceOf(rooms);
  const bill = billOf(rooms.map((type) => ({ type })));
  return GOODS.reduce((sum, g) => sum + (bill[g] ?? 0) * (depth.asks[g].price || GOOD_INFO[g].reference), 0);
};
const afraid = ({ mind, view }: ColonySurvey, facts: Facts) => facts.left > LASTS && Object.values(mind.feuds).some((tick) => view.tick - tick < WARY);

/** The share of the price that a list has to bring beyond the price. What it sees in its head goes better than what really happens. */
const PAYS = 0.6;
interface Worth {
  gain: number;
  price: number;
  now: Season;
  next: Season;
}
/** What these steps bring until the end over what they cost. Null when they cannot be had before long. */
export function weighed(s: ColonySurvey, facts: Facts, program: Program, names: readonly string[]): Worth | null {
  const costs = costsOf(s, facts, names);
  if (!costs || costs.wait > SAVES_UP || costs.wait + 120 >= facts.left) return null;
  // Both ships begin at the same moment and place, with the same prices. One of them has paid for its rooms.
  const now = season(modelOf(s, facts, program, null, facts.cash + costs.saved), costs.wait);
  const next = season(withMachines(s, facts, program, names, facts.cash + costs.saved - costs.cash), costs.wait);
  // It lies at an exchange while its bots build. As it is now it would have flown for that long.
  const idle = Math.max(0, now.gain / now.seconds) * costs.builds;
  let gain = (next.gain - now.gain - idle) * SURE - costs.price;
  const guards = afraid(s, facts) ? names.filter(isGuard) : [];
  if (guards.length) {
    // They save a part of the ship, the first ones most. That speaks for them and not for whatever else is on the list.
    const own = designOf(s.ship);
    const price = priceIn(facts, guards.flatMap((name) => foundBy(name)?.modules.map(({ type }) => type) ?? []));
    gain += Math.min(price * WORTH, (SAVES * priceIn(facts, own.map(({ type }) => type))) / (1 + own.filter(({ type }) => kindsOf('guard').includes(type)).length));
  }
  return { gain, price: costs.price, now, next };
}
/** Its facts with that ship. What it would make to sell depends on the machines that it has then. */
function withMachines(s: ColonySurvey, facts: Facts, program: Program, names: readonly string[], cash: number) {
  const m = modelOf(s, facts, program, names, cash);
  return m.facts.ship.fabs.join() === facts.ship.fabs.join() ? m : model(m.facts, programFor(m.facts));
}

/** Makes up one more ship, or looks at the best one again, and decides once it has seen enough. */
export function design(s: ColonySurvey, facts: Facts, program: Program) {
  const { mind, view, done, ship } = s;
  const { colony } = mind;
  const drafts = (colony.drafts ??= newDrafts());
  const actual = receipts(s);
  if (actual < Infinity) colony.earned = actual;
  const busy = Object.keys(ship.ghosts).length > 0;
  const open = colony.chosen.filter((n) => !done.has(n));
  if (open.length) {
    // It gets as much time again for each step.
    if (open.length < colony.open) colony.since = view.tick;
    colony.open = open.length;
    if (busy || facts.party.n) return;
    const late = view.tick - colony.since >= PATIENCE;
    if (!late && view.tick % PACED >= 20) return;
    // Prices, stocks or its own cash may have changed since it decided. What it has bought already counts for what that would bring.
    const worth = late ? null : weighed(s, facts, program, open);
    if (worth) learn(s, worth.now);
    if (worth && worth.gain > 0) return;
    if (late) for (const n of open) colony.later[n] = view.tick + LATER;
    colony.chosen = colony.chosen.filter((n) => done.has(n));
    drafts.dropped++;
    drafts.looks = 0;
    return;
  }
  colony.open = 0;
  if (facts.left <= WIND_DOWN || busy || facts.party.n) return;
  const luck = chance(seedOf(view));
  drafts.looks++;
  drafts.pool = drafts.pool.filter((d) => view.tick - d.tick < OLD);
  const best = drafts.pool[0];
  const again = best && drafts.looks % AGAIN === 0;
  let rooms = again ? (best.rooms.split(',') as ModuleType[]) : madeUp(s, facts, drafts, luck);
  if (!rooms) return;
  const stands = standing(s, []);
  let names = layOut(stands, rooms);
  let worth = names && weighed(s, facts, program, names);
  if (names && !worth && !facts.ship.fabs.length && !rooms.includes(MACHINE)) {
    // Nobody sells enough of some part. With a machine of its own it can make that.
    rooms = complete(stands, [MACHINE, ...rooms.filter((type) => type !== 'oxygen')]);
    names = layOut(stands, rooms);
    worth = names && weighed(s, facts, program, names);
  }
  const key = rooms.join();
  drafts.pool = drafts.pool.filter((d) => d.rooms !== key);
  if (!worth || !names) return;
  learn(s, worth.now);
  drafts.strains = worth.now.strains;
  const draft: Draft = { rooms: key, gain: Math.round(worth.gain), price: Math.round(worth.price), tick: view.tick, times: again ? best.times + 1 : 1 };
  drafts.pool = [...drafts.pool, draft].sort((a, b) => b.gain - a.gain).slice(0, KEEP);
  // One look alone may be luck. It has to be the best of a round, and still pay when it looks again.
  if (!again || drafts.looks < ROUND || drafts.pool[0] !== draft || draft.gain < Math.max(LEAST, draft.price * PAYS)) return;
  const begins = costsOf(s, facts, names.slice(0, 1));
  if (!begins || begins.cash > facts.cash) return;
  colony.chosen.push(...names);
  colony.since = view.tick;
  colony.site = nearest(facts);
  if (colony.rests) drafts.adds = Math.max(0, (worth.next.gain - worth.now.gain) / worth.now.seconds);
  Object.assign(drafts, { pool: [], looks: 0, built: drafts.built + 1 });
}
/** What a second is worth to it, for everything that takes time. */
function learn({ mind: { colony } }: ColonySurvey, { gain, seconds }: Season) {
  const drafts = colony.drafts!;
  drafts.rate = gain / seconds;
  colony.pace += (drafts.rate - colony.pace) * LEARNS;
}
/** A new list of rooms that it could pay for and has not thought of lately. */
function madeUp(s: ColonySurvey, facts: Facts, drafts: Drafts, luck: Chance): ModuleType[] | null {
  const ship = standing(s, []);
  const pool = drafts.pool.map(({ rooms }) => rooms.split(',') as ModuleType[]);
  const most = facts.cash + Math.max(100, s.mind.colony.pace) * REACH;
  for (let i = 0; i < TRIES; i++) {
    const rooms = complete(ship, invent(pool, drafts.strains ?? START, afraid(s, facts), luck));
    if (!rooms.length || drafts.pool.some((d) => d.rooms === rooms.join()) || (facts.depth ? billCost(facts, billOf(rooms.map((type) => ({ type })))) : priceOf(rooms)) > most) continue;
    drafts.made++;
    return rooms;
  }
  return null;
}
