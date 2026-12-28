import { BARREL, GOODS, LIFE, ticks, type Doing, type PersonNeed, type Service, type Stock } from '../../shared';
import { indexOf } from '../bag';
import { defOf, planOf, working } from '../hull';
import { ACROSS, halt, timeTo } from '../moves';
import type { Hull, Part, State } from '../state';
import { recordGoods } from '../throughput';
import { pourOut } from './air';
import { WATER, type Walker } from './folk';
import type { Errand, Person } from './state';

export type Visit = Extract<Errand, { do: 'visit' }>;
export const ACTS: Record<Service['kind'], Doing> = { meal: 'eat', wash: 'wash', play: 'play' };
export const GIVES: Record<Service['kind'], readonly PersonNeed[]> = { meal: ['hunger', 'thirst'], wash: ['hygiene'], play: ['recreation'] };
export const serviceOf = (part: Part) => defOf(part).service!;

/** Whether everything for one visit lies in the room. */
export function stocked(part: Part, uses: Stock): boolean {
  return Object.entries(uses).every(([good, n]) => {
    const g = indexOf[good as keyof Stock];
    return part.input![g] * BARREL + (g === WATER ? part.room!.opened : 0) >= n * BARREL;
  });
}
/** Takes out what one visit uses. Half barrels come out of an opened one. */
export function useUp(state: State, hull: Hull, part: Part, uses: Stock) {
  for (const [good, n] of Object.entries(uses)) {
    const g = indexOf[good as keyof Stock];
    if (Number.isInteger(n) && part.input![g] >= n) {
      part.input![g] -= n;
      state.ledger.consumed[g] += n;
      recordGoods(state, hull, 'used', g, n);
    } else pourOut(state, hull, part, n * BARREL);
  }
}
export const missing = (part: Part, uses: Stock) =>
  Object.keys(uses).flatMap((good) => (stocked(part, { [good]: uses[good as keyof Stock] }) ? [] : [GOODS[indexOf[good as keyof Stock]]]));

export const visitOf = (p: Person, part: Part): Visit | null => (p.errand?.do === 'visit' && p.errand.part === part.id ? p.errand : null);
/** People who have set out for a room and are not in it yet. */
const underWay = (people: readonly Person[], part: Part) => people.reduce((n, p) => n + (visitOf(p, part)?.step === 'way' ? 1 : 0), 0);

/** Ticks until somebody with so many people before them has a turn. Without a number, somebody who came now. */
export function waitAt(state: State, part: Part, people: readonly Person[], ahead = part.room!.queue.length + underWay(people, part)): number {
  const { seconds } = serviceOf(part);
  const { users } = part.room!;
  const turn = ticks(seconds);
  const ends = users.map((id) => {
    if (id === null) return 0;
    const { doing } = people.find((p) => p.id === id) ?? {};
    return doing && doing.what !== 'walk' && doing.until ? Math.max(0, doing.until - state.tick) : turn;
  });
  for (let n = ahead; n > 0; n--) ends[ends.indexOf(Math.min(...ends))] += turn;
  return Math.min(...ends);
}
/** The room where somebody has their turn soonest, or null if there is none with a place to wait. `but` is one that does not count. */
export function choose(state: State, hull: Hull, p: Walker, kind: Service['kind'], people: readonly Person[], but?: Part): { part: Part; time: number } | null {
  let best: { part: Part; time: number } | null = null;
  for (const part of planOf(hull).services) {
    const service = serviceOf(part);
    if (part === but || service.kind !== kind || !working(part)) continue;
    if (p.shun?.part === part.id && p.shun.until > state.tick) continue;
    const { users, queue } = part.room!;
    const there = users.filter((id) => id !== null).length + queue.length + underWay(people, part);
    if (there >= service.places.length + service.queue.length) continue;
    const way = timeTo(state, p.at, { hull: hull.id, part: part.id }, 'passenger');
    if (way >= ACROSS) continue;
    // An empty counter may be filled again before long.
    const time = way + waitAt(state, part, people) + (stocked(part, service.uses) ? 0 : ticks(5));
    if (!best || time < best.time) best = { part, time };
  }
  return best;
}

/**
 * Gives free places to those who wait, first come first. Whoever is not there any more, for whatever reason, loses the place,
 * so nothing else has to look after it.
 */
export function runRooms(state: State, hull: Hull, people: readonly Walker[]) {
  const byId = new Map(people.map((p) => [p.id, p]));
  for (const part of planOf(hull).services) {
    const room = part.room!;
    if (!room.queue.length && room.users.every((id) => id === null)) continue;
    const open = working(part);
    const here = (id: number, step: Visit['step']) => {
      const p = byId.get(id);
      const visit = p && visitOf(p, part);
      if (!visit || visit.step !== step) return null;
      if (open) return { p, visit };
      leave(state, p);
      return null;
    };
    room.users.forEach((id, spot) => {
      if (id !== null && here(id, 'place')?.visit.spot !== spot) room.users[spot] = null;
    });
    if (!room.queue.length) continue;
    room.queue = room.queue.filter((id) => here(id, 'queue'));
    for (let spot = 0; spot < room.users.length && room.queue.length; spot++) {
      if (room.users[spot] !== null) continue;
      const p = byId.get(room.queue.shift()!)!;
      room.users[spot] = p.id;
      moveUp(state, p, visitOf(p, part)!, 'place', spot);
    }
    room.queue.forEach((id, spot) => {
      const p = byId.get(id)!;
      const visit = visitOf(p, part)!;
      if (visit.spot !== spot) moveUp(state, p, visit, 'queue', spot);
    });
  }
}
function moveUp(state: State, p: Walker, visit: Visit, step: Visit['step'], spot: number) {
  visit.step = step;
  visit.spot = spot;
  halt(state, p);
}
/** Gives up what somebody was about to do. The room notices by itself. */
export function leave(state: State, p: Walker) {
  p.errand = null;
  halt(state, p);
}
/** Somebody who came in takes a free place, or the end of the queue. False when both are taken. */
export function comeIn(state: State, part: Part, p: Walker, visit: Visit): boolean {
  const { users, queue } = part.room!;
  const free = queue.length ? -1 : users.indexOf(null);
  if (free < 0 && queue.length >= serviceOf(part).queue.length) return false;
  visit.since = state.tick;
  if (free >= 0) users[free] = p.id;
  else queue.push(p.id);
  visit.step = free >= 0 ? 'place' : 'queue';
  visit.spot = free >= 0 ? free : queue.length - 1;
  return true;
}
/** What an extra portion of a meal is good for: the health that comes back in a day. */
export const REMEDY = LIFE.heal.rate * 2;
