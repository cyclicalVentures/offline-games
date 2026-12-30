import { BOT_RANGE, coreOf, isHall, type Placed } from '../shared';
import { replaying58, stranded } from './bay-refit';
import { KINDS, bag, type Bag } from './bag';
import { freeAboard, neighbours, stationBy, wanting, type Claims } from './claims';
import { cellNumbers, defOf, hullsOf } from './hull';
import { calm, replaying46, replaying47, together } from './worksite';
import { lockGap } from './moves';
import { portsOf } from './ports';
import { reachable } from './status';
import type { Corp, Ghost, Hull, State } from './state';

/** Whether anyone who lives on a hull can leave it. On a new one, corridors may still be missing between the quarters and the airlock. */
export const open = (hull: Hull, state?: State) => portsOf(hull, state).some(({ part }) => reachable(hull, part));

/**
 * What the core of a new ship still lacks, in the order in which it is built. Null when there is nothing that counts
 * as a core: the ship is running already, or it was laid out before every room needed a corridor.
 */
export function coreLeft(hull: Hull): Ghost[] | null {
  if (!hull.foundation || !hull.ghosts.length) return null;
  const all = [...hull.parts, ...hull.ghosts];
  const core = coreOf(all, new Set(hull.parts.keys()));
  return core && core.flatMap((i) => (i < hull.parts.length ? [] : [all[i] as Ghost]));
}

const ORDER = { high: 0, medium: 1, low: 2 } as const;
const beside = (c: number) => [c - 1, c + 1, c - 64, c + 64];

/** The first module on the shortest way from what is there to `goal`, by the walls that they share. */
export function chain<T extends Placed>(left: readonly T[], reached: ReadonlySet<number>, goal: T): T | null {
  const owner = new Map<number, T>();
  for (const m of left) for (const c of cellNumbers(m)) owner.set(c, m);
  const from = new Map<T, T | null>([[goal, null]]);
  const queue = [goal];
  for (const m of queue)
    for (const c of cellNumbers(m))
      for (const n of beside(c)) {
        if (reached.has(n)) return m;
        const other = owner.get(n);
        if (other && !from.has(other)) {
          from.set(other, m);
          queue.push(other);
        }
      }
  return null;
}

/**
 * Everything planned on a hull, in the order in which it is finished. What matters most comes first, and right before
 * it whatever joins it to the part that stands: corridors, so that bots can get in, or else the shortest chain of rooms.
 */
function sequence(hull: Hull): Ghost[] {
  const left = new Set(hull.ghosts);
  const order: Ghost[] = [];
  const reached = new Set(hull.parts.flatMap(cellNumbers));
  /** Cells of corridors, in place or earlier in the order, and of those that are still to come. */
  const halls = new Set(hull.parts.filter(isHall).flatMap(cellNumbers));
  const plans = new Map(hull.ghosts.filter(isHall).map((g) => [cellNumbers(g)[0], g]));
  const add = (g: Ghost) => {
    left.delete(g);
    order.push(g);
    for (const c of cellNumbers(g)) {
      reached.add(c);
      if (isHall(g)) halls.add(c), plans.delete(c);
    }
  };
  /** Corridors from the nearest one that is there to a room, or none if no corridor leads to it. */
  const way = (goal: Ghost): Ghost[] => {
    const edge = [...new Set(cellNumbers(goal).flatMap(beside))];
    if (edge.some((c) => halls.has(c))) return [];
    const from = new Map<number, number | null>();
    const queue = edge.filter((c) => plans.has(c));
    for (const c of queue) from.set(c, null);
    for (const c of queue)
      if (beside(c).some((n) => halls.has(n))) {
        const list: Ghost[] = [];
        for (let at: number | null = c; at !== null; at = from.get(at)!) list.push(plans.get(at)!);
        return list;
      } else
        for (const n of beside(c))
          if (plans.has(n) && !from.has(n)) {
            from.set(n, c);
            queue.push(n);
          }
    return [];
  };
  const rescue = stranded(hull);
  const goals = [...hull.ghosts].map((g, i) => ({ g, i })).sort((a, b) =>
    ORDER[a.g.priority] - ORDER[b.g.priority] ||
    (rescue ? Number(!!defOf(b.g).bots) - Number(!!defOf(a.g).bots) : 0) ||
    (replaying47() ? a.i - b.i : a.g.id - b.g.id));
  for (const { g } of goals) {
    if (!left.has(g)) continue;
    const { floor, energy } = defOf(g);
    if (!isHall(g) && (floor || energy)) way(g).forEach(add);
    for (let i = 0; i < 400 && reached.size && left.has(g); i++) {
      const next = chain([...left], reached, g);
      if (!next) break;
      add(next);
    }
    if (left.has(g)) add(g);
  }
  return order;
}
/** A room that is shot away twice leaves two plans that look the same, so the plans themselves are compared too. */
const known = new WeakMap<Hull, { key: string; ghosts: Ghost[]; list: Ghost[] }>();
/** What is planned on a hull, in the order in which bots finish it. Of a new ship only the core, for as long as that lacks something. */
export function queueOf(hull: Hull): Ghost[] {
  if (!hull.ghosts.length) return [];
  const key = [replaying47(), replaying58(), hull.foundation, ...[...hull.parts, ...hull.ghosts].map((m) => `${m.id}.${m.x}.${m.y}.${m.rot}.${m.priority}`), hull.parts.length].join();
  const old = known.get(hull);
  if (old?.key === key && old.ghosts.every((g, i) => g === hull.ghosts[i])) return old.list;
  const core = coreLeft(hull);
  const list = core?.length ? core : sequence(hull);
  known.set(hull, { key, ghosts: [...hull.ghosts], list });
  return list;
}

