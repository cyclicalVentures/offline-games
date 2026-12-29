import { GOOD_INFO, type AutomationEndpoint, type CompletedTransfer, type Good, type View } from '../shared';
import { button, esc } from './icons';
import { canRepeatRoute } from './repeat-route';
import { stationName } from './station';

const end = (e: AutomationEndpoint): number | 'depot' => 'ship' in e ? e.ship : 'depot';
const label = (v: View, e: AutomationEndpoint) =>
  'ship' in e ? esc(v.ships[e.ship]?.name ?? 'Lost ship') : stationName(v, e.station);

/** Work from one actual receipt. A new active load is never a delivery receipt. */
export function completed(v: View, ship: number, id?: number, wanted?: Good) {
  if (v.practice) return;
  const history = v.me.completedTransfers ?? [];
  for (let i = history.length - 1; i >= 0; i--) {
    const t = history[i];
    if (id !== undefined && t.id !== id) continue;
    const from = end(t.from), to = end(t.to);
    if (from !== ship && to !== ship) continue;
    if ([from, to].some(s => s !== 'depot' && !v.ships[s]?.own)) continue;
    const other = from === ship ? t.to : t.from;
    const station = 'station' in other ? other.station : undefined;
    if (station !== undefined && (!v.map.stations[station] || v.map.stations[station].colony)) continue;
    const good = wanted ?? Object.keys(t.goods)[0] as Good;
    const qty = t.goods[good];
    if (!qty) continue;
    if (Object.values(v.me.transfers).some(active =>
      active.from === from && active.to === to && (station === undefined || active.station === station) &&
      (active.manifest?.[good] || active.left[good] || active.carried[good]))) return;
    return { t, good, qty, peer: end(other), station, receive: to === ship };
  }
}

export function deliveredRow(v: View, t: CompletedTransfer, good: Good) {
  const route = label(v, t.from) + ' → ' + label(v, t.to);
  return `<div class="haul-complete" data-key="receipt-${t.id}">
    ${button('repeatHaul:' + t.id + ':' + good, 'Repeat…', undefined, 'repeat-haul')}
    <span><b>${t.goods[good]} ${GOOD_INFO[good].name} delivered</b><small>${route}</small></span>
    ${canRepeatRoute(v, t, good) ? button('repeatRoute:' + t.id + ':' + good, 'Automate route', 'automation', '', false, true) : ''}
  </div>`;
}
