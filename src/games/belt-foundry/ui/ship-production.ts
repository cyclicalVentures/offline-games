import { GOOD_INFO, type View, type ProductionView, type Recipe } from '../shared';
import { button, esc } from './icons';
import { pick } from './picker';
import { shortageActions } from './shortages';
import { stepper } from './widgets';

export const reasons: Record<ProductionView['status'], string> = {
  done: 'Complete', paused: 'Paused', stocked: 'Stock target met', building: 'Construction first',
  setup: 'Changing recipe', working: 'Producing', hauling: 'Fetching inputs', waiting: 'Waiting for a fabricator',
  tier: 'Needs a compatible fabricator', manual: 'Enable ship orders on a fabricator', off: 'Fabricator off or damaged',
  route: 'No crew route', power: 'Waiting for power', crew: 'Waiting for crew', storage: 'Needs storage space',
  inputs: 'Waiting for materials',
};

export const openOrder = (o: ProductionView) => o.kind !== 'make' || o.status !== 'done';
export const orderTitle = (o: ProductionView) => (o.kind === 'make' ? 'Make ' : 'Maintain ') + GOOD_INFO[o.good].name;

export function orderLabel(o: ProductionView) {
  const progress = o.kind === 'make' ? o.made + '/' + o.qty + ' made' : o.aboard + '/' + o.qty + ' aboard';
  return progress + ' · ' + reasons[o.status];
}

export function productionControls(v: View, id: number, recipe: Recipe, qty: number, busy: boolean) {
  const ship = v.ships[id];
  if (!ship?.own) return '';
  const ships = Object.entries(v.ships).flatMap(([value, h]) => h.own ? [{ value, label: h.name }] : []);
  const order = ship.production?.find(o => o.good === recipe.good && openOrder(o));
  const rooms = Object.entries(ship.modules).filter(([, m]) => !m.leaving && m.fab && m.fab.tier >= recipe.tier);
  const selector = ships.length > 1 ? pick('rateShip', 'Production ship', ships, String(id)) : `<b class="cut">${esc(ship.name)}</b>`;
  if (!rooms.length && !order)
    return `<div class="ship-work"><div class="row">${selector}<small>Needs Fabricator ${'I'.repeat(recipe.tier)}${recipe.tier < 3 ? ' or higher' : ''}</small></div></div>`;
  const room = rooms.find(([, m]) => m.fab!.auto && m.on) ?? rooms[0];
  const needsRoom = room && (!room[1].fab!.auto || !room[1].on);
  const inspect = needsRoom ? button('rateRoom:' + room[0], 'Open fabricator') : '';
  const title = `<div class="row">${selector}<small>Batch of ${recipe.output}</small></div>`;
  if (order) {
    if (order.job !== undefined) return `<section class="ship-work">${title}
      <div class="row">${button('automation:' + order.job, 'Manage job', 'automation')}<span>${orderLabel(order)}</span></div></section>`;
    const { paused, machines, id: orderId } = order;
    const active = machines.map(m => ship.modules[m]?.fab?.good).filter(g => !!g);
    const making = [...new Set(active)].map(g => GOOD_INFO[g].name).join(', ');
    return `<section class="ship-work" data-key="work-${orderId}">${title}
      <div class="row"><b class="mint">${order.kind === 'make' ? 'Make' : 'Maintain'} ${order.qty}</b>
        <span>${orderLabel(order)}</span></div>
      ${making ? `<small>${active.length} assigned · ${esc(making)}</small>` : ''}
      ${shortageActions(v, id, 'p' + orderId)}
      <div class="work-actions">${button('work:' + (paused ? 'resume' : 'pause') + ':' + orderId, paused ? 'Resume' : 'Pause', undefined, '', busy)}
      ${button('work:cancel:' + orderId, 'Cancel', undefined, '', busy)}${inspect}</div></section>`;
  }
  return `<section class="ship-work" data-key="produce-${recipe.good}">${title}
    <div class="work-actions">${stepper('craft', 'Units to make or maintain', qty, 1, 100000)}
      ${button('produce:make', 'Make', undefined, 'go', busy)}
      ${button('produce:maintain', 'Maintain', undefined, '', busy)}</div>
    <small>Make adds units. Maintain refills to a target. Whole batches only. One basic order runs without a Core.</small>
    ${needsRoom ? `<div class="row"><small>${room[1].fab!.auto ? reasons.off : reasons.manual}</small>${inspect}</div>` : ''}
  </section>`;
}
