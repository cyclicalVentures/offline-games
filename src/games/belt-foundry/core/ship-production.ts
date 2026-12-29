import { GOODS, canFabricate, type Command, type FabGood, type ProductionView, type RejectCode, type Stock } from '../shared';
import { BATCHES, KINDS, bag, indexOf, pour, toStock, total, type Bag } from './bag';
import { buildAllocations } from './build-order';
import { chooseJobs, dispatchJob } from './automation';
import { replaying47, replaying48 } from './worksite';
import type { Place } from './building';
import { claimsFor, freeIn, sources, stationBy, storeFrom, type Claims } from './claims';
import { construction } from './construction';
import { defOf, hullOf, partOf, planOf, working } from './hull';
import { hasInputs, haveOf, underLimit } from './industry';
import { atExchange, batchShort, linkedShips, Materials } from './materials';
import { releaseWork, setProduct } from './production';
import { BATCHES_KEPT } from './rules';
import { crewOf, operating } from './staff';
import type { AutomationJob, Corp, Hull, Part, ProductionOrder, State } from './state';
import { energySupply, linked, reachable } from './status';

type Instruction = Extract<Command, { type: 'produce' | 'productionOrder' | 'setFabAuto' }>;
type Assignment = { order: ProductionOrder; good: number };
type Reason = ProductionView['status'];
type OwnerOrders = { rows: ProductionView[]; remaining?: Map<number, Stock> };
const tier = (p: Part) => defOf(p).fab!.tier;
const done = (o: ProductionOrder) => o.kind === 'make' && o.made >= o.qty;
export const opted = (p: Part) => {
  const f = p.fab!, temporary = f.work ?? f.queue;
  return f.auto ?? ((temporary ? temporary.manual : f.good) === null);
};

export function productionCommand(state: State, corp: Corp, hull: Hull, c: Instruction): RejectCode | null {
  if (c.type === 'setFabAuto') {
    const part = partOf(hull, c.module);
    if (!part) return 'noModule';
    if (!part.fab) return 'wrongModule';
    if (!c.on) releaseWork(state, corp, part);
    part.fab.auto = c.on;
    return null;
  }
  if (c.type === 'produce') {
    const good = indexOf[c.good];
    if (!canFabricate(state.mode, c.good)) return 'notInMode';
    const batch = BATCHES[good];
    if (!batch || !planOf(hull).fabs.some(p => !p.leaving && tier(p) >= batch.tier)) return 'wrongFab';
    const book = hull.production ??= { next: 1, orders: [] };
    const previous = book.orders.find(o => o.good === good);
    if (previous && !done(previous)) return 'nothingToDo';
    if (previous) {
      book.orders.splice(book.orders.indexOf(previous), 1);
      if (previous.job !== undefined && hull.automation)
        hull.automation.jobs = hull.automation.jobs.filter(j => j.id !== previous.job);
    }
    book.orders.push({ id: book.next++, good, kind: c.kind, qty: c.qty, made: 0 });
    return null;
  }
  const orders = hull.production?.orders;
  const order = orders?.find(o => o.id === c.order);
  if (!orders || !order || (done(order) && c.action !== 'cancel')) return 'nothingToDo';
  if (c.action === 'cancel') orders.splice(orders.indexOf(order), 1);
  else if (c.action === 'pause') order.paused = true;
  else delete order.paused;
  for (const part of planOf(hull).fabs) {
    const f = part.fab!, work = f.work;
    if (work?.ship !== hull.id || work.order !== order.id) continue;
    if (c.action === 'cancel' || (order.paused && (!f.left || f.queue))) releaseWork(state, corp, part);
    else if (order.paused) work.paused = true;
    else delete work.paused;
  }
  return null;
}

/** A short-lived debit per physical origin, shared by every order of the seat.
 * Construction, repair, committed transfers and carriers have already taken
 * their shares. Only real bot jobs can move material from these places. */
