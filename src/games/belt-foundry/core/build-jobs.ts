import { CHANGE, type Command, type ConstructionJobView, type OwnShipView, type ProductionView, type RejectCode } from '../shared';
import { BATCHES, KINDS, bag, goBy, pour, toStock, total, type Bag } from './bag';
import type { Place } from './building';
import { claimsFor, stationBy, wanting, type Claims } from './claims';
import { construction } from './construction';
import { underWay } from './freight';
import { defOf, hullOf, hullsOf, planOf, working } from './hull';
import { hasInputs, haveOf } from './industry';
import { Ledger, type Shelf } from './ledger';
import { Materials, atExchange, linkedShips } from './materials';
import { cancelProduction, releaseWork } from './production';
import { BATCHES_KEPT, RANK } from './rules';
import { assignWork } from './ship-production';
import { crewOf, operating } from './staff';
import { energySupply, reachable } from './status';
import type { Corp, Hull, Part, State } from './state';
import { replaying68 } from './worksite';

/** What a machine is to make next, and for which job. */
export interface Task { ship: number; order: number; good: number; limit: number | null }
export type Tasks = Map<Part, Task>;

/** The number of a construction job in `Fab.work`. Orders in the production book count from 1. */
export const BUILD = 0;
export const building = (part: Part) => part.fab!.work?.order === BUILD;
const worksFor = (part: Part, site: Hull) => building(part) && part.fab!.work!.ship === site.id;
/** Rooms that were shot away are repairs and not part of a plan. */
export const committed = (site: Hull) => site.ghosts.some(g => !g.lost);
const tier = (p: Part) => defOf(p).fab!.tier;
const fleetFabs = (state: State, seat: number) => hullsOf(state, seat).flatMap(hull => planOf(hull).fabs);

/** Ingredients in the bin of a machine for this recipe, or promised to it. No other room can have them. */
export function staged(p: Part, claims: Claims, good: number, g: number) {
  const f = p.fab!;
  if (f.good !== good || f.gives || f.left) return 0;
  return Math.min(BATCHES[good]!.inputs[g], p.input![g] + (claims.into.get(p.id)?.[g] ?? 0));
}

/** Gives every stage a machine before any of them gets a second one, bounded by the machines and never by the units. */
export function takeTurns(left: Bag, parts: Part[], cost: (p: Part, g: number) => number, start: (p: Part, g: number) => boolean) {
  const stages: { g: number; slots: { p: Part; cost: number }[] }[] = [];
  for (let g = KINDS - 1; g >= 0; g--) {
    if (!left[g]) continue;
    const slots = parts.filter(p => tier(p) >= BATCHES[g]!.tier).map(p => ({ p, cost: cost(p, g) }))
      .sort((a, b) => b.cost - a.cost || b.p.id - a.p.id);
    if (slots.length) stages.push({ g, slots });
  }
  for (let more = true; more;) {
    more = false;
    for (const { g, slots } of stages) while (left[g] && slots.length) {
      if (!start(slots.pop()!.p, g)) continue;
      more = true;
      break;
    }
  }
}
export const changeCost = (p: Part, g: number) =>
  (p.fab!.set === g ? 0 : p.fab!.set === null || tier(p) === 1 ? 1 : 2) * 10 + tier(p);
export function cutOff(hull: Hull, p: Part, claims: Claims) {
  const supply = p.energy ? 'ready' : energySupply(hull, p, claims);
  return supply === 'noRoute' || supply === 'none';
}

/** The machines of one hull that can work for a site, and what is planned for them. */
interface Shop {
  hull: Hull;
  parts: Part[];
  shelves: Shelf[];
  /** Batches that can be paid for, by good, and what was promised from the shelves for them. */
  lots: Bag;
  hold: Bag;
  /** Machines that have or fetch the ingredients for a good already, and how many of them the lots count on. */
  loaded: Map<number, Part[]>;
  begun: Bag;
  /** Where bots can bring ingredients from, this shop first. */
  feeds: Shop[];
}
type Site = { hull: Hull; shops: Shop[]; yard: Shelf[]; short: Bag };
/** Which machines may get another batch, in the order in which they are asked. */
const ROUNDS = ['loaded', 'idle', 'manual', 'later'] as const;

