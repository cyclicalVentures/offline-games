import { addStock, ghostBill, repairBill, type BuildSupply, type OwnShipView, type Stock, type View } from '../shared';
import { bag, pour, toStock, type Bag } from './bag';
import { atStation, freeAtDepot, open, queueOf, type Place, type Reserved } from './building';
import { freeAboard, neighbours, stationBy, type Claims } from './claims';
import { hullsOf } from './hull';
import { calm } from './moves';
import type { Corp, Hull, State } from './state';

/**
 * Divide the free goods seen by one player between their pending rooms. This is
 * a forecast only. It never consumes stock, creates jobs or changes the save.
 * Claims already exclude goods assigned to jobs, even before pickup.
 */
export function constructionView(state: State, corp: Corp, claims: Claims, saved: Reserved, ships: View['ships'], me: View['me']) {
  const hulls = hullsOf(state, corp.seat);
  const free = new Map<Place, Bag>();
  const stockAt = (where: Place, have: Bag) => {
    const held = saved.get(where);
    free.set(where, held ? have.map((n, g) => Math.max(0, n - held[g])) : have);
  };
  for (const hull of hulls) stockAt(hull.id, freeAboard(hull, claims));
  me.depot.stations.forEach((_, i) => stockAt(atStation(i), bag().map((_, g) => Math.max(0, freeAtDepot(state, corp, claims, i, g)))));
  const places = (hull: Hull): Place[] => {
    const station = stationBy(state, hull);
    const ids: Place[] = [hull.id, ...neighbours(state, hull).map((s) => s.id)];
    if (station !== null) ids.push(atStation(station));
    return ids;
  };
  const pool = (places: Place[]) => places.reduce((sum, place) => pour(sum, free.get(place)!), bag());
  const owned = bag(me.owned);
  const jobs: { need: Bag; sources: Place[]; supply: BuildSupply; joined: boolean }[] = [];
  for (const hull of hulls) {
    const ship = ships[hull.id] as OwnShipView;
    const here = places(hull);
    // Same immediate sources as buildShip, including free outputs of machines.
    ship.buildStock = toStock(pool(here));
    const unpaid = bag();
    const add = (bill: Stock, sources: Place[], joined: boolean): BuildSupply => {
      const need = bag(bill);
      pour(unpaid, need);
      const supply = { available: {}, owned: {} };
      jobs.push({ need, sources, supply, joined });
      return supply;
    };
    for (const part of Object.values(ship.modules))
      if (part.lacks && !part.leaving) part.repairSupply = add(repairBill(part), here, true);
    if (hull.ghosts.length) {
      // A neighbour's bots may still be fetching from its own depot.
      const helpers = neighbours(state, hull).filter((h) => calm(h) && open(h) && corp.bots.some((b) => b.home === h.id));
      const reachable = [...new Set([...here, ...helpers.flatMap(places)])];
      // queueOf lists only the core while a foundation is being built.
      for (const ghost of new Set([...queueOf(hull), ...hull.ghosts])) {
        const g = ship.ghosts[ghost.id];
        g.supply = add(ghostBill(g), reachable, g.waits !== 'support' && g.waits !== 'space');
      }
    }
    ship.shortfall = toStock(unpaid.map((n, g) => Math.max(0, n - free.get(hull.id)![g])));
  }

  // Prefer connected rooms that can finish, then partially supplied ones.
  // No depot, stack or unit owned elsewhere can back two rooms at once.
  const allocate = ({ need, sources, supply }: typeof jobs[number]) => {
    const available = bag();
    for (const place of sources) {
      const stock = free.get(place)!;
      need.forEach((n, g) => {
        const amount = Math.min(n, stock[g], owned[g]);
        stock[g] -= amount;
        owned[g] -= amount;
        need[g] -= amount;
        available[g] += amount;
      });
    }
    supply.available = toStock(available);
  };
  const waiting = [];
  for (const job of jobs) {
    const total = pool(job.sources);
    if (job.joined && job.need.every((n, g) => n <= total[g])) allocate(job);
    else waiting.push(job);
  }
  for (const job of waiting) allocate(job);
  for (const { need, supply } of jobs) {
    const share = need.map((n, g) => Math.min(n, owned[g]));
    pour(owned, share, -1);
    supply.owned = toStock(pour(share, bag(supply.available)));
  }
  // An edit replaces its own queue. Give the preview that queue's share
  // plus the remainder, leaving other ships and active repairs accounted for.
  if (jobs.length) for (const hull of hulls) {
    const ship = ships[hull.id] as OwnShipView;
    const left = pool(places(hull));
    const available = toStock(left.map((n, g) => Math.min(n, owned[g])));
    const all = toStock(owned);
    for (const ghost of Object.values(ship.ghosts)) {
      addStock(available, ghost.supply!.available);
      addStock(all, ghost.supply!.owned);
    }
    ship.planSupply = { available, owned: all };
  }
}
