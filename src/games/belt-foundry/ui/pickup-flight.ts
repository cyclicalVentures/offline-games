import { TICK_RATE, type Command, type OwnShipView, type PurchaseView, type View } from '../shared';
import { owned, ready, spaceFor } from './controls';
import { directSeconds } from './expedition/passage';
import { clock, esc } from './icons';
import { stationName } from './station';

type Flight = Extract<Command, { type: 'visitDepot' }>;

/** This shortcut is for a free helm. A normal manual waypoint would discard
 * the current route and pause even queued freight and mining jobs. */
function unavailable(v: View, p: PurchaseView, s: OwnShipView, fits: number) {
  if (s.near.station === p.station) return p.status.startsWith('Waiting') ? p.status : 'In range';
  if (s.automation?.jobs.some(j => j.plan.kind !== 'industry' && !j.paused))
    return 'Pause mining or freight in Automation first';
  if (s.route.length || s.life?.rescue !== undefined) return 'Route active · Wait or stop on map';
  if (Object.values(v.me.transfers).some(t => (t.from === p.ship || t.to === p.ship) && t.state === 'moving'))
    return 'Transfer in progress';
  if (!s.crew.bots) return 'No bots';
  if (!fits) return 'No space for this cargo';
  if (!ready(s) || s.activity === 'noCommand' || s.activity === 'noThrust') return 'Check command and thrusters';
  return '';
}

/** Only the owner projection has the paid lot. Its assignment can change
 * independently of the selected hull, ticket, last fill and transfer draft. */
export function pickupFlight(v: View, order: number) {
  const p = v.me.purchases?.[order];
  if (!p?.paid || v.result || v.practice) return;
  const { ship, station } = p;
  const s = ship === null ? undefined : v.ships[ship];
  const depot = stationName(v, station);
  const pending = p.transit + p.available.reduce((sum, l) => sum + l.qty, 0);
  if (!pending || p.status === 'Released' || p.status === 'Complete') return;
  const alternate = owned(v).some(h => h.id !== ship);
  if (ship === null || !s?.own) return { alternate, note: depot + (p.lost ? ' · Ship lost' : ' · Depot pickup') };
  const fits = spaceFor(s, p.good);
  const blocked = unavailable(v, p, s, fits);
  if (blocked) return { alternate, note: s.name + ' · ' + depot + ' · ' + blocked };
  const seconds = directSeconds(v, s, station);
  const eta = seconds === null ? 'ETA unavailable' : seconds ? 'Direct flight ≈ ' + clock(seconds) : 'Approach airlock';
  return {
    alternate, note: fits < pending ? fits + ' of ' + pending + ' fit' : '',
    action: 'flyPurchase:' + order + ':' + ship + '-' + station,
    label: 'Fly ' + s.name + ' to ' + depot, eta,
    command: { type: 'visitDepot', ship, station, queue: false, purchase: order } satisfies Flight,
  };
}

export function freightArrival(v: View, id: number) {
  const due = v.me.purchases?.[id]?.due;
  return due === undefined ? '' : 'Next freight in ' + clock(Math.max(0, Math.ceil((due - v.tick) / TICK_RATE)));
}

export function flightButton(f: ReturnType<typeof pickupFlight>, busy: boolean) {
  if (!f?.command) return '';
  return '<button type="button" class="go pickup-flight" data-do="' + f.action + '" ' +
    (busy ? 'disabled ' : '') + 'aria-label="' + esc(f.label) + '"><span>' + esc(f.label) +
    '</span><small>' + f.eta + '</small></button>';
}