/** Own goods at a station that no order and no bot has been promised. */
export const freeAtDepot = (state: State, corp: Corp, claims: Claims, station: number, good: number) => {
  const { stock, held } = state.accounts[corp.seat];
  return stock[station][good] - held[station][good] - (claims.depotOut.get(station)?.[good] ?? 0);
};

/** Where goods lie: in a hull, by its number, or at a station. */
export type Place = number | `station ${number}`;
export const atStation = (station: number): Place => `station ${station}`;
/** Goods that are spoken for, by the place where they lie. */
export interface Reserved {
  get(place: Place): Bag | undefined;
  values(): Iterable<Bag>;
  /** What is set aside for each room of a core, by the number of the room. */
  rooms: ReadonlyMap<number, Bag>;
}
const NONE: Reserved = Object.assign(new Map<Place, Bag>(), { rooms: new Map() });
/**
 * What new ships still need for their core and nothing else may use. Every unit is held once, where it lies. It is
 * worked out from the plans and the stores each time, so it ends with the plan and there is nothing to save.
 */
export function reservedFor(state: State, corp: Corp, claims: Claims): Reserved {
  let held: Map<Place, Bag> | null = null;
  const rooms = new Map<number, Bag>();
  const hulls = hullsOf(state, corp.seat);
  for (const site of hulls) {
    const core = site.foundation && coreLeft(site);
    if (!core || !core.length) continue;
    const need = bag();
    const wants = core.map((ghost) => {
      const coming = claims.into.get(ghost.id);
      const want = wanting(state, ghost).map((n, g) => Math.max(0, n - (coming?.[g] ?? 0)));
      want.forEach((n, g) => (need[g] += n));
      return want;
    });
    const all = [...need];
    const builders = neighbours(state, site).filter((h) => h.parts.length && calm(h) && together(h, site));
    const from = new Set([site, ...builders, ...builders.flatMap((h) => neighbours(state, h).filter((s) => together(s, h) && together(s, site)))]);
    held ??= new Map();
    const take = (key: Place, free: (g: number) => number) => {
      const mine = held!.get(key) ?? bag();
      for (let g = 0; g < KINDS; g++) {
        const n = Math.min(need[g], Math.max(0, free(g) - mine[g]));
        mine[g] += n;
        need[g] -= n;
      }
      held!.set(key, mine);
    };
    for (const hull of hulls) {
      if (!from.has(hull) || !hull.parts.length || (hull !== site && hull.privateStock)) continue;
      const free = freeAboard(hull, claims);
      take(hull.id, (g) => free[g]);
    }
    const stations = new Set(builders.map((h) => stationBy(state, h)));
    for (const station of stations)
      if (station !== null) take(atStation(station), (g) => freeAtDepot(state, corp, claims, station, g));
    const got = all.map((n, g) => n - need[g]);
    // Keep the same total launch reserve. A damaged or old, underfunded
    // core must still be able to finish its affordable connecting rooms.
    const reserve = (ghost: Ghost, i: number) => {
      const mine = wants[i].map((n, g) => Math.min(n, got[g]));
      mine.forEach((n, g) => (got[g] -= n));
      rooms.set(ghost.id, mine);
    };
    if (!replaying47()) core.forEach((ghost, i) => {
      if (wants[i].every((n, g) => n <= got[g])) reserve(ghost, i);
    });
    core.forEach((ghost, i) => {
      if (!rooms.has(ghost.id)) reserve(ghost, i);
    });
  }
  return held ? Object.assign(held, { rooms }) : NONE;
}

/** What bots of a hull may use to build something new: free goods aboard, in own ships beside it, and at the depot. */
export function inReach(state: State, corp: Corp, hull: Hull, claims: Claims, site?: Hull): Bag {
  const held = reservedFor(state, corp, claims);
  const sum = bag();
  for (const h of [hull, ...neighbours(state, hull)]) {
    if (h.privateStock || !together(hull, h)) continue;
    // A donor beside the parent must be able to deliver to the proposed
    // hull as well. Rotation can put it outside the relative speed limit.
    if (site && h !== hull && !replaying46() && (!together(h, site) || lockGap(h, site, state) > BOT_RANGE)) continue;
    const mine = held.get(h.id);
    freeAboard(h, claims).forEach((n, g) => (sum[g] += Math.max(0, n - (mine?.[g] ?? 0))));
  }
  const station = stationBy(state, hull);
  if (station !== null) {
    const mine = held.get(atStation(station));
    for (let g = 0; g < KINDS; g++) sum[g] += Math.max(0, freeAtDepot(state, corp, claims, station, g) - (mine?.[g] ?? 0));
  }
  return sum;
}