/** The highest priority first, then the oldest plan, as bots build them. */
function inOrder(sites: Hull[]) {
  const rank = (h: Hull) => h.foundation ? 1000 : Math.max(...h.ghosts.flatMap(g => g.lost ? [] : [RANK[g.priority]]));
  const first = (h: Hull) => Math.min(...h.ghosts.flatMap(g => g.lost ? [] : [g.id]));
  return sites.map(hull => ({ hull, rank: rank(hull), first: first(hull) }))
    .sort((a, b) => b.rank - a.rank || a.first - b.first).map(s => s.hull);
}

/** Works out what committed rooms lack beyond their own shares of the stock, and which machines make it.
 * Everything here is a proposal for one look. */
export class BuildPlanner {
  private readonly state: State;
  private readonly claims: Claims;
  /** Of each hull: what running construction batches give, and what bots stow from its machines. A helper
   * keeps the rest of its future to itself. */
  private readonly gives = new Map<Hull, Bag>();
  private readonly paid = new Map<Hull, Bag>();
  private freight?: Bag[];
  private readonly exchanges = new Map<Hull, number | null>();

  constructor(readonly materials: Materials, readonly ledger: Ledger, readonly tasks: Tasks) {
    this.state = materials.state;
    this.claims = materials.claims;
  }

  site(hull: Hull): Site {
    const { materials, state, claims, ledger } = this;
    const short = bag();
    const lost = new Set(hull.ghosts.filter(g => g.lost).map(g => g.id));
    // The free units that each room gets have left this bill, along with everything on its way there.
    for (const job of construction(materials).jobs)
      if (job.site === hull && !job.repair && !lost.has(job.id)) pour(short, job.need);
    const without = hull.construction?.without;
    const shops: Shop[] = [];
    for (const h of [hull, ...hullsOf(state, hull.owner).filter(h => h !== hull && linkedShips(h, hull, undefined, undefined, state))]) {
      if (!crewOf(state, h).length) continue;
      const parts = planOf(h).fabs.filter(p => p.fab!.auto !== false && !p.leaving && working(p) && !without?.includes(p.id) &&
        (h === hull || linkedShips(h, hull, p, undefined, state)) && reachable(h, p) && (worksFor(p, hull) || !cutOff(h, p, claims)));
      if (!parts.length) continue;
      const loaded = new Map<number, Part[]>();
      for (const p of parts) {
        const { good, work } = p.fab!;
        if (good === null || !this.free(p, hull) || p.fab!.left) continue;
        if (!worksFor(p, hull) && (work || this.stopped(h, p, good) || !BATCHES[good]!.inputs.some((n, g) => n && staged(p, claims, good, g)))) continue;
        const list = loaded.get(good) ?? [];
        list.push(p);
        loaded.set(good, list);
      }
      for (const list of loaded.values()) list.sort((a, b) => Number(building(b)) - Number(building(a)) || a.id - b.id);
      shops.push({ hull: h, parts, shelves: ledger.shelves(h, parts), lots: bag(), hold: bag(), loaded, begun: bag(), feeds: [] });
    }
    for (const shop of shops)
      shop.feeds = [shop, ...shops.filter(s => s !== shop && linkedShips(s.hull, shop.hull, undefined, undefined, state))];
    return { hull, shops, yard: ledger.shelves(hull), short };
  }

  // --- What is on its way ---

