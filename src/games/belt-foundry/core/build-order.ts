import { BOT_RANGE, type GhostView } from '../shared';
import { baySites } from './bay-refit';
import { bag, pour, total, type Bag } from './bag';
import { atStation, freeAtDepot, open, queueOf, type Place } from './building';
import { freeIn, neighbours, queued, sources, stationBy, wanting } from './claims';
import { waitsFor } from './construction';
import { FAR, inPieces } from './floor';
import { cellNumbers, defOf, hullsOf, planOf, sound } from './hull';
import { connected, type Materials } from './materials';
import { besideGhost, between, gets, lockGap, salvageRoute, timeTo } from './moves';
import { fitsNow, movingConnectors } from './refit';
import { RANK } from './rules';
import { reachable } from './status';
import { replaying42, type Ghost, type Hull, type Part, type Spot, type State } from './state';
import { calm, replaying47, together } from './worksite';

type Lot = { from: Spot; hull?: Hull; part?: Part; pile?: State['piles'][number]; place?: Place; stock: Bag; core: Bag; held: Bag };
type Pickup = { lot: Lot; home?: Hull; good: number; n: number; core: boolean };
export type Stage = {
  ghost: Ghost; site: Hull; goal: Ghost; priority: number; rank: number;
  left: Bag; reuse?: Bag; loads: Pickup[]; status: NonNullable<GhostView['build']>['status'];
};
const key = (from: Spot) => 'part' in from ? from.part : 'station' in from ? atStation(from.station)
  : 'pile' in from ? 'pile ' + from.pile : undefined;

/** One calculation per set of job claims. A reservation is a limit on a
 * particular physical source. Nothing enters a room until installation or
 * actual delivery. After assignment claim() replaces that part of the limit. */