function supplies(materials: Materials, spent: Map<Place, Bag>) {
  const { state, claims } = materials;
  const { pool, places } = construction(materials);
  const allocation = buildAllocations(materials);
  return (hull: Hull, eligible: Part[]) => {
    const locations = places(hull).map(place => {
      const cap = pool(hull, [place]);
      const used = spent.get(place) ?? bag();
      spent.set(place, used);
      const source = typeof place === 'number' ? hullOf(state, place) : null;
      if (source) {
        const accessible = bag();
        for (const p of sources(source)) {
          if (p.leaving || !eligible.some(t => source === hull ? p === t || linked(hull, p, t) : linkedShips(source, hull, p, t, replaying47() ? undefined : state))) continue;
          for (let g = 0; g < KINDS; g++) accessible[g] += allocation ? allocation.remaining(p, g) : freeIn(claims, p, g);
        }
        for (let g = 0; g < KINDS; g++) cap[g] = Math.min(cap[g], accessible[g]);
      } else {
        const station = stationBy(state, hull);
        if (station === null || !eligible.some(p => atExchange(state, hull, station, p))) cap.fill(0);
      }
      return { cap, used };
    });
    function take(g: number, n: number) {
      let left = n;
      for (const { cap, used } of locations) {
        const use = Math.min(left, Math.max(0, cap[g] - used[g]));
        used[g] += use;
        left -= use;
        if (!left) break;
      }
      return n - left;
    }
    // Leave the next batch of an unrelated manual recipe to its own bots.
    for (const p of planOf(hull).fabs) {
      if (opted(p) || !working(p) || !underLimit(state, hull, p)) continue;
      for (let g = 0; g < KINDS; g++) {
        const n = batchShort(p, claims, g);
        if (n) take(g, n);
      }
    }
    // Only a runnable plan may tie up a shared ingredient. Restore its
    // tentative debits if no batch can use any of them.
    const save = () => {
      const before = locations.map(({ used }) => used.slice());
      return () => locations.forEach(({ used }, i) => {
        for (let g = 0; g < KINDS; g++) used[g] = before[i][g];
      });
    };
    return Object.assign(take, { save });
  };
}

function assigned(p: Part, o: ProductionOrder) {
  return p.fab!.work?.order === o.id;
}

// An opted-in manual room may already have fetched this recipe's inputs.
// A single standing order per product makes those bins unambiguous.
function loading(p: Part, o: ProductionOrder) {
  const f = p.fab!;
  return !f.left && (assigned(p, o) || (!f.work && f.auto && f.good === o.good));
}

/** An ingredient in an input bin or promised to this room is no longer in
 * the common pool. Do not count it for any other room. */
function staged(p: Part, claims: Claims, good: number, g: number) {
  const f = p.fab!;
  if (f.good !== good || f.gives || f.left) return 0;
  return Math.min(BATCHES[good]!.inputs[g], p.input![g] + (claims.into.get(p.id)?.[g] ?? 0));
}

function forecast(
  order: ProductionOrder, remaining: number, take: (g: number, n: number) => number,
  future: Bag, parts: Part[], claims: Claims,
) {
  const need = bag(), batches = bag(), available = bag(), missing = bag(), loaded = bag();
  for (const p of parts) {
    if (!loading(p, order)) continue;
    BATCHES[p.fab!.good!]!.inputs.forEach((n, g) => {
      if (n) loaded[g] += staged(p, claims, p.fab!.good!, g);
    });
  }
  // The saved recipe table is topologically ordered. Round exactly once
  // after combining every downstream use of an intermediate.
  need[order.good] = remaining;
  for (let g = KINDS - 1; g >= 0; g--) {
    let n = need[g];
    if (!n) continue;
    if (g !== order.good) {
      n = Math.max(0, n - loaded[g]);
      available[g] = take(g, n);
      n -= available[g];
      const coming = Math.min(n, future[g]);
      future[g] -= coming;
      n -= coming;
    }
    if (!n) continue;
    const batch = BATCHES[g];
    if (!batch) { missing[g] = n; continue; }
    batches[g] = Math.ceil(n / batch.output);
    pour(need, batch.inputs, batches[g]);
    // A later order may wait for this yield, but cannot fetch it yet.
    // Maintain keeps the target, while Make counts production only.
    future[g] += batches[g] * batch.output - (g === order.good && order.kind === 'make' ? 0 : n);
  }
  return { batches, missing, available };
}

