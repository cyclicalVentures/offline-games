import {
  AUTOMATION_SLOTS, MAX_AUTOMATION_JOBS, freeAutomation, type AutomationStatus, type AutomationView, type Command,
  type ProductionView, type RejectCode, type Stock,
} from '../shared';
import { movementView, runMovement, stopMovement, validateMovement } from './automation-movement';
import { BATCHES, type Bag } from './bag';
import type { Place } from './building';
import { planOf, working } from './hull';
import { haveOf } from './industry';
import { releaseWork } from './production';
import type { AutomationJob, Hull, Part, ProductionOrder, State } from './state';

type Held = ReadonlyMap<Place, Bag>;
type MovementHook<T> = (state: State, hull: Hull, job: AutomationJob, held?: Held) => T;
const inspect: MovementHook<ReturnType<typeof movementView>> = movementView;
const dispatch: MovementHook<void> = runMovement;

export const corePowered = (p: Part) =>
  p.type === 'automationCore' && !p.leaving && working(p) && p.energy > 0;

/** Free automation needs no core. Then only real power, crew, storage and
 * demand decide what runs, and one job at a time flies the ship. */
function capacity(hull: Hull) {
  if (freeAutomation()) return { cores: 0, powered: 0, slots: MAX_AUTOMATION_JOBS };
  let cores = 0, powered = 0;
  for (const p of planOf(hull).powered) {
    if (p.type !== 'automationCore') continue;
    cores++;
    if (corePowered(p)) powered++;
  }
  return { cores, powered, slots: powered * AUTOMATION_SLOTS };
}

type Manage = Extract<Command, { type: 'automate' | 'automationJob' }>;
type Production = Extract<Command, { type: 'produce' | 'productionOrder' }>;

/** Resize the existing target. Credit is always actual production, never
 * the amount requested. A smaller target keeps the closest paid lots first. */
function resize(state: State, hull: Hull, job: AutomationJob, qty: number): RejectCode | null {
  if (job.plan.kind !== 'industry') return 'nothingToDo';
  if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) return 'malformed';
  const order = hull.production?.orders.find(o => o.id === job.order && o.job === job.id);
  if (!order) return 'nothingToDo';
  const reduced = qty < order.qty;
  order.qty = job.plan.qty = qty;
  if (!reduced) return null;

  const rooms = planOf(hull).fabs.filter(p => p.fab!.work?.ship === hull.id && p.fab!.work!.order === order.id);
  const running = rooms.filter(p => p.fab!.left && p.fab!.good === order.good)
    .sort((a, b) => a.fab!.left - b.fab!.left || a.id - b.id);
  const units = (p: Part) => p.fab!.yields ?? BATCHES[order.good]!.output;
  // haveOf already includes the yield of every running final batch.
  const credit = order.kind === 'make' ? order.made :
    haveOf(state, hull, order.good) - running.reduce((n, p) => n + units(p), 0);
  let need = qty - credit;
  const keep = new Set<Part>();
  for (const p of running) {
    if (need <= 0) break;
    keep.add(p);
    need -= units(p);
  }
  if (need <= 0) {
    for (const p of rooms) if (!keep.has(p)) releaseWork(state, state.corps[hull.owner], p);
    if (!keep.size) delete job.active;
  }
  // The normal scheduler replans any outstanding intermediates next tick.
  return null;
}

/** Jobs have stable IDs. Only queue order changes on up/down. A job
 * never owns goods. The production book or flight task owns its work. */
export function automationCommand(state: State, hull: Hull, command: Manage,
  production: (c: Production) => RejectCode | null): RejectCode | null {
  if (command.type === 'automate') {
    if ((hull.automation?.jobs.length ?? 0) >= MAX_AUTOMATION_JOBS) return 'automationFull';
    const { plan } = command;
    let order: ProductionOrder | undefined;
    if (plan.kind === 'industry') {
      const error = production({ type: 'produce', ship: hull.id, good: plan.good, kind: plan.target, qty: plan.qty });
      if (error) return error;
      order = hull.production!.orders.at(-1)!;
    } else {
      const error = validateMovement(state, hull, plan);
      if (error) return error;
      // Nobody gave the opening order, so the first flight job need not wait for it.
      if (hull.route.length === 1 && hull.route[0].opening) hull.route = [];
    }
    const queue = hull.automation ??= { next: 1, jobs: [] };
    const job: AutomationJob = { id: queue.next++, plan: structuredClone(plan) };
    if (order) {
      order.job = job.id;
      job.order = order.id;
    }
    queue.jobs.push(job);
    return null;
  }
  const jobs = hull.automation?.jobs;
  const i = jobs?.findIndex(j => j.id === command.job) ?? -1;
  if (!jobs || i < 0) return 'nothingToDo';
  const job = jobs[i];
  if (command.action === 'quantity') return resize(state, hull, job, command.qty);
  const action = command.action;
  if (action === 'up' || action === 'down') {
    const to = i + (action === 'up' ? -1 : 1);
    if (!jobs[to]) return 'nothingToDo';
    [jobs[i], jobs[to]] = [jobs[to], job];
    return null;
  }
  if (job.order !== undefined) {
    const error = production({ type: 'productionOrder', ship: hull.id, order: job.order, action });
    if (error) return error;
  } else if (action !== 'resume') stopMovement(state, hull, job);
  if (action === 'cancel') jobs.splice(i, 1);
  else if (action === 'resume') {
    delete job.paused;
    delete job.movement?.avoid;
  }
  else {
    job.paused = true;
    delete job.active;
  }
  return null;
}

