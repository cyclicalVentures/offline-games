import {
  MAX_AUTOMATION_JOBS, freeAt, goodsIn, stockAboard,
  type AutomationEndpoint, type CompletedTransfer, type Good, type View,
} from '../shared';
import { Automation } from './automation';
import { exchangesOf } from './station';

type Load = Pick<CompletedTransfer, 'from' | 'to' | 'goods'>;
const key = (e: AutomationEndpoint) => 'ship' in e ? 's' + e.ship : 'd' + e.station;
export function carriers(v: View, r: Load, good: Good) {
  const valid = (e: AutomationEndpoint) => {
    if ('station' in e) return !!exchangesOf(v)[e.station];
    const h = v.ships[e.ship];
    return h?.own && h.activity !== 'foundation';
  };
  if (v.result || !goodsIn(v.mode).includes(good) || !r.goods[good] || key(r.from) === key(r.to) ||
      !valid(r.from) || !valid(r.to)) return [];
  // The helm cannot target its own hull at either end of a freight run.
  return Object.entries(v.ships).flatMap(([id, h]) =>
    h.own && h.automation?.slots && h.automation.jobs.length < MAX_AUTOMATION_JOBS &&
      key(r.from) !== 's' + id && key(r.to) !== 's' + id && h.activity !== 'foundation' ? [+id] : []);
}

export function canRepeatRoute(v: View, r: CompletedTransfer, good: Good) {
  return carriers(v, r, good).length > 0;
}

/** Repeating a delivery still requires the owner's actual completed receipt. */
export function repeatRoute(v: View, id: number, good: Good, selected: number) {
  const r = v.me.completedTransfers?.find(t => t.id === id);
  if (!r) return;
  const options = carriers(v, r, good);
  const ship = options.includes(selected) ? selected : options[0];
  if (ship !== undefined) return freightDraft(v, r, good, ship);
}

/** Both entry points open the same editable review. Only Queue job sends a command. */
export function freightDraft(v: View, r: Load, good: Good, ship: number) {
  if (!carriers(v, r, good).includes(ship)) return;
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
