import type { Command, RivalDifficulty } from '../../shared';
import type { Mind } from './survey';

/**
 * How many orders a rival gives. It looks and thinks as often as it likes, its bots work by themselves, and a ship on
 * its way needs nobody. But every order is something a person has to tap or drag for, and nobody does more than a few
 * of those in a minute.
 */
export interface Purse {
  /** What it has saved up, in ticks. Every tick of the match brings one, so a match that rests brings nothing. */
  have: number;
  /** Up to when that is counted. */
  tick: number;
  /** Since when something at the end of the line is waiting, or 0. */
  late: number;
}
/** Ticks for one order, 40 of them are 15 orders a minute, and how many orders it saves up at most. A study may change these. */
export const PACE = { each: 40, room: 4 };

/** Decisions are staggered by seat. No level gets extra orders or extra turns. */
export function decisionDue(tick: number, seat: number, difficulty: RivalDifficulty = 'standard') {
  return (tick + seat * 7) % (difficulty === 'relaxed' ? 100 : 20) === 0;
}
/** Half-minute review of routine trips and sales on Relaxed in Colony. */
export const marketCheck = (tick: number, seat: number) => (tick + seat * 7) % 300 === 0;

/** What waits longer than this goes before the work of the factory, or it would wait for ever behind it. */
const LATE = 100;

export const newPurse = (tick = 0): Purse => ({ have: PACE.each * PACE.room, tick, late: 0 });
export const isLate = ({ purse }: Mind) => purse.late > 0 && purse.tick - purse.late > LATE;
/** Counts the time since the last look. A rival from before there was a purse starts with a full one. */
export function refill(mind: Mind, tick: number) {
  const purse = (mind.purse ??= newPurse(tick));
  purse.have = Math.min(PACE.each * PACE.room, purse.have + Math.max(0, tick - purse.tick));
  purse.tick = tick;
}
/** Orders it can give right now. */
export const left = ({ purse }: Mind) => (PACE.each ? Math.floor(purse.have / PACE.each) : Infinity);

/** What comes first when not everything fits in: where a ship goes, then what it is built of, what it carries, what its rooms do. */
const FIRST: Command['type'][][] = [
  ['attack', 'stop', 'move', 'mine', 'visitDepot'],
  ['refit', 'buildShip'],
  ['cancelTransfer', 'transfer'],
  ['setActive', 'setPriority'],
];
const rank = (c: Command) => (FIRST.findIndex((kinds) => kinds.includes(c.type)) + 1 || FIRST.length + 1);
/** What somebody taps or drags for these. The stance that belongs to an attack is a part of it. */
export const priceOf = (list: Command[]) => list.filter((c) => c.type !== 'setStance' || !list.some((o) => o.type === 'attack' && o.ship === c.ship)).length;

/** A copy of plain data. That is all a mind holds, and this takes a small part of the time that `structuredClone` does. */
function copyOf<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map(copyOf) as T;
  const copy: Record<string, unknown> = {};
  for (const key in value) copy[key] = copyOf(value[key]);
  return copy as T;
}

/**
 * Works something out and gives the orders for it if there are enough left. If not, everything it wrote down on the way
 * is taken back, so its memory never says that an order was given which was not, and the next look finds all as it was.
 * With `spare`, orders that have nothing to do with each other, it gives as many as it can and keeps that many back.
 */
export function give(mind: Mind, work: () => Command[], spare: number | null = null): Command[] {
  // With `spare` it never takes anything back.
  const before = spare === null ? copyOf(mind) : null;
  let list = work();
  const most = left(mind);
  if (spare !== null) {
    const chosen = new Set([...list].sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(0, most - spare)));
    list = list.filter((c) => chosen.has(c));
  } else if (priceOf(list) > most) {
    for (const key of Object.keys(mind)) delete (mind as unknown as Record<string, unknown>)[key];
    Object.assign(mind, before!);
    return [];
  }
  mind.purse.have -= priceOf(list) * PACE.each;
  return list;
}
