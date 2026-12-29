import { BOT_RANGE, CARRY, distance } from '../shared';
import { BATCHES, STEEL, type Bag } from './bag';
import { atStation, freeAtDepot, reservedFor, type Reserved } from './building';
import { claimsFor, freeIn, lacks, queued, sources, wanting, type Claims } from './claims';
import { defOf, hullOf, sound, working } from './hull';
import { underLimit } from './industry';
import { replaying47, together } from './worksite';
import { calm, find, ghostAt, serviceOf, walks } from './moves';
import { portsOf, replaying44 } from './ports';
import { inFight } from './staff';
import type { Corp, Hull, Job, Part, Spot, State } from './state';

/** What the next batch actually needs, after the bin and every assigned carrier. */
export function batchShort(part: Part, claims: Claims, g: number) {
  const fab = part.fab!;
  if (fab.good === null || fab.gives || fab.queue?.paused || fab.work?.paused || ((fab.queue || fab.work) && fab.left)) return 0;
  const n = BATCHES[fab.good]!.inputs[g];
  return Math.max(0, n - part.input![g] - (claims.into.get(part.id)?.[g] ?? 0));
}

/** Reserve the donor's own work before offering anything to a neighbour. */
function demand(state: State, hull: Hull, claims: Claims): Bag {
  const keep = queued(state.corps[hull.owner], claims, hull.id);
  for (const ghost of hull.ghosts) {
    const coming = claims.into.get(ghost.id);
    wanting(state, ghost).forEach((n, g) => keep[g] += Math.max(0, n - (coming?.[g] ?? 0)));
  }
  const fight = inFight(state, hull);
  for (const part of hull.parts) {
    if (part.leaving) continue;
    if (part.hp < defOf(part).integrity) {
      const bringing = claims.repairs.get(part.id);
      lacks(state, part).forEach((n, g) => keep[g] += Math.max(0, n - (bringing?.[g] ?? 0)));
    }
    if (!working(part)) continue;
    if (part.fab && underLimit(state, hull, part)) {
      keep.forEach((_, g) => keep[g] += batchShort(part, claims, g));
    }
    const bin = defOf(part).weapon?.bin;
    if (fight && bin) keep[STEEL] += Math.max(0, Math.min(CARRY, bin) - part.input![STEEL] - (claims.into.get(part.id)?.[STEEL] ?? 0));
  }
  return keep;
}

/** Usable bot entrances, including the corridor from each room to the door on its side. */
export function doors(hull: Hull, part?: Part, state?: State) {
  if (!calm(hull)) return [];
  const goals = part && serviceOf(hull, part);
  return portsOf(hull, state).flatMap(({ part: door, at }) =>
    !door.leaving && (!goals || walks(hull, door, goals)) ? [at] : []);
}
export function linkedShips(a: Hull, b: Hull, source?: Part, target?: Part, state?: State) {
  return !a.privateStock && transferPath(a, b, source, target, state);
}

/** Explicit transfers may use the owner's private stores. The route itself
 * must meet the same door, walkway and relative speed checks as supply. */
export function transferPath(a: Hull, b: Hull, source?: Part, target?: Part, state?: State) {
  if (a.owner !== b.owner || !together(a, b)) return false;
  const ends = doors(b, target, state);
  return doors(a, source, state).some((x) => ends.some((y) => distance(x.x, x.y, y.x, y.y) <= BOT_RANGE));
}
export function atExchange(state: State, hull: Hull, station: number, part?: Part) {
  const s = state.world.stations[station];
  return s && !s.colony && doors(hull, part, state).some((p) => distance(p.x, p.y, s.x, s.y) - s.radius <= BOT_RANGE);
}
export function exportable(hull: Hull, part: Part, state?: State) {
  return !part.leaving && sound(part) && doors(hull, part, state).length > 0;
}

type Route = Pick<Job, 'task' | 'to'>;
export function sharedTrip({ task, to }: Route, from: Spot) {
  return (task === 'supply' || task === 'repair' || task === 'build') &&
    'hull' in to && ('station' in from || ('part' in from && from.hull !== to.hull));
}

/** A new hull can be built from outside before it has an airlock. In that case
 * the builder's own airlock is the departure point for a depot pickup. */
