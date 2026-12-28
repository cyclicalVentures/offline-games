import { BOT_RANGE, CARRY, distance } from '../shared';
import { BATCHES, STEEL, type Bag } from './bag';
import { atStation, freeAtDepot, reservedFor, type Reserved } from './building';
import { claimsFor, freeIn, lacks, queued, sources, wanting, type Claims } from './claims';
import { defOf, doorstep, hullOf, planOf, sound, working } from './hull';
import { underLimit } from './industry';
import { calm, find, serviceOf, walks } from './moves';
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

/** Real airlocks, including the corridor from each room to the door on its side. */
export function doors(hull: Hull, part?: Part) {
  if (!calm(hull)) return [];
  const goals = part && serviceOf(hull, part);
  return planOf(hull).airlocks.flatMap((door) =>
    !door.leaving && sound(door) && (!goals || walks(hull, door, goals)) ? [doorstep(hull, door)] : []);
}
export function linkedShips(a: Hull, b: Hull, source?: Part, target?: Part) {
  if (a.owner !== b.owner || a.privateStock) return false;
  const ends = doors(b, target);
  return doors(a, source).some((x) => ends.some((y) => distance(x.x, x.y, y.x, y.y) <= BOT_RANGE));
}
export function atExchange(state: State, hull: Hull, station: number, part?: Part) {
  const s = state.world.stations[station];
  return s && !s.colony && doors(hull, part).some((p) => distance(p.x, p.y, s.x, s.y) - s.radius <= BOT_RANGE);
}
export function exportable(hull: Hull, part: Part) {
  return !part.leaving && sound(part) && doors(hull, part).length > 0;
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
  const outside = to.ghost && !to.ghost.lost && (site.foundation || site.launching);
  if (to.part && (to.part.leaving || (route.task === 'supply' && !working(to.part)))) return false;
  if ('station' in from) {
    if (atExchange(state, site, from.station, to.part)) return true;
    return !!outside && atExchange(state, home, from.station) &&
      doors(home).some((d) => distance(d.x, d.y, site.x, site.y) <= BOT_RANGE);
  }
  const source = find(state, from);
  if (!source || !('hull' in source) || !source.part || source.hull.owner !== site.owner ||
    source.hull.privateStock || source.part.leaving || !sound(source.part)) return false;
  if (outside && doors(source.hull, source.part).some((d) => distance(d.x, d.y, site.x, site.y) <= BOT_RANGE)) return true;
  return linkedShips(source.hull, site, source.part, to.part);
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
      if (free && exportable(hull, p)) n += free;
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
  if ('ghost' in job.to) claims.into.get(job.to.ghost)![g] -= job.n;
  return new Materials(state, corp, claims).available(home, from, job, g);
}
