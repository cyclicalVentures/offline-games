import { clamp } from '../shared';
import type { State } from './state';

/**
 * How the traders of a colony match learn what a good is worth from the trades of others.
 *
 * Two companies can sell each other the same few parts again and again at any price they like. Those trades are real and
 * everybody sees them, but they say little about what a good is worth. Nobody can tell what the two have in mind, so every
 * pair gets the same say, honest or not:
 * - A trade counts by how much of the usual stock it moves, however many small ones it comes in.
 * - One pair has only so much to say at once, and gets it back with time. Others have a say of their own.
 * - Goods that come back to where they were count once, also when they go around by way of a third one.
 * - No single price counts as more than a good deal above or below what the listener believes.
 * A price that stays high gets there step by step, without a ceiling, and sooner when more than one pair pays it.
 */
export const HEARSAY = {
  /** The part of what traders usually have in stock that a pair has to trade to say all it can at once. */
  lot: 0.5,
  /** How much of its say a pair gets back in a minute. */
  again: 0.4,
  /** How much is forgotten in a minute of what somebody bought or sold, so that it is news when it happens again. */
  forget: 0.05,
  /** A price counts as at most this much above what the listener believes, or as much below. */
  band: 0.25,
};
const MINUTE = 600;
/** The usual stock of what no trader keeps. */
const FEW = 10;

/** Who traded one good with whom, as far as it still matters. All amounts are in parts of a full say. */
export interface Talk {
  /** What two accounts can still say, by their numbers, the lower one first. */
  pairs: Record<string, { say: number; tick: number }>;
  /** What an account bought less what it sold, and the most and the least that has been. */
  sides: Record<string, { net: number; high: number; low: number; tick: number }>;
}
/** What somebody heard about a good since the last look: how much all of it counts, and that times the price. */
export type Heard = [weight: number, cash: number];
interface Listener {
  heard?: Heard[];
  anchor?: number[];
  fair?: number[];
  target?: number[];
}

/** Lets go of those that nobody could tell from new ones any more. */
function tidy({ pairs, sides }: Talk, tick: number) {
  for (const [key, p] of Object.entries(pairs)) if (p.say + ((tick - p.tick) / MINUTE) * HEARSAY.again >= 1) delete pairs[key];
  for (const [key, s] of Object.entries(sides)) if (s.high - s.low <= ((tick - s.tick) / MINUTE) * HEARSAY.forget) delete sides[key];
}
/** Notes what somebody bought or sold, and returns how much of it is more than ever before. */
function further({ sides }: Talk, owner: number, part: number, tick: number): number {
  const side = (sides[owner] ??= { net: 0, high: 0, low: 0, tick });
  const lost = ((tick - side.tick) / MINUTE) * HEARSAY.forget;
  side.tick = tick;
  const high = Math.max(side.net, side.high - lost),
    low = Math.min(side.net, side.low + lost);
  side.net += part;
  side.high = Math.max(high, side.net);
  side.low = Math.min(low, side.net);
  return side.high - high + (low - side.low);
}

/** Two accounts traded. Everybody else who listens hears of it at once, so that no flood of other trades can hide it. */
export function hear(state: State, good: number, buyer: number, seller: number, qty: number, price: number) {
  const { talk } = state.books[good];
  if (!talk) return;
  const { tick, accounts } = state;
  const { lot, again, band } = HEARSAY;
  const key = Math.min(buyer, seller) + ' ' + Math.max(buyer, seller);
  if (!talk.pairs[key]) tidy(talk, tick);
  const pair = (talk.pairs[key] ??= { say: 1, tick });
  pair.say = Math.min(1, pair.say + ((tick - pair.tick) / MINUTE) * again);
  pair.tick = tick;
  const usual = accounts.reduce((sum, { memory }) => sum + ((memory as Listener | null)?.target?.[good] ?? 0), 0);
  const part = qty / (lot * Math.max(FEW, usual));
  // It is news when either of them has more, or has sold more, than ever before.
  const counts = Math.min(pair.say, Math.max(further(talk, buyer, part, tick), further(talk, seller, -part, tick)));
  if (counts <= 0) return;
  pair.say -= counts;
  accounts.forEach(({ memory }, owner) => {
    const { heard, anchor, fair } = (memory ?? {}) as Listener;
    if (!heard || owner === buyer || owner === seller) return;
    const believed = (anchor ?? fair)![good];
    heard[good][0] += counts;
    heard[good][1] += counts * clamp(price, believed / (1 + band), believed * (1 + band));
  });
}

/** What a listener believes after all it heard since the last time. `most` is how far one full say pulls it. */
export function believe(price: number, heard: Heard[], good: number, most: number): number {
  const [weight, cash] = heard[good];
  if (!weight) return price;
  heard[good] = [0, 0];
  return price + (cash / weight - price) * most * Math.min(1, weight);
}
