import { FABRICATED, GOODS, GOOD_INFO, MODULES, RECIPES, units, type OwnShipView, type View } from '../shared';
import { button, esc } from './icons';

/** Only a host-supplied bill for a committed plan can show the queue action.
 * Draft prices and market tickets stay in the existing parts sheet. */
export function productionControls(v: View, ship: OwnShipView) {
  const plan = ship.materials;
  if (!plan) return '';
  const { machine, queue } = plan;
  const helper = machine && v.ships[machine.ship];
  const part = machine && helper?.own && helper.modules[machine.module];
  const fab = part && part.fab;
  const jobs = units(plan.batches);
  const needs = GOODS.filter((g) => plan.needed[g]);
  const collecting = needs.some((g) => plan.incoming[g]);
  const state = queue?.paused ? 'Paused' : queue?.waiting ? 'Finishing current batch' :
    queue && fab && fab.limit !== null && fab.have >= fab.limit ? 'Stock limit reached' :
    queue && part && !part.on ? 'Fabricator off' :
    queue && fab && fab.changing ? 'Setting up' : queue && fab && fab.batch ? 'Making parts' :
    collecting ? 'Collecting' : queue ? 'Queued' : 'Parts and ingredients';
  const status = queue ? `${queue.made} batch${queue.made === 1 ? '' : 'es'} finished` : jobs ? `${jobs} batch${jobs === 1 ? '' : 'es'} needed` : '';
  const recipe = fab && fab.good ? GOOD_INFO[fab.good].name : '';
  const info = machine && part && helper ? `${MODULES[part.type].name} · ${esc(helper.name)}${recipe ? ' · ' + recipe : ''}` : '';
  const tier = Math.max(0, ...FABRICATED.filter((g) => plan.batches[g]).map((g) => RECIPES[g].tier));
  const later = machine && tier > machine.tier ? `<small>This queue makes the lower-tier parts. A Fabricator ${tier === 3 ? 'III' : 'II'} is needed to finish.</small>` : '';
  const action = (key: string, title: string, style = '') => button('partsQueue:' + key + ':' + machine!.module, title, undefined, style);
  const options = queue
    ? `<small>${info}</small><div class="actions">${queue.paused ? action('resume', 'Resume queue', 'go') : action('pause', 'Pause queue')}${action('cancel', 'Cancel queue', 'danger')}</div>`
    : jobs && machine
      ? `<small>${info}</small>${action('start', 'Queue missing parts', 'go')}<small>Uses this fabricator only. Its recipe and limit resume afterward. No purchases.</small>`
      : jobs ? '<small>No suitable fabricator in range. Check tier, power and access.</small>' : '';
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
    <div class="row"><b>${state}</b><small>${status}</small></div>${options}${later}
    <details data-key="parts-balance"><summary>Materials · ${needs.length} goods</summary>
    <small>Includes ingredients for the remaining batches. Missing shows what still needs to be made or brought into range.</small>${rows}</details></div>`;
}

export function sharingControl(ship: OwnShipView) {
  return `<button class="row" data-do="shareMaterials" aria-pressed="${!ship.privateStock}"><span>Share spare materials</span><b>${ship.privateStock ? 'Off' : 'On'}</b></button>
    <small>Allow your other ships to collect spare stock in bot range.</small>`;
}
