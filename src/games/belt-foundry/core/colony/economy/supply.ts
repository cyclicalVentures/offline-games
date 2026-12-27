import { clamp } from '../../../shared';
import type { Scarce, Town } from '../town-state';
import { CULTURES, EXPORTS, FARM, FOOD, MINUTE, NEEDS, PLAN, WATER, usual } from './numbers';

/**
 * Food and water over the next minutes: how much goes, when it runs out, and what the colony pays so that somebody comes in time. The
 * colony buys by this, and its rivals reckon with the same sums from what everybody can see. All of it only expects and never promises:
 * a barrel is there when a bot has put it down.
 */
export const SUPPLY = {
  /** The colony holds a store for as long as a ship takes, and pays more while nobody comes. Without it, it plays by the old rules. */
  holds: true,
  /** Rivals reckon with what will be there when they arrive, and not with what it asks for now. */
  foresees: true,
};
/** Goods that people cannot do without. */
export const ESSENTIAL: readonly number[] = [WATER, FOOD];

export const HOLD = {
  /** Minutes from a price until the goods for it are there: a ship ends what it is doing, loads, flies out and unloads. */
  lead: 10,
  /** It wants to have as much as goes in so many minutes, and this part of it on top, because no two trips take the same time. */
  minutes: 15,
  spare: 0.2,
  /** What a unit is worth to it, as a part of what it costs, by the minutes that the store lasts. */
  worth: [[0, 5.5], [2, 4.5], [4, 3], [7, 2], [11, 1.5], [18, 1.15]] as const,
  /** So many minutes nobody may bring anything before it pays more, and by how much of that it goes up at every look when all is short. */
  waits: 2,
  climbs: 0.1,
  /** Part of what it pays more that it takes back at every look when nothing is short any more. */
  eases: 0.15,
  /**
   * Part of its money that food, and water, may each take over so many minutes for everybody it expects. That is what limits the price,
   * and since it is a part of what is left, the limit falls with every barrel that was dear and the money never runs out by it.
   */
  share: 0.35,
  lasts: 15,
  /** How fast it follows prices at the exchanges, at every look. An offer that is only there to be seen for a moment changes little. */
  follows: 0.1,
};
/** Minutes of use that it wants to have. */
export const WANTED = HOLD.minutes * (1 + HOLD.spare);

/** Units a minute: what has to be, and what goes into things for sale as long as there is more than `floor`. */
export interface Use {
  must: number;
  more: number;
  floor: number;
}
interface Folk {
  /** Those who live there and those on their way. */
  people: number;
  workers: number;
  farms: number;
  food: number;
  water: number;
  /** Whether it makes cultures now. */
  makes: boolean;
}
const { inputs, work } = EXPORTS.find((e) => e.good === CULTURES)!;
const SOAKS = (inputs.find(([g]) => g === WATER)![1] * MINUTE) / work;
/**
 * What goes in a minute. Farms only grow what is eaten and what is missing in the store, so they do not always drink, and without water
 * they grow nothing. What people eat, what farms drink for it and what is made for sale are each counted once.
 */
export function usesOf(good: number, { people, workers, farms, food, water, makes }: Folk): Use {
  const eaten = people * NEEDS.food;
  const store = Math.max(60, people * 8);
  const grows = Math.min(farms * FARM.food, eaten + Math.max(0, store - food) / HOLD.minutes);
  const thirst = people * NEEDS.water + grows * (FARM.water / FARM.food);
  if (good === WATER) return { must: thirst, more: makes ? workers * SOAKS : 0, floor: HOLD.lead * thirst };
  const watered = Math.min(1, water / Math.max(1, HOLD.lead * thirst));
  return { must: Math.max(0, eaten - Math.min(grows, eaten) * watered), more: 0, floor: 0 };
}

/** So many units at some minute from now. */
export interface Receipt {
  at: number;
  n: number;
}
/** Goes through the minutes one after the other. What comes late does not help those who had nothing before. */
export function ahead(stock: number, { must, more, floor }: Use, minutes: number, receipts: readonly Receipt[] = []): { stock: number; dry: number; out: number | null } {
  let t = 0,
    left = stock,
    dry = 0,
    out: number | null = null;
  const until = (end: number) => {
    let long = end - t;
    t = Math.max(t, end);
    if (long <= 0) return;
    if (more > 0 && left > floor) {
      const part = Math.min(long, (left - floor) / (must + more));
      left -= part * (must + more);
      long -= part;
    }
    if (must * long <= left) return void (left -= must * long);
    const lasts = left / must;
    out ??= end - long + lasts;
    dry += long - lasts;
    left = 0;
  };
  for (const { at, n } of [...receipts].sort((a, b) => a.at - b.at)) {
    if (at > minutes) break;
    until(at);
    left += n;
  }
  until(minutes);
  return { stock: left, dry, out };
}