/** One allocator for industry, mining and freight. Keep productive jobs
 * first, then visit the queue in player order. Looking at a ship never
 * starts work or edits its queue. */
export function chooseJobs(state: State, hull: Hull, apply: boolean, held: Held,
  industry: (o: ProductionOrder, allowed: boolean) => boolean) {
  const jobs = hull.automation?.jobs;
  if (!jobs?.length) return;
  const { slots } = capacity(hull);
  const selected = new Set<AutomationJob>();
  let flight: AutomationJob | undefined, between = false;
  for (const active of [true, false]) for (const job of jobs) {
    if (!!job.active !== active) continue;
    const allowed = !job.paused && selected.size < slots;
    if (job.plan.kind === 'industry') {
      const order = hull.production?.orders.find(o => o.id === job.order && o.job === job.id);
      if (order && industry(order, allowed) && allowed) selected.add(job);
    } else if (allowed && !flight) {
      const { runnable, nextRock } = inspect(state, hull, job, held);
      if (!runnable) continue;
      selected.add(job);
      flight = job;
      between = active && nextRock && job.plan.kind === 'mine' && job.plan.region === null;
    }
  }
  // Mining the nearest deposits need never end. Before each new rock,
  // an earlier job that can fly by now takes over.
  const first = between && jobs.slice(0, jobs.indexOf(flight!))
    .find(j => !j.paused && j.plan.kind !== 'industry' && inspect(state, hull, j, held).runnable);
  if (first) {
    selected.delete(flight!);
    selected.add(flight = first);
  }
  if (!apply) return;
  for (const job of jobs) {
    if (selected.has(job)) job.active = true;
    else if (job.active) {
      if (job.plan.kind !== 'industry') stopMovement(state, hull, job);
      delete job.active;
    }
  }
  return flight;
}

/** Recheck at dispatch after the entire company has budgeted its inputs.
 * No carrier may lift ingredients between planning and the first bot claim. */
export function dispatchJob(state: State, hull: Hull, job: AutomationJob, held: Held) {
  if (inspect(state, hull, job, held).runnable) dispatch(state, hull, job, held);
  else {
    stopMovement(state, hull, job);
    delete job.active;
  }
}

/** Reconcile a lost core before the next movement or industrial step.
 * Never let a temporary loss throw away a paid, partly finished batch. */
export function limitJobs(state: State, hull: Hull) {
  const jobs = hull.automation?.jobs;
  if (!jobs?.length) return;
  let free = capacity(hull).slots;
  for (const job of jobs) {
    if (!job.active || free-- > 0) continue;
    if (job.plan.kind !== 'industry') stopMovement(state, hull, job);
    else for (const part of planOf(hull).fabs) {
      const work = part.fab!.work;
      if (work && work.ship === hull.id && work.order === job.order) work.paused = true;
    }
    delete job.active;
  }
}

export function automationView(state: State, hull: Hull, work: ProductionView[] = [], held?: Held,
  remaining?: ReadonlyMap<number, Stock>): AutomationView | undefined {
  const counts = capacity(hull);
  if (!freeAutomation() && !counts.cores && !hull.automation?.jobs.length && !hull.ghosts.some(p => p.type === 'automationCore')) return;
  const view: AutomationView = { ...counts, used: 0, jobs: [] };
  for (const job of hull.automation?.jobs ?? []) {
    const { id, plan, order } = job;
    const row = order === undefined ? undefined : work.find(o => o.id === order);
    const travel = plan.kind === 'industry' ? undefined : inspect(state, hull, job, held);
    let status: AutomationStatus = row?.status ?? travel?.status ?? 'waiting';
    const paused = !!job.paused;
    const done = status === 'done' || status === 'stocked';
    const active = !!job.active && !paused && !done && view.used < counts.slots;
    if (active) view.used++;
    if (!done) {
      if (paused) {
        if (status !== 'threat' && status !== 'manualRoute') status = 'paused';
      } else if (!counts.slots) status = counts.cores ? 'corePower' : 'noCore';
      else if (!active && (travel?.runnable || status === 'waiting' || status === 'hauling' || status === 'working' ||
        status === 'setup')) status = 'queued';
    }
    const remainingMissing = remaining?.get(id);
    view.jobs.push({
      id, plan: structuredClone(plan), paused, active, status,
      progress: row ? (row.kind === 'make' ? row.made : row.aboard) : travel?.progress ?? 0,
      modules: row?.machines ?? travel?.modules ?? [],
      ...(row && { order: row.id, missing: row.missing }),
      ...(remainingMissing && { remainingMissing }),
    });
  }
  return view;
}