export function connected(state: State, home: Hull, from: Spot, route: Route) {
  const to = find(state, route.to);
  if (!to || !('hull' in to) || home.owner !== to.hull.owner || !calm(home) || !calm(to.hull)) return false;
  const site = to.hull;
  if (!together(home, site)) return false;
  // A helper can fit a missing exterior airlock from outside, just as it
  // starts a new hull. This never admits it to a sealed storage room.
  const repair = !replaying44() && to.ghost?.type === 'airlock' && home !== site && !portsOf(site, state).length;
  const outside = repair || (to.ghost && !to.ghost.lost && (site.foundation || site.launching));
  const face = repair ? ghostAt(site, to.ghost!) : site;
  if (to.part && (to.part.leaving || (route.task === 'supply' && !working(to.part)))) return false;
  if ('station' in from) {
    if (atExchange(state, site, from.station, to.part)) return true;
    return !!outside && atExchange(state, home, from.station) &&
      doors(home, undefined, state).some((d) => distance(d.x, d.y, face.x, face.y) <= BOT_RANGE);
  }
  const source = find(state, from);
  if (!source || !('hull' in source) || !source.part || source.hull.owner !== site.owner ||
    !together(source.hull, site) || !together(source.hull, home) || source.hull.privateStock || source.part.leaving || !sound(source.part)) return false;
  if (outside && doors(source.hull, source.part, state).some((d) => distance(d.x, d.y, face.x, face.y) <= BOT_RANGE)) return true;
  return linkedShips(source.hull, site, source.part, to.part, state);
}

/** A short-lived view over the same claims that assignment updates. Only the
 * donor's own needs are cached. A second bot sees the first bot's debit. */
export class Materials {
  private readonly protected = new Map<number, Bag>();
  private readonly promised = new Map<number, Bag>();
  constructor(
    readonly state: State, readonly corp: Corp, readonly claims: Claims,
    readonly saved: Reserved = reservedFor(state, corp, claims),
  ) {}
  depot(station: number, g: number, core = false) {
    let held = this.promised.get(station);
    if (!held) this.promised.set(station, held = queued(this.corp, this.claims, 'depot', station));
    return Math.max(0, freeAtDepot(this.state, this.corp, this.claims, station, g) -
      held[g] - (core ? 0 : this.saved.get(atStation(station))?.[g] ?? 0));
  }
  spare(hull: Hull, g: number, core = false) {
    if (hull.privateStock || hull.owner !== this.corp.seat) return 0;
    let keep = this.protected.get(hull.id);
    if (!keep) this.protected.set(hull.id, keep = demand(this.state, hull, this.claims));
    let n = 0;
    for (const p of sources(hull)) {
      const free = freeIn(this.claims, p, g);
      if (free && exportable(hull, p, this.state)) n += free;
    }
    // The player has already committed a launch core. Its own reservation
    // precedes ordinary construction and must not be subtracted twice.
    const held = this.saved.get(hull.id)?.[g] ?? 0;
    return Math.max(0, n - keep[g] - held) + (core ? Math.min(n, held) : 0);
  }
  available(home: Hull, from: Spot, route: Route, g: number) {
    if (!connected(this.state, home, from, route)) return 0;
    const core = 'ghost' in route.to && this.saved.rooms.has(route.to.ghost);
    return 'station' in from ? this.depot(from.station, g, core)
      : 'part' in from ? this.spare(hullOf(this.state, from.hull)!, g, core) : 0;
  }
}

/** Recheck at pickup. Temporarily exclude this bot's own promise from the
 * derived claims, never from the physical stock. */
export function stillFree(state: State, corp: Corp, home: Hull, job: Job) {
  const claims = claimsFor(state, corp);
  const from = job.from!;
  const g = job.good!;
  const held = 'station' in from ? claims.depotOut.get(from.station) : 'part' in from ? claims.out.get(from.part) : undefined;
  if (!held) return 0;
  held[g] -= job.n;
  // The physical claim already replaced its exact source allocation. Recheck
  // that source and route, without debiting the room against its own job.
  if (!replaying47() && job.task === 'build') {
    if (!connected(state, home, from, job)) return 0;
    if ('station' in from) return Math.max(0, freeAtDepot(state, corp, claims, from.station, g));
    const source = find(state, from);
    return source && 'part' in source && source.part ? freeIn(claims, source.part, g) : 0;
  }
  if ('ghost' in job.to) claims.into.get(job.to.ghost)![g] -= job.n;
  return new Materials(state, corp, claims).available(home, from, job, g);
}