  private given(hull: Hull): Bag {
    let given = this.gives.get(hull);
    if (given) return given;
    given = bag();
    for (const p of planOf(hull).fabs) {
      const f = p.fab!;
      if (building(p) && f.left && !f.work!.paused) given[f.good!] += f.yields ?? BATCHES[f.good!]!.output;
    }
    const fabs = new Set(planOf(hull).fabs.map(p => p.id));
    for (const { job, n } of this.materials.corp.bots)
      if (job?.task === 'store' && job.good !== null && job.from && 'part' in job.from && fabs.has(job.from.part)) given[job.good] += n || job.n;
    this.gives.set(hull, given);
    return given;
  }
  /** Bought for this ship and still without a carrier. */
  private parcels(hull: Hull): Bag {
    let paid = this.paid.get(hull);
    if (paid) return paid;
    paid = bag();
    for (const p of this.materials.corp.purchases ?? []) if (p.ship === hull.id) for (const lot of p.parcels) paid[p.good] += lot.qty;
    this.paid.set(hull, paid);
    return paid;
  }
  /** Own freight on the way to the exchange beside a hull, without what was bought for a ship. */
  private landing(hull: Hull): Bag | undefined {
    const { state, materials: { corp } } = this;
    if (!state.accounts[corp.seat].incoming) return;
    if (!this.freight) {
      this.freight = state.world.stations.map(() => bag());
      for (const load of underWay(state, corp.seat)) this.freight[load.to][load.good] += load.n;
      for (const p of corp.purchases ?? []) if (p.ship !== null)
        for (const lot of p.parcels) if (lot.due !== undefined) this.freight[p.station][p.good] -= lot.qty;
    }
    let station = this.exchanges.get(hull);
    if (station === undefined) {
      station = stationBy(state, hull);
      if (station !== null && !atExchange(state, hull, station)) station = null;
      this.exchanges.set(hull, station);
    }
    return station === null ? undefined : this.freight[station];
  }
  /** Counts on units that are on the way to a hull or come out of a shop that can bring them there. */
  private draw(site: Hull, to: Hull, shops: Shop[], g: number, n: number): number {
    const { ledger } = this;
    let left = n;
    const use = (...from: Bag[]) => {
      const part = Math.min(left, ...from.map(b => Math.max(0, b[g])));
      for (const b of from) ledger.add(b, g, -part);
      left -= part;
    };
    use(ledger.future(to));
    if (left && to === site) use(this.parcels(site));
    for (const { hull } of shops) if (left && hull !== to) use(ledger.future(hull), this.given(hull));
    const landing = left ? this.landing(to) : undefined;
    if (landing) use(landing);
    return n - left;
  }
  /** What a batch gives beyond the need it was planned for is there for the next site and for the orders of that ship. */
  private spare(hull: Hull, g: number, n: number) {
    this.ledger.add(this.ledger.future(hull), g, n);
    this.ledger.add(this.given(hull), g, n);
  }

  // --- Which batches can be paid for ---