function schedule(
  hull: Hull, order: ProductionOrder, plan: ReturnType<typeof forecast>, eligible: Part[], claims: Claims,
  assignments: Map<Part, Assignment>,
) {
  const left = plan.batches.slice();
  const { available } = plan;
  const reserve = (part: Part, good: number) => {
    const batch = BATCHES[good]!;
    if (tier(part) < batch.tier || total(part.output!) + batch.output > BATCHES_KEPT * batch.output) return false;
    const cost = batch.inputs.map((n, g) => n && n - (loading(part, order) ? staged(part, claims, good, g) : 0));
    if (cost.some((n, g) => n > available[g])) return false;
    pour(available, cost, -1);
    assignments.set(part, { order, good });
    left[good]--;
    return true;
  };
  // Keep a paid setup or a delivery in progress. A part can hold one job.
  for (const part of eligible) {
    const f = part.fab!;
    if (!assignments.has(part) && loading(part, order) && left[f.good!]) reserve(part, f.good!);
  }
  // Pre-rank each free room once per recipe. Give each runnable stage a
  // turn before repeating a stage, bounded by rooms even at 100,000 units.
  const idle = eligible.filter(p => !p.fab!.left && !assignments.has(p) && (!p.fab!.work || assigned(p, order)))
    .map(p => {
      const supply = p.energy ? 'ready' : energySupply(hull, p, claims);
      return { p, blocked: supply === 'noRoute' || supply === 'none' };
    });
  if (!idle.length) return;
  const stages = [];
  for (let g = KINDS - 1; g >= 0; g--) {
    if (!left[g]) continue;
    const slots = idle.filter(({ p }) => tier(p) >= BATCHES[g]!.tier).map(({ p, blocked }) => {
      const change = p.fab!.set === g ? 0 : p.fab!.set === null || tier(p) === 1 ? 1 : 2;
      return { p, cost: (blocked ? 100 : 0) + change * 10 + tier(p) };
    }).sort((a, b) => b.cost - a.cost || b.p.id - a.p.id);
    if (slots.length) stages.push({ g, slots });
  }
  let more = true;
  while (more) {
    more = false;
    for (const { g, slots } of stages) {
      while (left[g] && slots.length) {
        const { p } = slots.pop()!;
        if (assignments.has(p) || !reserve(p, g)) continue;
        more = true;
        break;
      }
    }
  }
}

function reason({ state, claims }: Materials, hull: Hull, order: ProductionOrder, parts: Part[], eligible: Part[],
  active: Part[], missing: Bag, aboard: number, constructionBusy: boolean): Reason {
  if (done(order)) return 'done';
  if (order.paused) return 'paused';
  if (active.some(p => p.fab!.left && operating(state, p))) return 'working';
  if (constructionBusy) return 'building';
  if (order.kind === 'maintain' && aboard >= order.qty) return 'stocked';
  const need = BATCHES[order.good]!.tier;
  const capable = parts.filter(p => tier(p) >= need && !p.leaving);
  if (!capable.length) return 'tier';
  if (!capable.some(opted)) return 'manual';
  if (!capable.some(p => opted(p) && working(p))) return 'off';
  if (!crewOf(state, hull).length) return 'crew';
  if (!eligible.some(p => tier(p) >= need)) return 'route';
  if (active.some(p => (p.fab!.until ?? 0) > state.tick)) return 'setup';
  // A room cannot feed itself directly. Its bots must stow the previous
  // product before fetching it as an input to a different recipe.
  if (eligible.length === 1) {
    const p = eligible[0];
    if (p.output!.some((n, g) => n && freeIn(claims, p, g) && !storeFrom(hull, claims, g, p) &&
      (p.fab!.good !== null && BATCHES[p.fab!.good]!.inputs[g]))) return 'storage';
  }
  if (active.length) {
    if (active.every(p => !p.energy)) return 'power';
    if (active.some(p => p.fab!.left || hasInputs(p))) return 'crew';
    return 'hauling';
  }
  if (order.job !== undefined && total(missing)) return 'inputs';
  if (parts.some(p => opted(p) && p.fab!.left)) return 'waiting';
  if (total(missing)) return 'inputs';
  if (eligible.every(p => total(p.output!) > 0)) return 'storage';
  return 'waiting';
}

/** Pure proposal used by both the host scheduler and owner-only views.
 * No cached quantities survive an order, a lost room or a save boundary. */
