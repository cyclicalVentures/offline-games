import { buildAllocations, type Stage } from './build-order';
import { GOODS, addStock, type BuildSupply, type GhostView, type OwnShipView, type View } from '../shared';
import { bag, pour, toStock, type Bag } from './bag';
import { atStation, open, queueOf, type Place } from './building';
import { freeAboard, lacks, neighbours, queued, sources, stationBy, takeable, wanting } from './claims';
import { cellNumbers, defOf, hullsOf, planOf, sound } from './hull';
import { atExchange, doors, linkedShips, type Materials } from './materials';
import { between, calm, timeTo } from './moves';
import { FAR } from './floor';
import { opens } from './store';
import { fitsNow, isStill } from './refit';
import { replaying46, together } from './worksite';
import type { Ghost, Hull, State } from './state';

export function waitsFor(hull: Hull, ghost: Ghost, state?: State): GhostView['waits'] {
  const { solid } = planOf(hull);
  const cells = cellNumbers(ghost);
  if (cells.some((c) => solid[c])) return 'space';
  if (hull.parts.length && !cells.some((c) => solid[c - 1] || solid[c + 1] || solid[c - 64] || solid[c + 64])) return 'support';
  if (state && !fitsNow(state, hull, hull.parts, [ghost])) return 'space';
  return replaying46() && !ghost.lost && !isStill(hull) ? 'stop' : 'materials';
}

/** One forecast for the pending rooms, the editor and the fabrication queue.
 * Physical reservations still belong exclusively to the carrier jobs. */
