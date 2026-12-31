import {
  type AutomationJobView as Job, type AutomationStatus, type OwnModuleView, type OwnShipView,
  GOOD_INFO, MODULES, reasonsOf,
} from '../shared';
import { openOrder, reasons } from './ship-production';

const message: Record<AutomationStatus, string> = {
  ...reasons,
  queued: 'Waiting for its turn', noCore: 'Needs an Automation Core', corePower: 'Core needs power',
  moving: 'In flight', mining: 'Mining', loading: 'Loading', unloading: 'Unloading',
  noOre: 'No known deposit here', noSource: 'Source unavailable', noDestination: 'Destination unavailable',
  noDrill: 'Needs a working drill', minCargo: 'Waiting for minimum load', busy: 'Ship busy',
  manualRoute: 'Manual route · Resume when ready', threat: 'Danger nearby', depleted: 'Deposit exhausted',
  destinationFull: 'Destination full', sourceLow: 'Waiting for stock at source', cargoFull: 'Full · Waiting for pickup',
};

/** Free automation has job room without any core. A match with core rules needs one aboard. */
export const isFree = (a: OwnShipView['automation']) => !!a && !a.cores && a.slots > 0;
export const unlocked = (a: OwnShipView['automation']) => !!a && (a.cores > 0 || a.slots > 0);

// The host still owns completed rows. Recompute from each projection, including
// reconnects. A stocked Maintain job can start again without another command.
export const activeJobs = (s: OwnShipView) => (s.automation?.jobs ?? []).filter(j =>
  !(j.plan.kind === 'industry' && j.plan.target === 'make' && j.status === 'done'));

// A priority command on this host moves one raw slot. Cross any hidden
// completed jobs on the way to the next visible neighbour.
export function prioritySteps(s: OwnShipView, id: number, direction: 'up' | 'down') {
  const all = s.automation?.jobs ?? [], visible = activeJobs(s);
  const at = visible.findIndex(j => j.id === id);
  const other = visible[at + (direction === 'up' ? -1 : 1)];
  return at < 0 || !other ? 0 : Math.abs(all.indexOf(visible[at]) - all.indexOf(other));
}

// Orders linked to an automation job already have a row and a command owner.
export const basicOrders = (s: OwnShipView) => (s.production ?? []).filter(o => o.job === undefined && openOrder(o));
export const jobCount = (s: OwnShipView) => activeJobs(s).length + basicOrders(s).length;

export const jobStatus = (job: Job) =>
  job.status === 'manualRoute' && !job.paused ? 'Waiting for the manual route' :
    job.paused && job.status !== 'manualRoute' && job.status !== 'threat' ? 'Paused' : message[job.status];

export const jobTitle = ({ plan: p }: Job) =>
  p.kind === 'mine' ? 'Mine ' + GOOD_INFO[p.ore].name :
    (p.kind === 'freight' ? 'Haul ' : p.target === 'make' ? 'Make ' : 'Maintain ') + (p.good === 'niu' ? 'NIU' : GOOD_INFO[p.good].name);

export function progress({ plan: p, progress: n }: Job) {
  return (p.kind === 'industry' ? n + '/' + p.qty : n) + (p.kind === 'industry' && p.target === 'make' ? ' made' : ' aboard');
}

export type Chip = 'waiting' | 'automated';
export function jobChip(j: Job): Chip {
  return j.active && ['working', 'setup', 'hauling', 'moving', 'mining', 'loading', 'unloading', 'stocked'].includes(j.status)
    ? 'automated' : 'waiting';
}

export function assigned(ship: OwnShipView, id: number) {
  const m = ship.modules[id];
  if (!m) return;
  const jobs = activeJobs(ship);
  if (m.fab?.work?.job !== undefined) return jobs.find(j => j.id === m.fab!.work!.job);
  return jobs.find(j => j.active && (j.modules.includes(id) || (m.type === 'command' && j.plan.kind !== 'industry')));
}

/** Projected opt-in alone is also used for free production. Never mark an ordinary manual
 * recipe, a ship with no automation equipment, or a paused movement assignment. */
export function chipFor(ship: OwnShipView, id: number, m: OwnModuleView): Chip | undefined {
  const a = ship.automation;
  if (!a || !unlocked(a) || m.leaving) return;
  if (!m.fab && !MODULES[m.type].drill && m.type !== 'command' && m.type !== 'automationCore') return;
  if (m.type === 'automationCore') return m.automationPowered ? 'automated' : 'waiting';
  const job = assigned(ship, id);
  // Every fabricator may take orders. Only mark those that a job uses.
  if (m.fab && !isFree(a) ? !m.fab.auto : !job) return;
  if (!a.slots || !m.on || reasonsOf(m).some(b => b.code !== 'noTarget' && b.code !== 'stockTarget')) return 'waiting';
  return job ? jobChip(job) : 'automated';
}
