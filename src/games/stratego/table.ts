import { address } from '../../lobby/session';
import { BOMB, HIDDEN, owner, play, project, start, type Match, type Order, type Seat, type View } from './rules';

export type Phone = { id: string; client: string; name: string };
interface Table {
  id: string;
  peer: Phone;
  name: string;
}
export interface Host extends Table {
  role: 'host';
  state: Match;
}
export interface Guest extends Table {
  role: 'guest';
  view?: View;
  pending?: Request;
}
export type Save = Host | Guest;
export const newHost = (name: string, peer: Phone): Host =>
  ({ role: 'host', id: crypto.randomUUID(), name, peer, state: start() });

export function seatFor(table: Host, phone: Phone) {
  return table.peer.id === phone.id && table.peer.client === phone.client ? 1 : 'watch';
}

export type Request = { type: 'order'; match: string; revision: number; order: Order };
export function request(match: string, view: View, order: Order): Request {
  return { type: 'order', match, revision: view.revision, order };
}

// The channel, never the message, identifies the sender. The only remote
// player can act at most once per private revision, even across route changes.
export function accept(table: Host, phone: Phone, packet: unknown) {
  if (!packet || typeof packet !== 'object' || Object.keys(packet).length !== 4 || seatFor(table, phone) !== 1)
    return;
  const r = packet as Request;
  if (r.type !== 'order' || r.match !== table.id || r.revision !== table.state.ply + table.state.edits[1])
    return;
  return play(table.state, 1, r.order);
}

export function snapshot(table: Host, phone: Phone, receipt?: number) {
  return { type: 'view', match: table.id, view: project(table.state, seatFor(table, phone)), receipt };
}

// Reject malformed snapshots before saving or rendering them. A guest cannot
// import an authority record through the view channel.
function validView(v: View, seat: Seat) {
  if (!v || v.seat !== seat || !Number.isSafeInteger(v.revision) || v.revision < 0 ||
      !Number.isSafeInteger(v.ply) || v.ply < 0 || v.turn !== v.ply % 2 ||
      !Array.isArray(v.ready) || v.ready.length !== 2 || !v.ready.every((x) => typeof x === 'boolean') ||
      !Array.isArray(v.lost) || v.lost.length !== 2 ||
      !v.lost.every((a) => Array.isArray(a) && a.length <= 40 &&
        a.every((p) => Number.isInteger(p) && p > 0 && p <= BOMB)) ||
      !Array.isArray(v.legal) || (v.turn !== seat && v.legal.length) ||
      !v.legal.every((m) => m && Number.isInteger(m.from) && Number.isInteger(m.to))) return false;
  return Array.isArray(v.board) && v.board.length === 100 && v.board.every((p) =>
    Number.isInteger(p) && (!p || (owner(p) === seat ? Math.abs(p) <= BOMB : Math.abs(p) === HIDDEN)));
}

export function receiveView(guest: Guest, packet: ReturnType<typeof snapshot>): Guest | undefined {
  const v = packet.view;
  if (packet.type !== 'view' || packet.match !== guest.id || !v ||
      (v.seat !== 1 && v.seat !== 'watch') || !validView(v, v.seat) ||
      (guest.view && (guest.view.seat !== v.seat || guest.view.revision > v.revision ||
        guest.view.ply > v.ply || guest.view.ready.some((ready, i) => ready && !v.ready[i])))) return;
  const pending = guest.pending;
  return { ...guest, view: v, pending: pending && v.revision === pending.revision &&
    packet.receipt !== pending.revision ? pending : undefined };
}

export const prefix = 'offline-games.stratego.v1.';
export function key(save: Save) {
  return prefix + (save.role === 'host' ? 'host.' : 'guest.' + save.peer.id + '.') + save.id;
}
export function persist(save: Save, store = localStorage) {
  if (save.role === 'guest' && save.view?.seat !== 1) return;
  store.setItem(key(save), JSON.stringify({ save, updated: Date.now() }));
}

export function saves(store = localStorage): Save[] {
  const records: { save: Save; updated: number }[] = [];
  for (const k of Object.keys(store)) {
    if (!k.startsWith(prefix)) continue;
    try {
      const row = JSON.parse(store.getItem(k)!);
      const s: Save = row.save;
      if (!address(s.id) || key(s) !== k || typeof s.name !== 'string' ||
          typeof s.peer.name !== 'string' || typeof s.peer.client !== 'string' ||
          !/^[0-9a-f]{64}$/.test(s.peer.id)) continue;
      if (s.role === 'host' && validView(project(s.state, 0), 0) ||
          s.role === 'guest' && s.view && validView(s.view, 1)) records.push(row);
    } catch {
      // Keep other matches available when one local record is unreadable.
    }
  }
  return records.sort((a, b) => b.updated - a.updated).map((row) => row.save);
}