function divide(materials: Materials) {
  const { state, corp, claims, saved } = materials;
  const hulls = hullsOf(state, corp.seat);
  const free = new Map<Place, Bag>();
  const offered = new Map<Place, Bag>();
  for (const h of hulls) {
    const held = saved.get(h.id);
    const waiting = queued(corp, claims, h.id);
    const stock = freeAboard(h, claims).map((n, g) => Math.max(0, n - waiting[g] - (held?.[g] ?? 0)));
    free.set(h.id, stock);
    offered.set(h.id, stock.map((n, g) => n && materials.spare(h, g)));
  }
  state.world.stations.forEach((_, i) => free.set(atStation(i), bag().map((_, g) => materials.depot(i, g))));
  const places = (hull: Hull, target = hull): Place[] => {
    const station = stationBy(state, hull);
    const ids: Place[] = [hull.id, ...neighbours(state, hull).filter((h) => together(h, target) && linkedShips(h, hull)).map((s) => s.id)];
    if (station !== null && atExchange(state, hull, station)) ids.push(atStation(station));
    return ids;
  };
  const usable = (site: Hull, place: Place) => {
    const stock = free.get(place)!;
    const share = place !== site.id && offered.get(place);
    return share ? stock.map((n, g) => Math.min(n, share[g])) : stock;
  };
  const pool = (site: Hull, places: Place[]) => places.reduce<Bag>((sum, place) => pour(sum, usable(site, place)), bag());
  const order = buildAllocations(materials);
  const jobs: { need: Bag; sources: Place[]; id: number; site: Hull; joined: boolean; repair: boolean; available: Bag }[] = [];
  const previews = new Map<number, { build: Bag; shortfall: Bag; used: Map<Place, Bag> }>();
  for (const site of hulls) {
    const here = places(site);
    const unpaid = bag();
    const add = (id: number, bill: Bag, sources: Place[], joined: boolean, repair: boolean) => {
      const incoming = (repair ? claims.repairs : claims.into).get(id);
      const held = saved.rooms.get(id);
      const need = bill.map((n, g) => Math.max(0, n - (incoming?.[g] ?? 0) - (held?.[g] ?? 0)));
      const reuse = order?.stages.get(id)?.reuse;
      if (reuse) pour(need, reuse, -1);
      pour(unpaid, need);
      jobs.push({ need, sources, id, site, joined, repair, available: bag() });
    };
    for (const p of site.parts)
      if (!p.leaving && p.hp < defOf(p).integrity) add(p.id, lacks(state, p), here, true, true);
    if (site.ghosts.length) {
      const helpers = site.foundation || site.launching ? neighbours(state, site).filter((h) =>
        !h.privateStock && calm(h) && together(site, h) && open(h) && corp.bots.some((b) => b.home === h.id)) : [];
      const reachable = [...new Set([...here, ...helpers.flatMap((h) => places(h, site))])];
      for (const ghost of new Set([...queueOf(site), ...site.ghosts])) {
        const waits = waitsFor(site, ghost);
        add(ghost.id, wanting(state, ghost), reachable, waits !== 'support' && waits !== 'space', false);
      }
    }
    previews.set(site.id, { build: pool(site, here), shortfall: unpaid.map((n, g) => Math.max(0, n - free.get(site.id)![g])), used: new Map() });
  }

  if (order) {
    // Use the exact same debits as crew dispatch and instant installation.
    // Core holds and inbound carriers have already left the free pool.
    for (const job of jobs) {
      const stage = order.stages.get(job.id);
      if (!stage) continue;
      const { used } = previews.get(job.site.id)!;
      for (const { lot: { place }, n, good, core } of stage.loads) {
        if (core || place === undefined) continue;
        free.get(place)![good] -= n;
        const share = offered.get(place);
        if (share && place !== job.site.id) share[good] = Math.max(0, share[good] - n);
        if (!used.has(place)) used.set(place, bag());
        used.get(place)![good] += n;
        job.need[good] -= n;
        job.available[good] += n;
      }
    }
    jobs.sort((a, b) => (order.stages.get(a.id)?.rank ?? Infinity) - (order.stages.get(b.id)?.rank ?? Infinity));
  }

  // Prefer connected rooms that can finish, then partially supplied ones.
  // No depot, stack or unit owned elsewhere can back two rooms at once.
  const allocate = ({ site, need, sources, available, repair }: typeof jobs[number]) => {
    const { used } = previews.get(site.id)!;
    for (const place of sources) {
      const stock = free.get(place)!;
      const share = place !== site.id && offered.get(place);
      need.forEach((n, g) => {
        const amount = Math.min(n, stock[g], share ? share[g] : Infinity);
        if (!amount) return;
        stock[g] -= amount;
        if (share) share[g] -= amount;
        need[g] -= amount;
        available[g] += amount;
        if (repair) return;
        if (!used.has(place)) used.set(place, bag());
        used.get(place)![g] += amount;
      });
    }
  };
  const waiting = [];
  for (const job of jobs) {
    if (order && !job.repair) continue;
    const total = pool(job.site, job.sources);
    if (job.joined && job.need.every((n, g) => n <= total[g])) allocate(job);
    else waiting.push(job);
  }
  for (const job of waiting) allocate(job);

  // An edit or queue can reuse a site's own share plus what nobody needs.
  const funds = (site: Hull) => {
    const { used } = previews.get(site.id)!;
    const aboard = bag(), nearby = bag(), depot = bag();
    const at = (place: Place) => place === site.id ? aboard : typeof place === 'number' ? nearby : depot;
    for (const place of places(site)) pour(at(place), usable(site, place));
    for (const [place, stock] of used) pour(at(place), stock);
    return { aboard, nearby, depot };
  };
  return { hulls, jobs, previews, funds, pool, places };
}

// Claims and this cache live for a single evaluation, never for a tick or a save.
const forecasts = new WeakMap<Materials, ReturnType<typeof divide>>();
export function construction(materials: Materials) {
  let result = forecasts.get(materials);
  if (!result) forecasts.set(materials, result = divide(materials));
  return result;
}

/** Diagnose the first uncovered ingredient from actual owner stock. This is
 * read only. In particular, a job cannot count its own reserved units again
 * as a blocked donor, or borrow a different construction site's allocation. */