  private manual(p: Part) {
    const { work, good, limit } = p.fab!;
    return work ? { good: work.manual, limit: work.limit } : { good, limit };
  }
  /** A limit that was set by hand holds for construction too. */
  private stopped(hull: Hull, p: Part, g: number) {
    const { good, limit } = this.manual(p);
    return good === g && limit !== null && haveOf(this.state, hull, g) >= limit;
  }
  private byHand = (p: Part) => !p.fab!.auto && this.manual(p).good !== null;
  /** Nobody interrupts a batch, unless its own order did. Another site keeps a machine that is being loaded for it. */
  private free(p: Part, site: Hull) {
    const { left, work } = p.fab!;
    if (this.tasks.has(p) || (left && !(work?.paused && !building(p)))) return false;
    return !building(p) || work!.ship === site.id || !(total(p.input!) + total(this.claims.into.get(p.id) ?? none));
  }
  private slots(site: Hull, shop: Shop, round: typeof ROUNDS[number], g: number) {
    if (round === 'loaded') return (shop.loaded.get(g)?.length ?? 0) - shop.begun[g];
    const { tier: need } = BATCHES[g]!;
    const able = shop.parts.filter(p => tier(p) >= need && !this.stopped(shop.hull, p, g));
    if (round === 'later') return able.length ? Infinity : 0;
    if (!able.length) return 0;
    const open = shop.parts.filter(p => this.free(p, site) && (round === 'manual' || !this.byHand(p)));
    // Leave the better machines to the stages that need one.
    let most = open.filter(p => able.includes(p)).length;
    for (let t = 1; t <= need; t++)
      most = Math.min(most, open.filter(p => tier(p) >= t).length - shop.lots.reduce((n, lots, i) => n + (lots && BATCHES[i]!.tier >= t ? lots : 0), 0));
    return most;
  }
  /** Promises the ingredients of some batches in one shop, with the batches before them. False when any unit is missing. */
  private fund(site: Hull, shop: Shop, g: number, lots: number): boolean {
    const { ledger, claims } = this;
    const { inputs } = BATCHES[g]!;
    const begun = (shop.loaded.get(g) ?? []).slice(shop.begun[g], shop.begun[g] + lots);
    ledger.add(shop.begun, g, begun.length);
    ledger.add(shop.lots, g, lots);
    for (let i = KINDS - 1; i >= 0; i--) {
      if (!inputs[i]) continue;
      let n = inputs[i] * lots;
      for (const p of begun) n -= staged(p, claims, g, i);
      const got = ledger.take(shop.shelves, i, n);
      ledger.add(shop.hold, i, got);
      n -= got;
      if (n) n -= this.draw(site, shop.hull, shop.feeds, i, n);
      if (n) n -= this.make(site, shop.feeds, i, n);
      if (n) return false;
    }
    return true;
  }
  private most(site: Hull, shop: Shop, g: number, want: number) {
    const { ledger } = this;
    const mark = ledger.mark();
    const works = (lots: number) => {
      ledger.undo(mark);
      return this.fund(site, shop, g, lots);
    };
    if (works(want)) return want;
    // Try one first. Without its ingredients there is nothing to search for.
    let low = 0, high = want - 1, next = 1;
    while (low < high) {
      if (works(next)) low = next;
      else high = next - 1;
      next = Math.ceil((low + high) / 2);
    }
    ledger.undo(mark);
    if (low) this.fund(site, shop, g, low);
    return low;
  }
  /** Plans batches of a good for as many of `n` units as there are ingredients for. */
  private make(site: Hull, shops: Shop[], g: number, n: number): number {
    const batch = BATCHES[g];
    if (!batch) return 0;
    let left = n;
    const dry = new Set<Shop>();
    for (const round of ROUNDS) for (const shop of shops) {
      if (!left) return n;
      if (dry.has(shop)) continue;
      const want = Math.min(Math.ceil(left / batch.output), this.slots(site, shop, round, g));
      if (want <= 0) continue;
      const lots = this.most(site, shop, g, want);
      if (lots < want) dry.add(shop);
      const used = Math.min(left, lots * batch.output);
      left -= used;
      this.spare(shop.hull, g, lots * batch.output - used);
    }
    return n - left;
  }

  /** Gives a site its machines. A batch without all its ingredients holds none of them, so whatever can run goes on. */
  plan({ hull: site, shops, yard, short }: Site) {
    const { ledger, tasks, claims } = this;
    for (let g = KINDS - 1; g >= 0; g--) {
      let n = short[g];
      if (n) n -= ledger.take(yard, g, n);
      if (n) n -= this.draw(site, site, shops, g, n);
      if (n) this.make(site, shops, g, n);
    }
    for (const shop of shops) {
      const { hull, hold } = shop;
      const left = shop.lots.slice();
      const give = (p: Part, g: number) => {
        const { good, limit } = this.manual(p);
        tasks.set(p, { ship: site.id, order: BUILD, good: g, limit: good === g ? limit : null });
        left[g]--;
        return true;
      };
      const start = (p: Part, g: number) => {
        const { inputs, output } = BATCHES[g]!;
        if (tasks.has(p) || this.stopped(hull, p, g) || total(p.output!) + output > BATCHES_KEPT * output) return false;
        const cost = inputs.map((n, i) => n && n - staged(p, claims, g, i));
        if (cost.some((n, i) => n > hold[i])) return false;
        pour(hold, cost, -1);
        return give(p, g);
      };
      for (const [g, list] of shop.loaded) for (const p of list) if (left[g]) start(p, g);
      const open = shop.parts.filter(p => this.free(p, site));
      const extra = new Map(open.map(p => [p, (cutOff(hull, p, claims) ? 100 : 0) + (p.fab!.left ? 60 : 0) +
        (this.byHand(p) ? 30 : 0) + (p.fab!.work && !building(p) ? 15 : 0)]));
      takeTurns(left, open, (p, g) => extra.get(p)! + changeCost(p, g), start);
      // The rest waits for an earlier stage. Keep what is being loaded, and set a free machine up in the meantime.
      for (const [g, list] of shop.loaded) for (const p of list) if (left[g] && !tasks.has(p) && worksFor(p, site)) give(p, g);
      takeTurns(left, open, changeCost, (p, g) => !tasks.has(p) && !p.fab!.left && (!p.fab!.work || building(p)) && !this.byHand(p) &&
        !this.stopped(hull, p, g) && !!CHANGE[tier(p)] && p.fab!.set !== null && p.fab!.set !== g && give(p, g));
    }
  }