function allocate(materials: Materials) {
  const { state, corp, claims, saved } = materials;
  const hulls = hullsOf(state, corp.seat);
  const lots = new Map<ReturnType<typeof key>, Lot>();
  const rows: Stage[] = [];
  const swaps = new Map<Hull, Set<Ghost>>();
  const crews = new Set(corp.bots.map(b => b.home));
  function source(from: Spot, stock: Bag, place?: Place, hull?: Hull, part?: Part): Lot {
    const lot = { from, stock, place, hull, part, core: bag(), held: bag() };
    lots.set(key(from), lot);
    return lot;
  }
  // Honor launch capital and outstanding player transfers before dividing
  // the remainder. Pending pickup jobs have already been subtracted by claims.
  function split(place: Place, group: Lot[], waiting: Bag) {
    const core = saved.get(place)?.slice() ?? bag();
    for (const lot of group) lot.stock.forEach((n, g) => {
      const locked = Math.min(n, core[g]);
      core[g] -= locked;
      lot.core[g] = locked;
      const promised = Math.min(n - locked, waiting[g]);
      waiting[g] -= promised;
      lot.stock[g] -= locked + promised;
    });
  }
  for (const hull of hulls) {
    const group: Lot[] = [];
    for (const part of sources(hull)) {
      if (part.leaving || !sound(part)) continue;
      const stock = bag().map((_, g) => freeIn(claims, part, g));
      if (total(stock)) group.push(source({ hull: hull.id, part: part.id }, stock, hull.id, hull, part));
    }
    split(hull.id, group, queued(corp, claims, hull.id));
    const core = hull.foundation;
    let goal: Ghost | undefined;
    const queue = queueOf(hull);
    const swap = queue.length ? baySites(hull) : undefined;
    const salvage = swap && bag();
    if (swap && salvage) {
      swaps.set(hull, swap);
      for (const p of hull.parts) if (p.leaving && defOf(p).bots) pour(salvage, p.made);
    }
    // A prerequisite inherits its oldest, highest priority dependent. A
    // refit edit can reorder the array but cannot change existing room IDs.
    const section: Stage[] = [];
    for (let i = queue.length - 1; i >= 0; i--) {
      const ghost = queue[i];
      if (!goal || RANK[ghost.priority] > RANK[goal.priority] ||
          (ghost.priority === goal.priority && ghost.id < goal.id)) goal = ghost;
      const incoming = claims.into.get(ghost.id);
      const left = wanting(state, ghost).map((n, g) => Math.max(0, n - (incoming?.[g] ?? 0)));
      // Credit a retiring bay only to the rooms in its own swap.
      // Its parts cannot be picked up, sold or promised to another site.
      let reuse: Bag | undefined;
      if (salvage && swap?.has(ghost) && total(salvage)) {
        reuse = left.map((n, g) => Math.min(n, salvage[g]));
        pour(salvage, reuse, -1);
        pour(left, reuse, -1);
      }
      section.push({ ghost, site: hull, goal, left, reuse, priority: core ? 1000 : RANK[goal.priority],
        rank: 0, loads: [], status: 'waiting' });
    }
    rows.push(...section.reverse());
  }
  state.world.stations.forEach((s, station) => {
    if (s.colony) return;
    const stock = bag().map((_, g) => Math.max(0, freeAtDepot(state, corp, claims, station, g)));
    if (!total(stock)) return;
    const place = atStation(station);
    split(place, [source({ station }, stock, place)], queued(corp, claims, 'depot', station));
  });
  const piles: Lot[] = [];
  for (const pile of state.piles) {
    const n = pile.n - (claims.piles.get(pile.id) ?? 0);
    if (n <= 0 || !rows.some(r => r.left[pile.good] && lockGap(r.site, pile, state) <= BOT_RANGE)) continue;
    const stock = bag();
    stock[pile.good] = n;
    const lot = source({ pile: pile.id }, stock);
    lot.pile = pile;
    piles.push(lot);
  }
  const locations = new Map<Hull, Lot[]>();
  const builders = new Map<Hull, Hull[]>();
  const connectors = new Map<Hull, Set<Ghost>>();
  for (const { site } of rows) {
    if (locations.has(site)) continue;
    const gaps = swaps.get(site) ?? movingConnectors(state, site);
    if (gaps) connectors.set(site, gaps);
    const near = neighbours(state, site).filter(h => together(site, h));
    const homes = [site, ...near].filter(h => crews.has(h.id) && calm(h) && open(h, state));
    builders.set(site, homes);
    const parts = (h: Hull) => sources(h).flatMap(p => lots.get(p.id) ?? []);
    const stations = new Set(homes.map(h => stationBy(state, h)));
    locations.set(site, [...parts(site), ...piles, ...near.flatMap(parts),
      ...[...stations].flatMap(i => i === null ? [] : lots.get(atStation(i)) ?? [])]);
  }

  function canUse(site: Hull, ghost: Ghost, part: Part) {
    return reachable(site, part) && (!inPieces(planOf(site)) || gets(site, part, besideGhost(site, ghost)));
  }
  function route(row: Stage, lot: Lot): Hull | 'local' | undefined {
    const { site, ghost } = row;
    const { from, part, hull } = lot;
    if (hull === site && part) {
      if (!canUse(site, ghost, part)) return;
      return !ghost.lost ? 'local' : crews.has(site.id) ? site : undefined;
    }
    if ('pile' in from) {
      if (crews.has(site.id) && (ghost.lost ? site.collect : !replaying42(state) && !site.foundation) &&
          salvageRoute(site, ghost, lot.pile!, state)) return site;
      return;
    }
    const job = { task: 'build' as const, to: { hull: site.id, ghost: ghost.id } };
    // A door on the hull alone does not prove a carrier can reach the
    // target side of a break. Use the same second leg as crew assignment.
    if (between(state, from, job.to) >= FAR) return;
    for (const home of builders.get(site)!) {
      if ('station' in from && stationBy(state, home) !== from.station) continue;
      if (home !== site && hull && home !== hull && !neighbours(state, home).includes(hull)) continue;
      if (!connected(state, home, from, job)) continue;
      if (corp.bots.some(b => b.home === home.id && timeTo(state, b.at, from) < FAR)) return home;
    }
  }

  // Reserve a complete bill before assigning even the first carrier.
  // Incomplete candidates make no debit until all runnable ones have tried.
  const future = new Map<Hull, Set<number>>();
  const pending: Stage[] = [];
  const stages = new Map<number, Stage>();
  function reserve(row: Stage, partial: boolean) {
    const { site, ghost } = row;
    const left = row.left.slice(), core = saved.rooms.get(ghost.id)?.slice();
    const loads: Pickup[] = [];
    for (const lot of locations.get(site)!) {
      if (!left.some((n, g) => n && (lot.stock[g] || (core?.[g] && lot.core[g])))) continue;
      const home = route(row, lot);
      if (!home) continue;
      left.forEach((n, good) => {
        if (!n) return;
        const held = Math.min(n, core?.[good] ?? 0, lot.core[good]);
        const take = Math.min(n - held, lot.stock[good], core ? Math.max(0, n - core[good]) : n);
        if (!held && !take) return;
        if (held) core![good] -= held;
        left[good] -= held + take;
        const pickup = { lot, good, home: home === 'local' ? undefined : home };
        if (held) loads.push({ ...pickup, n: held, core: true });
        if (take) loads.push({ ...pickup, n: take, core: false });
      });
      if (!total(left)) break;
    }
    const full = !total(left);
    if (!full && !partial) return false;
    for (const { lot, n, good, core } of loads) {
      (core ? lot.core : lot.stock)[good] -= n;
      lot.held[good] += n;
    }
    row.left = left;
    row.loads = loads;
    row.status = !full ? 'short' : claims.into.has(ghost.id) ? 'hauling' :
      loads.some(l => l.home) ? 'waiting' : 'ready';
    return full;
  }
  const rank = (row: Stage) => {
    row.rank = stages.size + 1;
    stages.set(row.ghost.id, row);
  };
  rows.sort((a, b) => b.priority - a.priority ||
    (a.priority === 1000 ? a.site.id - b.site.id : a.goal.id - b.goal.id));
  // The old thruster can occupy more than one connecting room.
  // Try their combined bill at the first connector's rank. An incomplete
  // group yields to independently finishable work before partial allocation.
  function reserveTogether(group: Stage[]) {
    const funded: Stage[] = [];
    for (const member of group) {
      const trial = { ...member };
      if (reserve(trial, false)) {
        funded.push(trial);
        continue;
      }
      for (const paid of funded) for (const { lot, core, good, n } of paid.loads) {
        (core ? lot.core : lot.stock)[good] += n;
        lot.held[good] -= n;
      }
      pending.push(...group);
      return;
    }
    for (const paid of funded) rank(paid);
  }
  const grouped = new Set<Stage>();
  for (const row of rows) {
    if (grouped.has(row)) continue;
    const { site, ghost } = row;
    const group = connectors.get(site);
    if (group?.has(ghost)) {
      const members = rows.filter(r => r.site === site && group.has(r.ghost));
      for (const member of members) grouped.add(member);
      reserveTogether(members);
      continue;
    }
    const next = future.get(site) ?? new Set<number>();
    const waits = waitsFor(site, ghost, state);
    const cells = cellNumbers(ghost);
    const joins = cells.some(c => (c % 64 && next.has(c - 1)) || (c % 64 < 63 && next.has(c + 1)) ||
      next.has(c - 64) || next.has(c + 64));
    if (waits === 'space' || (waits === 'support' && (!joins || !fitsNow(state, site, site.parts, [ghost]))) ||
        (!site.parts.length && ghost.type !== 'command' && !joins)) {
      row.status = 'blocked';
      pending.push(row);
    } else if (reserve(row, false)) {
      for (const c of cells) next.add(c);
      future.set(site, next);
      rank(row);
    } else pending.push(row);
  }
  for (const row of pending) {
    if (row.status !== 'blocked') reserve(row, true);
    rank(row);
  }
  const held = (from: Spot, g: number) => lots.get(key(from))?.held[g] ?? 0;
  // An unfinished local bill can use the same units from a store it can
  // reach. A bot's claims protect them in transit. Reallocate on delivery.
  function movableOutput(from: Part, to: Part, g: number) {
    const lot = lots.get(from.id);
    if (!lot?.held[g] || !lot.hull || to.leaving) return 0;
    let movable = 0;
    for (const { site, ghost, status, loads } of stages.values()) {
      if (status !== 'short' || site !== lot.hull || ghost.lost) continue;
      for (const load of loads) {
        if (load.lot === lot && load.good === g && !load.home && !load.core && canUse(site, ghost, to))
          movable += load.n;
      }
    }
    return movable;
  }
  function assigned(from: Spot, g: number, n: number) {
    const lot = lots.get(key(from));
    if (lot) lot.held[g] -= n;
  }
  const remaining = (part: Part, g: number) => lots.get(part.id)?.stock[g] ?? 0;
  return { stages, held, movableOutput, assigned, remaining, connectors, swaps };
}

const plans = new WeakMap<Materials, ReturnType<typeof allocate>>();
export function buildAllocations(materials: Materials) {
  if (replaying47()) return;
  let plan = plans.get(materials);
  if (!plan && materials.state.hulls.some(h => h.owner === materials.corp.seat && h.ghosts.length)) {
    plan = allocate(materials);
    plans.set(materials, plan);
  }
  return plan;
}