function plan(materials: Materials, views?: Map<Hull, OwnerOrders>) {
  const { state, claims } = materials;
  const assignments = new Map<Part, Assignment>();
  const held = new Map<Place, Bag>();
  const takeFrom = supplies(materials, held);
  const flights = new Map<Hull, AutomationJob>();
  const choose = (hull: Hull, industry: (o: ProductionOrder, allowed: boolean) => boolean) => {
    const flight = chooseJobs(state, hull, !views, held, industry);
    if (flight) flights.set(hull, flight);
  };
  for (const hull of construction(materials).hulls) {
    const orders = hull.production?.orders;
    if (!orders?.length || (!views && orders.every(o => o.paused || done(o)))) {
      if (!views && hull.automation) choose(hull, () => false);
      continue;
    }
    const { fabs, stores } = planOf(hull);
    const crew = crewOf(state, hull).length;
    const busy = fabs.some(p => p.fab!.queue) || state.hulls.some(h =>
      h.owner === hull.owner && planOf(h).fabs.some(p => p.fab!.queue?.site === hull.id));
    const eligible = fabs.filter(p => opted(p) && working(p) && !p.leaving && !p.fab!.queue && reachable(hull, p));
    const legacy = replaying48();
    const ready = hull.automation ? eligible.filter(p => {
      if (p.energy) return true;
      const supply = energySupply(hull, p, claims);
      return supply === 'coming' || supply === 'waiting';
    }) : eligible;
    const take = takeFrom(hull, eligible);
    const future = bag();
    for (const p of stores) {
      const coming = claims.into.get(p.id);
      if (coming) pour(future, coming);
    }
    const inTransit = hull.automation && future.slice();
    for (const p of fabs) {
      const f = p.fab!;
      if (f.left && !f.work?.paused && !f.queue?.paused) future[f.good!] += f.yields ?? BATCHES[f.good!]!.output;
    }
    const list: ProductionView[] = [];
    const remaining = views && hull.automation ? new Map<number, Stock>() : undefined;
    const propose = (order: ProductionOrder, allowed: boolean) => {
      if (!views && !allowed) return false;
      const { good, kind, qty, made, job } = order;
      const machines = job === undefined ? eligible : ready;
      const active = fabs.filter(p => assigned(p, order));
      const running = active.reduce((n, p) => n + (p.fab!.left && p.fab!.good === good ? p.fab!.yields ?? BATCHES[good]!.output : 0), 0);
      const goal = Math.max(0, qty - (kind === 'make' ? made + running : haveOf(state, hull, good)));
      const paid = active.some(p => p.fab!.left && working(p) && !p.leaving &&
        (job === undefined || p.energy || ready.includes(p)));
      const batch = BATCHES[good]!;
      const canPlan = !busy && !order.paused && goal && crew && machines.some(p => tier(p) >= batch.tier);
      const restore = canPlan && !replaying47() ? take.save() : undefined;
      const pending = restore && future.slice();
      const rollback = () => {
        if (!restore || !pending) return;
        restore();
        for (let g = 0; g < KINDS; g++) future[g] = pending[g];
      };
      // Price one output batch against the exact same inputs as the whole
      // target. The owner preview may not spend stock or promised output.
      let nextMissing: Stock | undefined;
      if (views && restore && goal > batch.output) {
        nextMissing = toStock(forecast(order, batch.output, take, future.slice(), machines, claims).missing);
        restore();
      }
      const count = assignments.size;
      let bill = canPlan ? forecast(order, goal, take, future, machines, claims) :
        { batches: bag(), missing: bag(), available: bag() };
      // Preserve this exact forecast only in the owner's projection. Later
      // trials still determine the runnable lot and its immediate blockers.
      if (remaining && canPlan && job !== undefined) remaining.set(job, toStock(bill.missing));
      // When the whole target is not possible, budget complete lots for
      // the available machines. Search by room count, never by user quantity.
      if (job !== undefined && goal > batch.output && total(bill.missing)) {
        let low = 1, high = Math.min(machines.length, Math.ceil(goal / batch.output) - 1);
        while (low < high) {
          const lots = Math.ceil((low + high) / 2);
          rollback();
          const trial = forecast(order, lots * batch.output, take, future, machines, claims);
          if (total(trial.missing)) high = lots - 1;
          else low = lots;
        }
        rollback();
        bill = forecast(order, low * batch.output, take, future, machines, claims);
      }
      if (allowed && canPlan && (!views || restore) && (job === undefined || !total(bill.missing)))
        schedule(hull, order, bill, machines, claims, assignments);
      const claimed = assignments.size > count;
      // A bot stowing this lot's intermediate briefly owns the goods.
      // Keep the other inputs for that handoff without occupying a slot.
      const stowing = job !== undefined && pending && inTransit?.some((n, g) => n && future[g] < pending[g]);
      if (!claimed && (total(bill.missing) || (!legacy && !(allowed && (paid || stowing))))) rollback();
      if (views) {
        const aboard = haveOf(state, hull, good) - fabs.reduce((n, p) =>
          n + (p.fab!.left && p.fab!.good === good ? p.fab!.yields ?? BATCHES[good]!.output : 0), 0);
        let status = reason(materials, hull, order, fabs, eligible, active, bill.missing, aboard, busy);
        if (job !== undefined && !paid && (status === 'waiting' || status === 'storage') &&
            !machines.some(p => tier(p) >= batch.tier)) status = 'power';
        list.push({ id: order.id, kind, good: GOODS[good] as FabGood, qty, made, aboard, paused: !!order.paused,
          ...(job !== undefined && { job }), machines: active.map(p => p.id),
          ...(canPlan && restore ? { nextMissing: nextMissing ?? toStock(bill.missing) } : {}),
          batches: toStock(bill.batches), missing: toStock(bill.missing), status });
      }
      return allowed && !order.paused && !done(order) && (paid || claimed);
    };
    // The basic production queue keeps one runnable target without a core.
    // Finish paid work ahead of a newly hungry Maintain. A .23 journal
    // still runs all its historic orders with the original allocator.
    let occupied = false;
    const basic = orders.filter(o => o.job === undefined);
    const running = new Set(fabs.map(p => p.fab!.work?.order));
    if (!legacy) for (const order of basic) {
      if (running.has(order.id) && propose(order, !occupied)) occupied = true;
    }
    if (hull.automation) choose(hull, propose);
    // A new basic order must not drain inputs from a product already
    // being assembled. Its own paid work was considered above.
    for (const order of basic) {
      if ((legacy || !running.has(order.id)) && propose(order, legacy || !occupied)) occupied = true;
    }
    if (views) views.set(hull, { rows: list.sort((a, b) => a.id - b.id), remaining });
  }
  for (const [hull, flight] of flights) dispatchJob(state, hull, flight, held);
  return { assignments, held };
}