  /** The whole bill of a site, whether or not anything can be made now. Rounds once for each good, over everything
   * that the sites before it left over. */
  quote({ hull: site, shops, yard, short }: Site) {
    const { state, ledger, claims, materials } = this;
    const { corp, saved } = materials;
    const needed = bag(), incoming = bag(), missing = bag(), batches = bag();
    for (const ghost of site.ghosts) {
      if (ghost.lost) continue;
      const coming = claims.into.get(ghost.id), core = saved.rooms.get(ghost.id);
      wanting(state, ghost).forEach((n, g) => {
        needed[g] += n;
        incoming[g] += Math.min(n, (coming?.[g] ?? 0) + (core?.[g] ?? 0));
      });
    }
    const stock = { aboard: bag(), nearby: bag(), depot: bag() };
    const at = (place: Place) => place === site.id ? stock.aboard : typeof place === 'number' ? stock.nearby : stock.depot;
    const shelves = [...yard];
    for (const shop of shops) for (const shelf of shop.shelves) if (!shelves.some(s => s.place === shelf.place)) shelves.push(shelf);
    for (const { place, cap } of shelves) {
      const used = ledger.used(place), to = at(place);
      cap.forEach((n, g) => to[g] += Math.max(0, n - used[g]));
    }
    for (const [place, share] of construction(materials).previews.get(site.id)!.used) pour(at(place), share);
    pour(incoming, ledger.future(site));
    pour(incoming, this.parcels(site));
    for (const { hull } of shops) if (hull !== site)
      this.given(hull).forEach((n, g) => incoming[g] += Math.max(0, Math.min(n, ledger.future(hull)[g])));
    // A paused job still has the batches that it stopped.
    const stopped = bag();
    for (const p of fleetFabs(state, corp.seat)) {
      const f = p.fab!;
      if (worksFor(p, site) && f.left && f.work!.paused) stopped[f.good!] += f.yields ?? BATCHES[f.good!]!.output;
    }
    pour(incoming, stopped);
    const left = short.slice();
    for (let g = KINDS - 1; g >= 0; g--) {
      let n = Math.max(0, left[g] - stopped[g]);
      if (n) n -= ledger.take(shelves, g, n);
      if (n) {
        const landing = this.landing(site), before = landing?.[g] ?? 0;
        n -= this.draw(site, site, shops, g, n);
        incoming[g] += before - (landing?.[g] ?? 0);
      }
      if (!n) continue;
      missing[g] = n;
      const batch = BATCHES[g];
      if (!batch) continue;
      const lots = batches[g] = Math.ceil(n / batch.output);
      pour(needed, batch.inputs, lots);
      pour(left, batch.inputs, lots);
      this.spare(shops.find(s => s.parts.some(p => tier(p) >= batch.tier))?.hull ?? site, g, lots * batch.output - n);
      for (const [p, hull] of shops.flatMap(s => (s.loaded.get(g) ?? []).map(p => [p, s.hull] as const)).slice(0, lots))
        batch.inputs.forEach((n, i) => {
          if (!n) return;
          const all = staged(p, claims, g, i), here = Math.min(all, p.input![i]);
          left[i] -= all;
          (hull === site ? stock.aboard : stock.nearby)[i] += here;
          incoming[i] += all - here;
        });
    }
    return { needed, ...stock, incoming, missing, batches };
  }

