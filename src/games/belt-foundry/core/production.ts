import type { Command, OwnShipView, RejectCode } from '../shared';
import { BATCHES, KINDS, bag, pour, toStock, total, type Bag } from './bag';
import { choose } from './changeover';
import { construction } from './construction';
import { claimsFor, stationBy, wanting } from './claims';
import { reroute } from './crew';
import { underWay } from './freight';
import { defOf, hullOf, hullsOf, planOf, working } from './hull';
import { cancelBatch, haveOf } from './industry';
import { atExchange, linkedShips, Materials } from './materials';
import { halt } from './moves';
import { reachable } from './status';
import { replaying34 } from './state';
import type { Corp, Hull, Part, State } from './state';

type Machine = { hull: Hull; part: Part };
const tier = (part: Part) => defOf(part).fab!.tier;
const canHelp = (machine: Machine, site: Hull) => machine.hull === site || linkedShips(machine.hull, site, machine.part);
const committed = (site: Hull) => site.ghosts.some((g) => !g.lost);

/** The same recipe change, setup time, returned inputs and bot handling for a
 * manual instruction, one stage of a queue and the return to manual work. */
export function setProduct(state: State, corp: Corp, part: Part, good: number | null, limit: number | null) {
  const fab = part.fab!;
  if (fab.good !== good) {
    cancelBatch(part);
    choose(state, tier(part), fab, good);
    fab.recent.fill(0);
    if (!replaying34(state)) delete fab.gives;
    releaseInputs(state, corp, part);
  }
  fab.limit = limit;
}
function releaseInputs(state: State, corp: Corp, part: Part) {
  for (const bot of corp.bots) {
    const to = bot.job?.to;
    if (bot.job?.task !== 'supply' || !to || !('part' in to) || to.part !== part.id) continue;
    if (replaying34(state) && !bot.n) {
      bot.job = null;
      halt(state, bot);
      continue;
    }
    halt(state, bot);
    const { due } = bot;
    reroute(state, corp, bot);
    bot.due = due;
    if (!replaying34(state)) delete bot.act;
  }
}
function restore(state: State, corp: Corp, part: Part) {
  const fab = part.fab!;
  const q = fab.queue!;
  if (fab.work && q.waiting) {
    delete fab.queue;
    return;
  }
  if (!q.waiting && fab.good === q.manual) {
    cancelBatch(part);
    releaseInputs(state, corp, part);
  }
  delete fab.queue;
  setProduct(state, corp, part, q.manual, q.limit);
}

/** Return the actual contents of a cancelled batch to its machine, even if
 * the original manual recipe was the same. Never grant cargo or production. */
export function releaseWork(state: State, corp: Corp, part: Part) {
  const fab = part.fab!, job = fab.work;
  if (!job) return;
  delete fab.work;
  cancelBatch(part);
  if (fab.good === job.manual) releaseInputs(state, corp, part);
  setProduct(state, corp, part, job.manual, job.limit);
}

function machines(state: State, site: Hull) {
  return hullsOf(state, site.owner).flatMap((hull) => planOf(hull).fabs.map((part) => ({ hull, part })));
}
export function cancelProduction(state: State, site: Hull) {
  for (const { part } of machines(state, site))
    if (part.fab!.queue?.site === site.id) restore(state, state.corps[site.owner], part);
}

/** One pass in reverse recipe order. Rounding once per good shares the
 * remainder between every committed room and every downstream recipe. */