export function orderViews(materials: Materials) {
  if (!materials.state.hulls.some(h => h.owner === materials.corp.seat && h.production?.orders.length)) return;
  const views = new Map<Hull, OwnerOrders>();
  const { held } = plan(materials, views);
  return { views, held };
}

export function runShipOrders(state: State) {
  const active = new Set<Corp>();
  for (const hull of state.hulls) {
    const corp = state.corps[hull.owner];
    // A stocked Maintain needs no bill until something leaves this ship.
    if (hull.automation?.jobs.some(j => j.active || (!j.paused && j.plan.kind !== 'industry')) ||
      hull.production?.orders.some(o => !o.paused &&
        (o.kind === 'make' ? !done(o) : haveOf(state, hull, o.good) < o.qty))) active.add(corp);
    for (const part of planOf(hull).fabs) {
      const f = part.fab!, job = f.work;
      if (!job) continue;
      const order = hull.production?.orders.find(o => o.id === job.order);
      if (job.ship !== hull.id || !order || done(order) || part.leaving) releaseWork(state, corp, part);
      else if (!f.left || order.job !== undefined) active.add(corp);
    }
  }
  for (const corp of active) {
    const { assignments: tasks } = plan(new Materials(state, corp, claimsFor(state, corp)));
    for (const hull of state.hulls) {
      if (hull.owner !== corp.seat) continue;
      for (const part of planOf(hull).fabs) {
        const fab = part.fab!;
        if (fab.work && fab.left && hull.automation) {
          const work = fab.work;
          const job = hull.automation.jobs.find(j => j.order === work.order);
          if (job) {
            if (job.active) delete work.paused;
            else if (fab.queue) releaseWork(state, corp, part);
            else work.paused = true;
          }
        }
        if (fab.left || fab.queue) continue;
        const task = tasks.get(part);
        if (!task) {
          if (fab.work) releaseWork(state, corp, part);
          continue;
        }
        fab.work ??= { ship: hull.id, order: task.order.id, manual: fab.good, limit: fab.limit };
        setProduct(state, corp, part, task.good, null);
      }
    }
  }
}