  /** Why a job is not further along, or what it does. */
  status({ hull: site, shops }: Site, { missing, batches }: ReturnType<BuildPlanner['quote']>): ProductionView['status'] {
    const { state, claims } = this;
    if (site.construction!.paused) return 'paused';
    const fabs = fleetFabs(state, site.owner);
    const active = fabs.filter(p => worksFor(p, site));
    if (active.some(p => p.fab!.left && operating(state, p))) return 'working';
    if (!total(batches) && !active.some(p => p.fab!.left))
      return total(missing) ? 'inputs' : site.ghosts.some(g => claims.into.has(g.id)) ? 'hauling' : 'stocked';
    if (active.length) {
      if (active.some(p => (p.fab!.until ?? 0) > state.tick)) return 'setup';
      if (active.every(p => !p.energy)) return 'power';
      return active.some(p => p.fab!.left || hasInputs(p)) ? 'crew' : 'hauling';
    }
    const least = Math.min(...BATCHES.flatMap((b, g) => b && batches[g] ? [b.tier] : []));
    const able = shops.flatMap(({ hull, parts }) => parts.filter(p => tier(p) >= least).map(p => ({ hull, p })));
    if (able.length) {
      if (shops.some(s => total(s.lots))) {
        const open = able.filter(({ p }) => !p.fab!.left);
        if (open.length && open.every(({ p }) => total(p.output!))) return 'storage';
        return 'waiting';
      }
      if (able.every(({ hull, p }) => BATCHES.every((b, g) => !b || !batches[g] || tier(p) < b.tier || this.stopped(hull, p, g)))) return 'stocked';
      const all = Math.max(...shops.flatMap(s => s.parts.map(tier)));
      const lacks = missing.some((n, g) => n && !BATCHES[g]);
      return !lacks && batches.some((n, g) => n && BATCHES[g]!.tier > all) ? 'tier' : 'inputs';
    }
    const near = hullsOf(state, site.owner).filter(h => h === site || linkedShips(h, site, undefined, undefined, state));
    const rooms = near.flatMap(hull => planOf(hull).fabs.filter(p => !p.leaving && tier(p) >= least).map(p => ({ hull, p })));
    if (!rooms.length) return 'tier';
    const asked = rooms.filter(({ p }) => p.fab!.auto !== false && !site.construction!.without?.includes(p.id));
    if (!asked.length) return 'manual';
    const on = asked.filter(({ p }) => working(p));
    if (!on.length) return 'off';
    const crewed = on.filter(({ hull }) => crewOf(state, hull).length);
    if (!crewed.length) return 'crew';
    return crewed.some(({ hull, p }) => reachable(hull, p) && (hull === site || linkedShips(hull, site, p, undefined, state))) ? 'power' : 'route';
  }

  /** For screens that show one machine: one at work, or the one that would begin. */
  machine({ hull: site, shops }: Site, batches: Bag) {
    const { state } = this;
    const all = hullsOf(state, site.owner).flatMap(hull => planOf(hull).fabs.map(part => ({ hull, part })));
    const now = all.find(({ part }) => worksFor(part, site)) ?? all.find(({ part }) => {
      const task = this.tasks.get(part);
      return task?.order === BUILD && task.ship === site.id;
    });
    if (now) return now;
    const need = BATCHES.flatMap((b, g) => b && batches[g] ? [b.tier] : []);
    if (!need.length) return;
    const most = Math.max(...need), least = Math.min(...need);
    const score = ({ hull, part }: typeof all[number]) => Math.max(0, most - tier(part)) * 100 +
      (this.byHand(part) ? 5 : 0) + (hull === site ? 0 : 10) + tier(part);
    return shops.flatMap(({ hull, parts }) => parts.filter(p => tier(p) >= least && !(building(p) && !worksFor(p, site))).map(part => ({ hull, part })))
      .sort((a, b) => score(a) - score(b) || a.part.id - b.part.id)[0];
  }
}
const none = bag();

