import { clamp } from '../../../shared';
import { indexOf } from '../../bag';
import type { Learned, Minute, Town } from '../town-state';
import { CULTURES, EXPORTS, FARE, FOOD, LATTICE, WATER } from './numbers';

/**
 * What the colony expects others to do at a price. It begins with these guesses and goes on from what really happened,
 * counted from the time when they must have set out.
 */

/** Units in a minute that would come or go at the usual price, all companies together. */
const { steel, wire, polymer, truss, control, carbon, stellium, wafer } = indexOf;
const FLOW: Record<number, number> = {
  [FOOD]: 30, [WATER]: 45, [steel]: 24, [wire]: 24, [polymer]: 14, [truss]: 7, [control]: 4, [carbon]: 24, [wafer]: 16, [stellium]: 8,
  [CULTURES]: 3, [LATTICE]: 2,
};
type Curve = readonly (readonly [at: number, share: number])[];
/**
 * Share of the flow at each price, as a part of what the good costs at the exchanges. It is a long way there, so nobody brings
 * anything for the price at home, and nobody fetches what is cheaper at home. Whoever sells it on needs some of the difference.
 */
const SELLERS: Curve = [[1, 0], [1.1, 0.15], [1.25, 0.5], [1.4, 0.75], [1.7, 1], [2.3, 1.25], [3, 1.45], [4.5, 1.7], [6, 1.9]];
const BUYERS: Curve = [[0.5, 1.6], [0.7, 1.3], [0.85, 1], [0.95, 0.65], [1.05, 0.35], [1.25, 0.12], [1.6, 0]];
export function along(curve: Curve, at: number): number {
  if (at <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [b, y] = curve[i];
    if (at > b) continue;
    const [a, x] = curve[i - 1];
    return x + ((y - x) * (at - a)) / (b - a);
  }
  return curve.at(-1)![1];
}
export const newLearned = (): Learned => ({ goods: {}, fare: FARE.level });
const isExport = (good: number) => EXPORTS.some((e) => e.good === good);
const known = (learned: Learned, good: number) => (learned.goods[good] ?? 1000) / 1000;

/**
 * The price at which others really do what they would do at `part` of the usual one. When too few come, it takes more to
 * bring as many, and when nobody buys, it takes less to sell as many.
 */
export const really = (learned: Learned, good: number, part: number) => (isExport(good) ? part * known(learned, good) : part / known(learned, good));
/** Units in a minute that others would bring, or fetch, at a price in cents, when the good costs `base` elsewhere. */
export const flowAt = (learned: Learned, good: number, price: number, base: number) => {
  const part = price / base;
  return FLOW[good] * (isExport(good) ? along(BUYERS, part / known(learned, good)) : along(SELLERS, part * known(learned, good)));
};

/** Prices it thinks about, as parts of the usual one. */
const BIDS = [1.05, 1.1, 1.15, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.2, 2.5, 3, 3.6, 4.4, 5.2, 6];
const ASKS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.2, 1.3, 1.5];
/**
 * The price at which it gains the most in a minute from units that are worth `worth` to it: how many come at that price
 * times what it gains on each. Null when there is nothing to gain.
 */
export function bestPrice(learned: Learned, good: number, worth: number, base: number): number | null {
  const sells = isExport(good);
  let best: number | null = null,
    most = 0;
  for (const part of sells ? ASKS : BIDS) {
    const price = part * base;
    const gain = flowAt(learned, good, price, base) * (sells ? price - worth : worth - price);
    if (gain > most) {
      most = gain;
      best = price;
    }
  }
  return best;
}

/** Cents for a person at which so many come in a minute. */
export const fareFor = (learned: Learned, rate: number) => learned.fare * along(FARE.curve, clamp(rate, 0, FARE.most));
/** The same the other way round. */
export function comersAt(learned: Learned, fare: number): number {
  const part = fare / learned.fare;
  const { curve } = FARE;
  if (part <= curve[0][1]) return 0;
  for (let i = 1; i < curve.length; i++) {
    const [b, y] = curve[i];
    if (part > y) continue;
    const [a, x] = curve[i - 1];
    return a + ((b - a) * (part - x)) / (y - x);
  }
  return FARE.most;
}

/** Minutes between a price and what it brings, for goods and for people. The mean of a quick ship and a big one. */
const LAG = { goods: 4, people: 7 };
/** Minutes that it looks at together, and how much it believes them. */
const WINDOW = 5;
const BELIEVES = { goods: 0.05, people: 0.08 };
/** How far it lets itself be taught about goods, in thousandths. */
const TAUGHT = [600, 1600] as const;
const SOLD = [350, 2000] as const;
export const KEPT = LAG.people + WINDOW + 1;

export const newMinute = (): Minute => ({ fare: 0, people: 0, units: {}, parts: {} });
/** Call once a minute, after the minute was added to the list. */
export function learn(town: Town) {
  const { minutes, learned } = town;
  const pull = (real: number, expected: number, believes: number) => 1 + believes * clamp((real - expected) / Math.max(expected, 1), -1, 1);
  const span = (lag: number) => minutes.slice(-WINDOW).map((m, i, all) => ({ m, then: minutes[minutes.length - all.length + i - lag] }));

  for (const good of Object.keys(FLOW).map(Number)) {
    let expected = 0,
      real = 0,
      asked = 0;
    for (const { m, then } of span(LAG.goods)) {
      const part = then?.parts[good];
      if (!part) continue;
      asked++;
      expected += flowAt(learned, good, part, 1000);
      real += m.units[good] ?? 0;
    }
    // A price that was not up for all of that time says little.
    if (asked < WINDOW) continue;
    const [low, high] = isExport(good) ? SOLD : TAUGHT;
    learned.goods[good] = Math.round(clamp(known(learned, good) * 1000 * pull(real, expected, BELIEVES.goods), low, high));
  }
  const people = span(LAG.people).filter(({ then }) => then?.fare);
  if (people.length < WINDOW) return;
  const expected = people.reduce((sum, { then }) => sum + comersAt(learned, then!.fare), 0);
  const real = people.reduce((sum, { m }) => sum + m.people, 0);
  // More came than it reckoned with, so it needs to pay less for as many.
  learned.fare = Math.round(clamp(learned.fare / pull(real, expected, BELIEVES.people), ...FARE.range));
}