function bill(state: State, site: Hull, materials: Materials, machine?: Machine, freight?: Bag) {
  const { claims, saved } = materials;
  const needed = bag(), incoming = bag(), batches = bag();
  const { aboard, depot, nearby } = construction(materials).funds(site);
  for (const ghost of site.ghosts) {
    if (ghost.lost) continue;
    const coming = claims.into.get(ghost.id);
    const core = saved.rooms.get(ghost.id);
    wanting(state, ghost).forEach((n, g) => {
      needed[g] += n;
      incoming[g] += Math.min(n, (coming?.[g] ?? 0) + (core?.[g] ?? 0));
    });
  }
  const plan = planOf(site);
  // Once assigned to a carrier the same units are counted in store claims below.
  for (const p of materials.corp.purchases ?? []) if (p.ship === site.id)
    for (const lot of p.parcels) incoming[p.good] += lot.qty;
  for (const p of plan.stores) {
    const coming = claims.into.get(p.id);
    if (coming) pour(incoming, coming);
  }
  // Count a helper's running batch at the construction site it serves.
  // Its earlier manual batch still belongs to the helper's own ship.
  const remote = machine && machine.hull !== site && machine.part.fab!.queue?.site === site.id;
  const fabs = remote ? [...plan.fabs, machine.part] : plan.fabs;
  for (const p of fabs) {
    const fab = p.fab!;
    if (!fab.left) continue;
    if (fab.queue && !fab.queue.waiting) {
      if (fab.queue.site !== site.id) continue;
    } else if (remote && p === machine.part) continue;
    incoming[fab.good!] += fab.yields ?? BATCHES[fab.good!]!.output;
  }
  if (remote) {
    // The output is debited by claims as soon as a bot sets off to stow
    // it. Do not start a duplicate while it is on the way to the shelf.
    for (const { job, n } of materials.corp.bots) {
      if (job?.task !== 'store' || job.good === null || !job.from || !('part' in job.from) || job.from.part !== machine.part.id) continue;
      incoming[job.good] += n || job.n;
    }
  }
  // An ingredient in the selected machine or already being fetched for it
  // cannot also be counted as free stock. A running batch has spent its inputs.
  const part = machine?.part;
  if (part && part.fab!.good !== null && !part.fab!.gives) {
    const inputs = BATCHES[part.fab!.good]!.inputs;
    const coming = claims.into.get(part.id);
    inputs.forEach((n, g) => {
      if (!n) return;
      (machine.hull === site ? aboard : nearby)[g] += part.input![g];
      incoming[g] += coming?.[g] ?? 0;
    });
  }
  const missing = bag();
  for (let g = KINDS - 1; g >= 0; g--) {
    missing[g] = Math.max(0, needed[g] - incoming[g] - aboard[g] - nearby[g] - depot[g]);
    if (freight && missing[g] && freight[g]) {
      const used = Math.min(missing[g], freight[g]);
      freight[g] -= used;
      incoming[g] += used;
      missing[g] -= used;
    }
    const batch = BATCHES[g];
    if (!batch || !missing[g]) continue;
    batches[g] = Math.ceil(missing[g] / batch.output);
    pour(needed, batch.inputs, batches[g]);
  }
  return { needed, aboard, nearby, depot, incoming, missing, batches };
}

/** One paid shipment can serve several plans, but each unit only once.
 * Divide by site in hull order, including the inputs for intermediate goods.
 * Re-evaluating a proposed machine may use only that site's portion. */
const manifests = new WeakMap<Materials, Map<number, Bag>>();
function forecast(state: State, site: Hull, materials: Materials, machine?: Machine) {
  if (!state.accounts[site.owner].incoming) return bill(state, site, materials, machine);
  let shares = manifests.get(materials);
  if (!shares) {
    shares = new Map();
    const left = state.world.stations.map(() => bag());
    for (const load of underWay(state, site.owner)) left[load.to][load.good] += load.n;
    for (const p of materials.corp.purchases ?? []) if (p.ship !== null)
      for (const lot of p.parcels) if (lot.due !== undefined) left[p.station][p.good] -= lot.qty;
    const helpers = machines(state, site).filter((m) => m.part.fab!.queue);
    for (const hull of construction(materials).hulls) {
      if (!committed(hull)) continue;
      const station = stationBy(state, hull);
      if (station === null || !total(left[station]) || !atExchange(state, hull, station)) continue;
      const stock = left[station];
      const before = [...stock];
      bill(state, hull, materials, helpers.find((m) => m.part.fab!.queue!.site === hull.id), stock);
      shares.set(hull.id, pour(before, stock, -1));
    }
    manifests.set(materials, shares);
  }
  return bill(state, site, materials, machine, shares.get(site.id)?.slice());
}

type Forecast = ReturnType<typeof forecast>;
function recipes({ batches }: Forecast, part?: Part) {
  return batches.flatMap((n, g) => n && (!part || BATCHES[g]!.tier <= tier(part)) ? [g] : []);
}
function proposal(state: State, site: Hull, materials: Materials) {
  const all = machines(state, site);
  let machine = all.find(({ part }) => part.fab!.queue?.site === site.id);
  let plan = forecast(state, site, materials, machine);
  if (!machine && total(plan.batches)) {
    const required = Math.max(...recipes(plan).map((g) => BATCHES[g]!.tier));
    const score = ({ hull, part }: Machine) => Math.max(0, required - tier(part)) * 100 +
      (part.fab!.good === null ? 0 : 5) + (hull === site ? 0 : 10) + tier(part);
    machine = all.filter((m) => !m.part.fab!.queue && !m.part.leaving && working(m.part) &&
      recipes(plan, m.part).length && canHelp(m, site) && reachable(m.hull, m.part))
      .sort((a, b) => score(a) - score(b) || a.part.id - b.part.id)[0];
    if (machine) plan = forecast(state, site, materials, machine);
  }
  return { plan, machine };
}