/** Construction comes before every other order. Called by the scheduler of the company with its one ledger. */
export function planBuilds(planner: BuildPlanner) {
  const { state, corp } = planner.materials;
  const sites = new Map<Hull, Site>();
  for (const hull of inOrder(hullsOf(state, corp.seat).filter(h => h.construction && !h.construction.paused && committed(h)))) {
    const site = planner.site(hull);
    planner.plan(site);
    sites.set(hull, site);
  }
  return sites;
}

export type BuildViews = Map<Hull, Pick<OwnShipView, 'materials' | 'construction'>>;
/** The bills of all committed plans, jobs first. Only for their owner. */
export function buildViews(planner: BuildPlanner, planned: Map<Hull, Site> = new Map()): BuildViews {
  const views: BuildViews = new Map();
  const { materials, tasks } = planner;
  const { state, corp } = materials;
  const sites = hullsOf(state, corp.seat).filter(committed);
  if (!sites.length) return views;
  // What can run now has its own promises. The bills count what is missing as well, so they start afresh.
  const bills = new BuildPlanner(materials, new Ledger(materials), tasks);
  const jobs = inOrder(sites.filter(h => h.construction)), rest = inOrder(sites.filter(h => !h.construction));
  for (const hull of [...jobs, ...rest]) {
    const site = planned.get(hull) ?? planner.site(hull);
    const bill = bills.quote(site);
    const { construction: job } = hull;
    let machine = planner.machine(site, bill.batches);
    // The controls of a job have to stay in reach when all its machines are gone or busy elsewhere.
    if (!machine && job) for (const h of [hull, ...hullsOf(state, corp.seat)]) {
      const part = planOf(h).fabs[0];
      if (part) { machine = { hull: h, part }; break; }
    }
    const { needed, aboard, nearby, depot, incoming, missing, batches } = bill;
    const active = job ? hullsOf(state, corp.seat).flatMap(h => planOf(h).fabs.filter(p => worksFor(p, hull)).map(p => ({ ship: h.id, module: p.id }))) : [];
    const view: ConstructionJobView | undefined = job && {
      made: job.made, paused: !!job.paused, status: planner.status(site, bill), machines: active,
      batches: toStock(batches), missing: toStock(missing.map((n, g) => BATCHES[g] ? 0 : n)),
    };
    views.set(hull, {
      materials: {
        needed: toStock(needed), aboard: toStock(aboard), nearby: toStock(nearby), depot: toStock(depot),
        incoming: toStock(incoming), missing: toStock(missing), batches: toStock(batches),
        ...(machine && { machine: { ship: machine.hull.id, module: machine.part.id, tier: tier(machine.part) } }),
        ...(job && machine && { queue: { made: job.made, paused: !!job.paused, waiting: !job.paused && !active.length && !!machine.part.fab!.left } }),
      },
      ...(view && { construction: view }),
    });
  }
  return views;
}

// --- The job itself ---

type Instruction = Extract<Command, { type: 'queueParts' }>;
/** What a site would have made, after the jobs that are under way. */
function toMake(state: State, site: Hull): Bag {
  const corp = state.corps[site.owner];
  const materials = new Materials(state, corp, claimsFor(state, corp));
  const planner = new BuildPlanner(materials, new Ledger(materials), new Map());
  for (const h of inOrder(hullsOf(state, corp.seat).filter(h => h.construction && committed(h)))) planner.quote(planner.site(h));
  return planner.quote(planner.site(site)).batches;
}

