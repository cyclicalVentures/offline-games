import {
  MAX_AUTOMATION_JOBS, freeAt, goodsIn, stockAboard,
  type AutomationEndpoint, type Good, type Stock, type View,
} from '../shared';
import { Automation } from './automation';
import { exchangesOf } from './station';

// The owner's receipt is optional on older hosts. Never reconstruct a route
// from the toast, a partially moved transfer or the ship currently selected.
type Receipt = { id: number; from: AutomationEndpoint; to: AutomationEndpoint; goods: Stock };
const key = (e: AutomationEndpoint) => 'ship' in e ? 's' + e.ship : 'd' + e.station;
function carriers(v: View, r: Receipt, good: Good) {
  const valid = (e: AutomationEndpoint) => {
    if ('station' in e) return !!exchangesOf(v)[e.station];
    const h = v.ships[e.ship];
    return h?.own && h.activity !== 'foundation';
  };
  if (v.result || !goodsIn(v.mode).includes(good) || !r.goods[good] || key(r.from) === key(r.to) ||
      !valid(r.from) || !valid(r.to)) return [];
  // The helm cannot target its own hull at either end of a freight run.
  return Object.entries(v.ships).flatMap(([id, h]) =>
    h.own && h.automation?.powered && h.automation.jobs.length < MAX_AUTOMATION_JOBS &&
      key(r.from) !== 's' + id && key(r.to) !== 's' + id && h.activity !== 'foundation' ? [+id] : []);
}

export function canRepeatRoute(v: View, r: Receipt, good: Good) {
  return carriers(v, r, good).length > 0;
}

/** A setup draft, never an order. Only the existing Queue job action may send it. */
export function repeatRoute(v: View, id: number, good: Good, selected: number) {
  const r = (v.me as View['me'] & { completedTransfers?: Receipt[] }).completedTransfers?.find(t => t.id === id);
  if (!r) return;
  const options = carriers(v, r, good);
  const ship = options.includes(selected) ? selected : options[0];
  if (ship === undefined) return;
  const n = r.goods[good]!;
  const free = 'station' in r.from ? freeAt(v, r.from.station) : stockAboard(v, r.from.ship);
  const manager = new Automation(v, ship, 'freight');
  manager.pick('autoGood', good);
  manager.pick('autoFrom', key(r.from));
  manager.pick('autoTo', key(r.to));
  manager.input('autoMin', n);
  manager.input('autoReserve', Math.max(0, (free[good] ?? 0) - n));
  const carrier = v.ships[ship];
  if (!carrier?.own) return;
  manager.act(v, carrier, 'auto', 'details', '');
  return manager;
}