/** No stored inventory totals. Every look uses real claims and the still
 * outstanding bill. Only one fabricator is borrowed per site. */
export function productionView(state: State, site: Hull, materials: Materials): OwnShipView['materials'] {
  if (!committed(site)) return;
  const { plan, machine } = proposal(state, site, materials);
  const { needed, aboard, nearby, depot, incoming, missing, batches } = plan;
  const q = machine?.part.fab!.queue;
  return {
    needed: toStock(needed), aboard: toStock(aboard), nearby: toStock(nearby), depot: toStock(depot),
    incoming: toStock(incoming), missing: toStock(missing), batches: toStock(batches),
    ...(machine && { machine: { ship: machine.hull.id, module: machine.part.id, tier: tier(machine.part) } }),
    ...(q && { queue: { made: q.made, paused: !!q.paused, waiting: !!q.waiting } }),
  };
}

function advance(state: State, machine: Machine, site: Hull, plan: Forecast) {
  const { part } = machine;
  const fab = part.fab!, q = fab.queue!, corp = state.corps[site.owner];
  const list = recipes(plan, part);
  if (!list.length) return restore(state, corp, part);
  // Complete one product before retooling. If a new upstream shortage
  // appears, make its ingredients first. Batches still use the normal buffers.
  const ready = (g: number) => !(g === q.manual && q.limit !== null && haveOf(state, machine.hull, g) >= q.limit) &&
    BATCHES[g]!.inputs.every((n, i) => !n ||
    n <= plan.aboard[i] + plan.nearby[i] + plan.depot[i] + plan.incoming[i]);
  const next = list.find((g) => g === fab.good && ready(g)) ?? list.find(ready) ?? list[0];
  setProduct(state, corp, part, next, q.manual === next ? q.limit : null);
}

export function queueParts(state: State, site: Hull, command: Extract<Command, { type: 'queueParts' }>): RejectCode | null {
  const corp = state.corps[site.owner];
  const { action, module } = command;
  if (!committed(site)) return 'nothingToDo';
  const { plan, machine } = proposal(state, site, new Materials(state, corp, claimsFor(state, corp)));
  if (!machine || machine.part.id !== module) return 'noModule';
  const { part } = machine;
  const fab = part.fab!;
  if (action === 'start') {
    if (fab.queue || !recipes(plan, part).length) return 'nothingToDo';
    if (fab.work && (!fab.left || fab.work.paused)) releaseWork(state, corp, part);
    fab.queue = { site: site.id, manual: fab.work ? fab.work.manual : fab.good,
      limit: fab.work ? fab.work.limit : fab.limit, made: 0 };
    if (fab.left) fab.queue.waiting = true;
    else advance(state, machine, site, plan);
    return null;
  }
  if (!fab.queue) return 'nothingToDo';
  if (action === 'pause') {
    fab.queue.paused = true;
    releaseInputs(state, corp, part);
  } else if (action === 'resume') delete fab.queue.paused;
  else restore(state, corp, part);
  return null;
}

/** Revalidate before each possible batch start. No planner while a batch
 * runs, no callbacks or clocks to reconstruct on a rejoin. */
export function runProduction(state: State) {
  for (const hull of state.hulls) for (const part of planOf(hull).fabs) {
    const fab = part.fab!, q = fab.queue;
    if (!q) continue;
    if (fab.work && !fab.left) delete fab.work;
    const site = hullOf(state, q.site);
    const corp = state.corps[hull.owner];
    if (!site || site.owner !== hull.owner || !committed(site) || part.leaving || !canHelp({ hull, part }, site)) {
      restore(state, corp, part);
      continue;
    }
    if (q.paused || fab.left || !working(part) || (state.tick + part.id) % 3) continue;
    delete q.waiting;
    const claims = claimsFor(state, corp);
    const materials = new Materials(state, corp, claims);
    advance(state, { hull, part }, site, forecast(state, site, materials, { hull, part }));
  }
}
