import { GOODS, GOOD_INFO, units, type ConstructionJobView, type OwnShipView } from '../shared';
import { splitAction } from './action-group';
import { button } from './icons';
import { contents } from './presentation';
import { reasons } from './ship-production';

export const constructionJob = (s: OwnShipView) => s.construction?.status === 'done' ? undefined : s.construction;

export function constructionStatus(job: ConstructionJobView) {
  if (job.paused) return 'Paused';
  if (job.status === 'stocked') return units(job.batches) ? 'Stock limit reached' : 'Parts ready';
  return reasons[job.status];
}

export function constructionProgress(job: ConstructionJobView) {
  const n = job.machines.length;
  return `${n} fab${n === 1 ? '' : 's'} · ${job.made} made · ${units(job.batches)} left`;
}

/** The host owns one job for the committed plan. Its assigned fabs can change
 * between projections, including while a pause or cancel is in flight. */
export function productionControls(ship: OwnShipView, busy: boolean) {
  const plan = ship.materials;
  if (!plan) return '';
  const job = constructionJob(ship);
  const batches = units(plan.batches);
  const needs = GOODS.filter(g => plan.needed[g]);
  const state = job ? constructionStatus(job) : needs.some(g => plan.incoming[g]) ? 'Collecting' : 'Parts and ingredients';
  const status = job ? constructionProgress(job) : batches ? batches + (batches === 1 ? ' batch needed' : ' batches needed') : '';
  const options = job
    ? splitAction('Construction job',
        job.paused ? button('partsQueue:resume', 'Resume', 'play', 'go', busy) : button('partsQueue:pause', 'Pause', 'pause', '', busy),
        button('partsQueue:cancel', 'Cancel job', 'clear', 'danger', busy)) +
      (units(job.missing) ? `<small class="gold">Needs ${contents(job.missing)}</small>` : '')
    : batches ? button('partsQueue:start', 'Queue missing parts', 'build', 'go', busy) +
      '<small>All eligible fabs finish the current batch, then prioritize construction. Manual work resumes afterward. No purchases.</small>' : '';
  const rows = needs.map((g) => {
    const near = plan.nearby[g];
    const n = plan.batches[g];
    return `<div class="part-balance">
      <div class="row"><b>${GOOD_INFO[g].name}</b><small>${n ? n + (n === 1 ? ' batch' : ' batches') : ''}</small></div>
      <dl>${[['Needed', plan.needed[g]], ['On ship', plan.aboard[g]], ['At depot', plan.depot[g]], ['Incoming', plan.incoming[g]], ['Missing', plan.missing[g]]]
        .map(([label, value]) => `<div><dt>${label}</dt><dd class="${label === 'Missing' && value ? 'gold' : ''}">${value || 0}</dd></div>`).join('')}</dl>
      ${near ? '<small>' + near + ' available on nearby ships</small>' : ''}</div>`;
  }).join('');
  return `<div class="stack build-queue" data-key="build-queue">
    <div class="row"><b>${state}</b><small>${status}</small></div>${options}
    <details data-key="parts-balance"><summary>Materials · ${needs.length} goods</summary>
    <small>Includes ingredients for the remaining batches. Missing shows what still needs to be made or brought into range.</small>${rows}</details></div>`;
}

export function sharingControl(ship: OwnShipView) {
  return `<button class="row" data-do="shareMaterials" aria-pressed="${!ship.privateStock}"><span>Share spare materials</span><b>${ship.privateStock ? 'Off' : 'On'}</b></button>
    <small>Allow your other ships to collect spare stock in bot range.</small>`;
}
