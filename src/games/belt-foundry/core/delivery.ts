import { exchanges, type Command, type RejectCode } from '../shared';
import { bag, indexOf, kindsIn, total } from './bag';
import { atStation, freeAtDepot, reservedFor, type Reserved } from './building';
import { claimsFor, freeIn, queued, reserveRoom, stationBy, unloadStores, type Claims } from './claims';
import { hullOf } from './hull';
import { freeSpace, placeOrder, reportUnfilled } from './market';
import { useDepotParcels } from './parcels';
import type { Answer } from './orders';
import { MAX_TRANSFERS } from './rules';
import type { Corp, Hull, State, Transfer } from './state';

/** Only accessible storage. Leave gun magazines, machine inputs, meals and unfinished work alone. */
export function availableCargo(corp: Corp, hull: Hull, claims: Claims, saved: Reserved) {
  const waiting = queued(corp, claims, hull.id);
  const held = saved.get(hull.id);
  const stores = unloadStores(hull);
  return waiting.map((n, g) => Math.max(0,
    stores.reduce((sum, part) => sum + freeIn(claims, part, g), 0) - n - (held?.[g] ?? 0)));
}

/** Existing goods only. The host rechecks the depot named on the sheet, even if a different one is in reach. */
export function pickup(state: State, corp: Corp, c: Extract<Command, { type: 'pickup' }>): Answer {
  const { ship, station, qty } = c;
  const hull = hullOf(state, ship);
  const good = indexOf[c.good];
  if (station >= exchanges(state.world)) return { ok: false, code: 'noTarget' };
  if (good >= kindsIn(state)) return { ok: false, code: 'notInMode' };
  if (!hull || hull.owner !== corp.seat) return { ok: false, code: 'noShip' };
  if (!corp.bots.some((b) => b.home === ship)) return { ok: false, code: 'noBots' };
  if (stationBy(state, hull) !== station) return { ok: false, code: 'outOfRange' };
  if (corp.transfers.length >= MAX_TRANSFERS) return { ok: false, code: 'tooManyTransfers' };
  const claims = claimsFor(state, corp);
  const here = freeAtDepot(state, corp, claims, station, good) - queued(corp, claims, 'depot', station)[good];
  if (here < qty) return { ok: false, code: 'noGoods' };
  if (here - (reservedFor(state, corp, claims).get(atStation(station))?.[good] ?? 0) < qty) return { ok: false, code: 'reserved' };
  const id = corp.nextTransfer;
  if (!reserveRoom(claims, hull, id, good, qty)) return { ok: false, code: 'noStorage' };
  corp.nextTransfer++;
  const parcels = useDepotParcels(corp, station, good, qty);
  corp.transfers.push({ id, station, from: 'depot', to: ship, left: bag({ [c.good]: qty }), moved: 0, pickup: true,
    ...(parcels.length && { parcels }) });
  return { ok: true, made: { type: 'transfer', transfer: id } };
}

/** All selections belong to a single host command. Check every source and the shared capacity before changing anything. */
export function unload(state: State, corp: Corp, c: Extract<Command, { type: 'unload' | 'sellCargo' }>): Answer {
  const no = (code: RejectCode): Answer => ({ ok: false, code });
  const { station } = c;
  if (station >= exchanges(state.world)) return no('noTarget');
  const loads = c.type === 'sellCargo' ? [{ ship: c.ship, goods: { [c.good]: c.aboard } }] : c.loads;
  if (corp.transfers.length + loads.length > MAX_TRANSFERS) return no('tooManyTransfers');
  const claims = claimsFor(state, corp);
  const saved = reservedFor(state, corp, claims);
  const first = corp.nextTransfer;
  const pending: Transfer[] = [];
  let space = freeSpace(state, corp.seat);
  for (const { ship, goods } of loads) {
    const hull = hullOf(state, ship);
    if (!hull || hull.owner !== corp.seat) return no('noShip');
    if (stationBy(state, hull) !== station) return no('outOfRange');
    if (!corp.bots.some((b) => b.home === ship)) return no('noBots');
    const left = bag(goods);
    if (left.slice(kindsIn(state)).some(Boolean)) return no('notInMode');
    const free = availableCargo(corp, hull, claims, saved);
    if (left.some((n, g) => n > free[g])) return no('noCargo');
    space -= total(left);
    if (space < 0) return no('depotFull');
    pending.push({ id: first + pending.length, from: ship, to: 'depot', station, left, moved: 0, unload: true });
  }
  if (c.type === 'sellCargo') {
    const { qty, limit, stop } = c;
    const good = indexOf[c.good];
    const ready = qty - c.aboard;
    const free = freeAtDepot(state, corp, claims, station, good) - queued(corp, claims, 'depot', station)[good];
    if (ready && ready > free) return no('noGoods');
    if (ready && ready > free - (saved.get(atStation(station))?.[good] ?? 0)) return no('reserved');
    state.accounts[corp.seat].held[station][good] += ready;
    pending[0].sale = { good, ready, qty, limit, stop };
  }
  corp.transfers.push(...pending);
  corp.nextTransfer += pending.length;
  return { ok: true, made: { type: 'transfer', transfer: first } };
}

/** Unwind only the staged units. Any bot still carrying finishes an ordinary transfer. */
export function releaseSale(state: State, corp: Corp, t: Transfer) {
  if (t.sale) state.accounts[corp.seat].held[t.station!][t.sale.good] -= t.sale.ready + t.moved;
}

/** Run in the delivery tick, before assigning new work. No bid, trade priority or order id is saved in advance. */
export function sellDelivered(state: State, corp: Corp) {
  for (const t of corp.transfers) {
    if (!t.sale || t.moved + t.sale.ready !== t.sale.qty) continue;
    const { good, limit, stop, qty } = t.sale;
    const station = t.station!;
    // Swap the staging hold for normal exchange escrow synchronously. If the order book is full,
    // keep the same cancellable intent and try again when a slot opens.
    releaseSale(state, corp, t);
    const placed = placeOrder(state, corp.seat, {
      kind: stop === null ? (limit === null ? 'market' : 'limit') : (limit === null ? 'stop' : 'stopLimit'),
      side: 'sell', station, good, qty, limit, stop, maxSpend: null,
    });
    if (placed.ok) {
      corp.transfers = corp.transfers.filter((one) => one !== t);
      reportUnfilled(state, placed.order);
    } else state.accounts[corp.seat].held[station][good] += qty;
  }
}
