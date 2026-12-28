import { CHUNK, DOCK, SPARE, apply, closing, lodeValue, loadOf, outlook, slotsOf, trip, valueOf, type Model, type Node } from './plan';
import { voyages, type Work } from './voyage';

/**
 * Plays the rest of a match in the head, for a ship as it is or as it might be: one shift of digging or one trip to the colony after the
 * other, always whatever brings most a second at that point, until time is up. Prices, rocks, waiting people and what the colony wants wear off on the
 * way as they do in the planner. What is left at the end says what a ship is good for, with everything that it could do in turn, and on the way it
 * notes what held the ship up. That is where the ideas for the next rooms come from.
 */

/** What a ship can be short of. */
export type Strain = 'beds' | 'hold' | 'fly' | 'dig' | 'hands' | 'power' | 'make' | 'care';
export type Strains = Record<Strain, number>;
export interface Season {
  /** Cents that it brings from the moment it begins until the end, and the seconds of that. */
  gain: number;
  seconds: number;
  strains: Strains;
  /** Trips to the colony, and people on them. */
  trips: number;
  people: number;
  work: number;
}
/** Things that it does one after the other at most, and steps that it may try out for that. */
const TURNS = 14;
export const WORK = 170;
/** Rocks that it compares, and loads from one of them before it sells. */
const ROCKS = 2;
const CHUNKS = 3;
/** The colony goes on asking for this much of what it asks for now. Its needs change, but others take their place. */
export const LASTS = 0.4;
/** Of the people that the colony will want more of, this share is left for it. The others see the same fares. */
export const SHARE = { grows: 0.5 };
/** Trips to the colony for which it looks at how much of the match is over. A shift shorter than this counts as one of this many seconds. */
const LEAST = 30;

interface Shift {
  n: Node;
  rate: number;
  kind: 'dig' | 'trip';
  people: number;
}
/** The same picture for a look that goes on until the end. The others see the same fares, and the colony goes on asking for things. */
export function longView(model: Model): Model {
  const seen = model.facts.colony;
  return { ...model, lasts: LASTS, facts: { ...model.facts, colony: seen && { ...seen, grows: seen.grows * SHARE.grows } } };
}
export function season(model: Model, begins: number, steps = WORK): Season {
  const m = longView(model);
  const { ship, left, colony, stations } = m.facts;
  const { n } = outlook(m, left, begins);
  const before = valueOf(m, n);
  const work: Work = { left: steps };
  const strains: Strains = { beds: 0, hold: 0, fly: 0, dig: 0, hands: 0, power: 0, make: 0, care: 0 };
  const { end, trips, people } = playOut(m, n, work, strains);
  const seconds = Math.max(1, left - SPARE - begins);
  for (const k of Object.keys(strains) as Strain[]) strains[k] /= seconds;
  // These hold up everything else, all of the time.
  strains.power = Math.max(0, 1 - Math.min(1, ship.handling.speed ? ship.laden.speed / ship.handling.speed : 1));
  strains.make = m.program.makes.length ? 0.35 : 0.2;
  // People who wait and whom it has no bed for, also if it never thought of a trip because of that.
  const waiting = stations.reduce((sum, { waiting, comes }) => sum + waiting + comes * Math.min(300, left), 0);
  if (colony?.fares.length) strains.beds = Math.min(1, Math.max(0, waiting - ship.care.beds) / 12);
  return { gain: valueOf(m, end) - before, seconds, strains, trips, people, work: steps - work.left };
}
/** One thing after the other from there until the end, always what brings most a second. */
export function playOut(m: Model, from: Node, work: Work, strains?: Strains): { end: Node; trips: number; people: number } {
  const { ship, left, colony, stations } = m.facts;
  const until = left - SPARE;
  let n = from;
  let trips = 0,
    people = 0;
  const rated = (from: Node, to: Node) => (valueOf(m, to) - valueOf(m, from)) / Math.max(LEAST, to.t + closing(m, to) - from.t);
  for (let turn = 0; turn < TURNS && n.t < until - DOCK && work.left > 8; turn++) {
    let best: Shift | null = null;
    const offer = (to: Node | null, kind: Shift['kind'], people = 0) => {
      if (!to || to.t > until) return;
      const rate = rated(n, to);
      if (rate > 0 && (!best || rate > best.rate)) best = { n: to, rate, kind, people };
    };
    // Some digging, and then to the exchange that is nearest to it.
    if (ship.cuts) {
      const near = [...m.lodes.values()].map((l) => ({ l, value: lodeValue(m, n, l) })).filter(({ value }) => value > 0).sort((a, b) => b.value - a.value || a.l.id - b.l.id).slice(0, ROCKS);
      for (const { l } of near) {
        let to: Node | null = n;
        for (let k = 0; k < CHUNKS && to && work.left > 2; k++) {
          work.left--;
          const more = apply(m, to, { do: 'dig', lode: l.id });
          if (!more) break;
          to = more;
        }
        if (to === n || !to) continue;
        let station = 0;
        stations.forEach((at, i) => (station = trip(m, to!, at) < trip(m, to!, stations[station]) ? i : station));
        work.left--;
        offer(apply(m, to, { do: 'sell', station }), 'dig');
      }
    }
    // Or a trip, with whatever fits together best.
    if (colony) for (const { end, voyage } of voyages(m, n, { pace: 0, work, digs: 0 })) offer(end, 'trip', voyage.people);
    if (!best) break;
    const did = best as Shift;
    if (strains) note(m, n, did, strains);
    if (did.kind === 'trip') trips++, (people += did.people);
    n = did.n;
  }
  return { end: n, trips, people };
}
/** Seconds of a shift by what more of something would have made shorter, or what would have made it bring more. */
function note(m: Model, from: Node, { n: to, kind, people }: Shift, strains: Strains) {
  const { ship } = m.facts;
  const time = to.t - from.t;
  if (kind === 'dig') {
    const dug = Object.values(to.dug).reduce((a, b) => a + b, 0) - Object.values(from.dug).reduce((a, b) => a + b, 0);
    const digging = Math.min(time, dug / Math.max(0.05, ship.cuts));
    const carrying = Math.min(time - digging, dug / ship.carries);
    strains.dig += digging;
    strains.hands += carrying;
    strains.fly += time - digging - carrying;
    // Whoever has to go home with a full hold could have stayed.
    if (dug + CHUNK > (ship.size - 1) * 20) strains.hold += digging;
    return;
  }
  const moved = loadOf({ have: to.landed.map((n, i) => Math.max(0, n - from.landed[i])) });
  const carrying = Math.min(time * 0.6, (2 * moved) / ship.carries);
  strains.hands += carrying;
  strains.fly += time - carrying;
  // Every slot was taken on the way there.
  if (moved && slotsOf({ have: to.landed }) + 2 >= ship.size) strains.hold += time;
  // People without a table and a bathroom arrive in a worse mood, and that costs a part of the fare.
  if (people && !(ship.care.seats && ship.care.stalls)) strains.care += time / 5;
}