/** Asking twice, after a reload or from another screen, goes to the same job. The machine that older screens name decides nothing. */
export function buildCommand(state: State, site: Hull, { action }: Instruction): RejectCode | null {
  const corp = state.corps[site.owner];
  const job = site.construction;
  if (action === 'cancel') {
    if (!job) return 'nothingToDo';
    cancelBuild(state, site);
    return null;
  }
  if (action === 'start' && !job) {
    if (!committed(site)) return 'nothingToDo';
    const batches = toMake(state, site);
    if (!total(batches)) return 'nothingToDo';
    const able = hullsOf(state, site.owner).some(h => (h === site || linkedShips(h, site, undefined, undefined, state)) &&
      planOf(h).fabs.some(p => !p.leaving && batches.some((n, g) => n && tier(p) >= BATCHES[g]!.tier)));
    if (!able) return 'noModule';
    site.construction = { made: 0 };
  } else {
    if (!job || !committed(site)) return 'nothingToDo';
    if (action === 'pause') {
      if (job.paused) return 'nothingToDo';
      job.paused = true;
      // A batch that runs stays where it is. A machine that only gets its ingredients goes back to other work.
      for (const p of fleetFabs(state, site.owner)) if (worksFor(p, site)) {
        if (p.fab!.left) p.fab!.work!.paused = true;
        else releaseWork(state, corp, p);
      }
      return null;
    }
    if (action === 'resume' && !job.paused) return 'nothingToDo';
    delete job.paused;
    if (action === 'start') delete job.without;
    for (const p of fleetFabs(state, site.owner)) if (worksFor(p, site)) delete p.fab!.work!.paused;
  }
  assignWork(state, corp);
  return null;
}
/** Lets go of the machines of one site. Goods that were made or are being carried stay what they are. */
export function cancelBuild(state: State, site: Hull) {
  if (replaying68()) return cancelProduction(state, site);
  if (!site.construction) return;
  delete site.construction;
  for (const p of fleetFabs(state, site.owner)) if (worksFor(p, site)) releaseWork(state, state.corps[site.owner], p);
}
/** Whoever chooses a recipe takes the machine back from the jobs that are under way, or keeps it from them. */
export function keepOut(state: State, corp: Corp, part: Part, out: boolean) {
  for (const { construction: job } of hullsOf(state, corp.seat)) {
    if (!job) continue;
    const rest = (job.without ?? []).filter(id => id !== part.id);
    if (out) rest.push(part.id);
    if (rest.length) job.without = rest;
    else delete job.without;
  }
}

/** Ends jobs whose rooms stand, and lets go of machines that lost theirs. A running batch on a helper that flew
 * off is finished first. True when a machine can take something new for construction. */
export function tidyBuilds(state: State, corp: Corp): boolean {
  let open = false;
  const hulls = hullsOf(state, corp.seat);
  for (const hull of hulls) {
    if (!hull.construction) continue;
    if (!committed(hull)) cancelBuild(state, hull);
    else if (!hull.construction.paused) open = true;
  }
  let ready = false;
  for (const hull of hulls) for (const p of planOf(hull).fabs) {
    const f = p.fab!;
    if (building(p)) {
      const site = hullOf(state, f.work!.ship);
      if (!site?.construction || site.owner !== hull.owner || p.leaving ||
          (!f.left && site !== hull && !linkedShips(hull, site, p, undefined, state))) releaseWork(state, corp, p);
    } else if (open && !f.left && f.auto !== false && hasInputs(p)) ready = true;
    if (open && !f.left && (state.tick + corp.seat) % 3 === 0) ready = true;
  }
  return ready;
}

/** A match saved before rules 74 may have borrowed fabricators. The site of each gets its job, and the machine keeps its
 * batch, its ingredients, its carriers and the recipe that it goes back to. */
export function adoptQueues(state: State) {
  goBy(state);
  for (const hull of state.hulls) for (const part of planOf(hull).fabs) {
    const fab = part.fab!, { queue } = fab;
    if (!queue) continue;
    const { site: id, manual, limit, made, waiting, paused } = queue;
    delete fab.queue;
    const site = hullOf(state, id);
    // A machine that still finished its earlier batch had not changed anything yet.
    if (!waiting) fab.work = { ship: id, order: BUILD, manual, limit, ...(paused && { paused }) };
    if (site?.owner === hull.owner && committed(site)) {
      const job = site.construction ??= { made: 0 };
      job.made += made;
      if (paused) job.paused = true;
      if (waiting || !paused || fab.left) continue;
    }
    if (!waiting) releaseWork(state, state.corps[hull.owner], part);
  }
}