function blocker(materials: Materials, plan: NonNullable<ReturnType<typeof buildAllocations>>,
  stage: Stage, hulls: Hull[]): GhostView['blocker'] {
  const { site, ghost } = stage;
  const { state, corp, claims } = materials;
  let held: GhostView['blocker'];
  // Prefer a donor in bot range, even when another ship with the same
  // ingredient appears first in the fleet (often the older starter).
  let far: GhostView['blocker'];
  const near = new Set(neighbours(state, site));
  for (let g = 0; g < stage.left.length; g++) {
    if (!stage.left[g]) continue;
    for (const hull of hulls) {
      for (const part of sources(hull)) {
        const n = takeable(part, g);
        if (!n) continue;
        const from = { hull: hull.id, part: part.id };
        const info = { ship: hull.id, good: GOODS[g] };
        if (part.leaving || !sound(part) || (part.store && !opens(part))) {
          held ??= { ...info, reason: 'store' };
          continue;
        }
        if (!plan.remaining(part, g)) {
          const here = stage.loads.reduce((sum, l) => sum + (l.lot.part === part && l.good === g ? l.n : 0), 0);
          if (n > here && !claims.into.get(ghost.id)?.[g]) held ??= { ...info, reason: 'reserved' };
          continue;
        }
        if (hull === site) return { ...info, reason: 'path' };
        if (!near.has(hull) && together(hull, site) && doors(hull, undefined, state).length &&
            doors(site, undefined, state).length) {
          far ??= { ...info, reason: 'range' };
          continue;
        }
        if (hull.privateStock) return { ...info, reason: 'sharing' };
        if (!together(hull, site)) return { ...info, reason: 'motion' };
        if (!doors(hull, undefined, state).length || !doors(site, undefined, state).length)
          return { ...info, reason: 'port' };
        if (!linkedShips(hull, site, undefined, undefined, state)) return { ...info, reason: 'range' };
        if (!linkedShips(hull, site, part, undefined, state) ||
            between(state, from, { hull: site.id, ghost: ghost.id }) >= FAR) return { ...info, reason: 'path' };
        if (!corp.bots.some(b => (b.home === hull.id || b.home === site.id) && timeTo(state, b.at, from) < FAR))
          return { ...info, reason: 'crew' };
      }
    }
  }
  return held ?? far;
}

export function constructionView(materials: Materials, ships: View['ships'], me: View['me']) {
  const { hulls, jobs, previews, pool, places } = construction(materials);
  const order = buildAllocations(materials);
  const owned = bag(me.owned);
  for (const job of jobs) pour(owned, job.available, -1);
  for (const { site, id, need, repair, available } of jobs) {
    const ship = ships[site.id] as OwnShipView;
    const share = need.map((n, g) => Math.max(0, Math.min(n, owned[g])));
    pour(owned, share, -1);
    const supply: BuildSupply = { available: toStock(available), owned: toStock(pour(share, available)) };
    if (repair) ship.modules[id].repairSupply = supply;
    else {
      const ghost = ship.ghosts[id];
      ghost.supply = supply;
      const stage = order?.stages.get(id);
      // The old bay pays its share at installation. Never add that
      // material to the free stock available to other rooms.
      if (stage?.reuse) {
        addStock(supply.available, toStock(stage.reuse));
        addStock(supply.owned, toStock(stage.reuse));
      }
      if (order && stage?.status === 'short' && !site.foundation && !site.launching) {
        const reason = blocker(materials, order, stage, hulls);
        if (reason) ghost.blocker = reason;
      }
      if (stage) ghost.build = { rank: stage.rank, priority: stage.ghost.priority, status: stage.status };
      if (stage && order?.connectors.get(site)?.has(stage.ghost)) ghost.waits = 'materials';
    }
  }
  for (const hull of hulls) {
    const ship = ships[hull.id] as OwnShipView;
    const { build, shortfall } = previews.get(hull.id)!;
    ship.buildStock = toStock(build);
    ship.shortfall = toStock(shortfall);
    if (!jobs.length) continue;
    const left = pool(hull, places(hull));
    const available = toStock(left.map((n, g) => Math.max(0, Math.min(n, owned[g]))));
    const all = toStock(owned);
    for (const ghost of Object.values(ship.ghosts)) {
      addStock(available, ghost.supply!.available);
      addStock(all, ghost.supply!.owned);
    }
    ship.planSupply = { available, owned: all };
  }
}
