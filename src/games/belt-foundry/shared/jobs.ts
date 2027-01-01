import type { AutomationJobView } from './automation';
import type { ConstructionJobView, OwnShipView, ProductionView } from './view';

/** One row of everything that a ship makes, mines or hauls by itself. `key` stays the same as long as the job exists. */
export type ShipJob =
  | { key: 'build'; kind: 'build'; job: ConstructionJobView }
  | { key: `job:${number}`; kind: 'automation'; job: AutomationJobView; order?: ProductionView }
  | { key: `order:${number}`; kind: 'order'; job: ProductionView };

/** The one list for every screen, in the order in which the host serves it: construction, then the queue, then
 * orders without a job. A Make job that is done has left it. Whatever repeats, waits or is blocked stays. */
export function shipJobs(ship: OwnShipView): ShipJob[] {
  const { construction, automation, production = [] } = ship;
  const list: ShipJob[] = [];
  if (construction) list.push({ key: 'build', kind: 'build', job: construction });
  const jobs = automation?.jobs ?? [];
  for (const job of jobs) {
    const order = production.find(o => o.id === job.order);
    if (job.status !== 'done' && order?.status !== 'done') list.push({ key: `job:${job.id}`, kind: 'automation', job, ...(order && { order }) });
  }
  for (const job of production)
    if (job.status !== 'done' && !jobs.some(j => j.id === job.job)) list.push({ key: `order:${job.id}`, kind: 'order', job });
  return list;
}