/** How much more than usual a unit is worth when the store lasts so many minutes. Nothing when there is enough. */
export function worthAt(minutes: number): number {
  const { worth } = HOLD;
  if (minutes >= WANTED) return 0;
  for (let i = 1; i < worth.length; i++) {
    const [b, y] = worth[i];
    if (minutes > b) continue;
    const [a, x] = worth[i - 1];
    return x + ((y - x) * (minutes - a)) / (b - a);
  }
  return worth.at(-1)![1];
}
/** Cents for the unit at that place in the store. `urgent` is 1 as long as somebody comes, and more the longer nobody does. */
export const priceAt = (stock: number, must: number, base: number, urgent: number, most: number): number => {
  const part = must > 0 ? worthAt(stock / must) : 0;
  return part ? Math.min(Math.max(most, base * part), base * (1 + (part - 1) * urgent)) : 0;
};
/**
 * The most cents that it can go on paying for each unit: with that, a share of its money lasts for so many minutes and for everybody it expects.
 * The more it has spent and the more people there are, the less that is.
 */
export function mostFor(good: number, cash: number, people: number, farms: number): number {
  const fed = 2 * people + 10;
  const grown = Math.min(farms * FARM.food, fed * NEEDS.food);
  const must = good === WATER ? fed * NEEDS.water + grown * (FARM.water / FARM.food) : Math.max(fed * NEEDS.food - grown, fed * NEEDS.food * 0.25);
  return (cash * HOLD.share) / (HOLD.lasts * must);
}

/**
 * The older rule without `SUPPLY.holds`: what somebody is offered at least to bring food and water, as a part of what it costs, by the
 * minutes that the store lasts.
 */
export const SURE: readonly (readonly [minutes: number, part: number])[] = [[2, 4.5], [4, 3], [6, 2], [PLAN.reserve, 1.3]];
/** Cents by the rule that counts now. */
export const paysAt = (stock: number, must: number, base: number, urgent: number, most: number): number =>
  SUPPLY.holds ? priceAt(stock, must, base, urgent, most) : must > 0 ? base * (SURE.find(([minutes]) => stock < minutes * must)?.[1] ?? 0) : 0;
/** How urgent it seems to somebody who only sees the best bid. 1 when that says nothing. */
export function urgencyOf(bid: number, stock: number, must: number, base: number, most: number): number {
  const part = must > 0 ? worthAt(stock / must) : 0;
  return bid && part > 1 ? clamp((bid / base - 1) / (part - 1), 1, limitOf(base, most)) : 1;
}
/** It never goes further than it can pay, so it does not have to come down from far above that either. */
const limitOf = (base: number, most: number) => Math.max(1, (most / base - 1) / (HOLD.worth[0][1] - 1));

export const newScarce = (good: number, base = usual(good)): Scarce => ({ urgent: 1000, quiet: 0, had: 0, base });
/**
 * Call at every look, once. It pays more only when its store is too small for the time that a ship takes, counting what bots are carrying in
 * right now, and nobody has brought anything for a while. When goods come it takes that back, the faster the more came.
 */
export function watch(scarce: Scarce, { stock, use, inbound, had, base, most }: { stock: number; use: Use; inbound: number; had: number; base: number; most: number }, minutes: number): Scarce {
  const came = Math.max(0, had - scarce.had);
  const slow = Math.round(scarce.base + (base - scarce.base) * HOLD.follows);
  const { must } = use;
  const there = ahead(stock, use, HOLD.lead, [{ at: 0, n: inbound }]).stock;
  const wish = (WANTED - HOLD.lead) * must;
  const short = must > 0 ? clamp(1 - there / wish, 0, 1) : 0;
  const quiet = short > 0 && came < must * minutes ? scarce.quiet + minutes : 0;
  let urgent = scarce.urgent / 1000;
  if (!short) urgent -= (urgent - 1) * HOLD.eases;
  else if (came) urgent -= (urgent - 1) * Math.min(0.5, came / wish);
  else if (quiet >= HOLD.waits) urgent *= 1 + HOLD.climbs * short;
  return { urgent: Math.round(clamp(urgent, 1, limitOf(slow, most)) * 1000), quiet, had, base: slow };
}
/** How urgent it would get, look by look, if nobody brought anything. What others know about it is only what they can see. */
export function climbing(urgent: number, look: { stock: number; use: Use; base: number; most: number }, looks: number, minutes: number): number[] {
  const path = [urgent];
  if (!SUPPLY.holds) return path;
  let scarce: Scarce = { urgent: urgent * 1000, quiet: urgent > 1 ? HOLD.waits : 0, had: 0, base: look.base };
  let { stock } = look;
  for (let i = 0; i < looks; i++) {
    stock = ahead(stock, look.use, minutes).stock;
    scarce = watch(scarce, { ...look, stock, inbound: 0, had: 0 }, minutes);
    path.push(scarce.urgent / 1000);
  }
  return path;
}
export const scarceOf = ({ supply }: Town, good: number): Scarce => supply?.[good] ?? newScarce(good);
