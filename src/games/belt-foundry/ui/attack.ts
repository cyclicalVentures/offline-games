import { TICK_RATE, hasBotBay, type View } from '../shared';
import { esc, icon } from './icons';
import { company } from './identity';
import { DRAFT, begun, designs, freeName, newId, readDraft, sameRooms, writeDesign } from './designs';
import { Plan, renew } from './plan';

// A private notice can arrive before the next ship update or from an older host.
// New shots extend the warning even when the host has coalesced the notices.
const recent = (v: View, tick: number) => tick <= v.tick && v.tick - tick < 20 * TICK_RATE;

/** One stable warning across the map, editor, market and dialogs. */
export function attackWarning(v: View, names: ReadonlyMap<number, string>) {
  if (v.result) return '';
  const danger = new Set<number>();
  for (const [key, ship] of Object.entries(v.ships)) {
    if (ship.own && ship.attackedAt !== undefined && recent(v, ship.attackedAt)) danger.add(+key);
  }
  let loss: number | undefined;
  for (const { tick, code, ship } of Object.values(v.feed)) {
    if (ship === undefined || !recent(v, tick)) continue;
    if (code === 'attacked' && v.ships[ship]?.own) danger.add(ship);
    if (code === 'shipLost' && !v.ships[ship]) loss = ship;
  }
  // Keep the target still under a finger. Repeated hits change no live text.
  const id = [...danger].sort((a, b) => a - b)[0] ?? loss;
  if (id === undefined) return '';
  const name = v.ships[id]?.name ?? names.get(id) ?? 'Your ship';
  const hit = Object.values(v.feed).reverse().find(n => n.code === 'attacked' && n.ship === id && recent(v, n.tick));
  const attacker = company(v, hit?.seat);
  const extra = danger.size > 1 ? ' + ' + (danger.size - 1) : '';
  return icon('alert') + '<strong>' + (danger.size ? 'Under attack' + extra : 'Ship lost') + '</strong>' +
    '<span class="cut"><span class="threat-source">' + (attacker && danger.size ? esc(attacker) + ' → ' : '') + '</span>' + esc(name) + '</span>' +
    `<button data-do="dangerMap:${id}" aria-label="${danger.size ? 'Go to ship' : 'Show map'} · ${esc(name)}">${icon('next')}${danger.size ? 'Go to ship' : 'Show map'}</button>`;
}

/** A lost hull can no longer be selected to reopen its device drafts. Keep a
 * separate copy in My blueprints, including layouts that cannot be built yet.
 * Reconnects and the next Back tap must not create another identical copy. */
export function keepBlueprint(plan: Plan) {
  if (!plan.pieces.length) return;
  const saved = designs();
  const rooms = renew(plan.pieces);
  if (saved.some((d) => sameRooms(d.pieces, rooms))) return;
  // Work without a bay stays editable in the workshop even after its hull is gone.
  if (!hasBotBay(rooms)) {
    const drafts = begun();
    if (drafts.some((d) => sameRooms(d.pieces, rooms))) return;
    const id = newId();
    const draft = new Plan(DRAFT + id, -1, 'design', rooms);
    draft.name = freeName(plan.name, [...saved, ...drafts].map((d) => d.name));
    draft.save();
    if (!readDraft(id)) throw Error('Could not keep the unfinished draft.');
    return;
  }
  const name = freeName(plan.name, saved.map((d) => d.name));
  writeDesign({ id: newId(), name, pieces: rooms });
}

export function recoverDrafts(v: View, id: number, open?: Plan) {
  for (const kind of ['refit', 'ship', 'station'] as const) {
    const plan = open?.kind === kind ? open : new Plan(v, id, kind, []);
    if (plan.pieces.length) keepBlueprint(plan);
  }
}
