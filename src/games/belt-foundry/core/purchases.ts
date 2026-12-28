import { GOODS, exchanges, type Command, type PurchaseView, type View } from '../shared';
import { bag } from './bag';
import { claimsFor, reserveUpTo, stationBy, type Claims } from './claims';
import { hullOf } from './hull';
import { atExchange, Materials } from './materials';
import { halt } from './moves';
import type { Answer } from './orders';
import { amount, landed, returnParcels, takeParcels } from './parcels';
import { MAX_TRANSFERS } from './rules';
import type { Corp, Hull, Parcel, Purchase, State, Transfer } from './state';

const reachable = (state: State, hull: Hull, station: number) =>
  stationBy(state, hull) === station && atExchange(state, hull, station);

/** Stop uncollected loads. A carrier already on the way keeps the actual
 * parcel and destination even if the rest of this order changes ship. */
export function stopTransfer(state: State, corp: Corp, t: Transfer) {
  if (t.parcels) returnParcels(corp, t.parcels);
  corp.transfers = corp.transfers.filter((other) => other !== t);
  for (const bot of corp.bots) {
    if (bot.job?.transfer !== t.id) continue;
    if (bot.n) delete bot.job.transfer;
    else {
      bot.job = null;
      halt(state, bot);
      delete bot.act;
    }
  }
}

export function routePurchase(state: State, corp: Corp, order: number, ship: number | null): Answer {
  const p = corp.purchases?.find((p) => p.order === order);
  if (!p) return { ok: false, code: 'noOrder' };
  if (ship !== null && hullOf(state, ship)?.owner !== corp.seat) return { ok: false, code: 'noShip' };
  if (p.ship === ship) return { ok: false, code: 'nothingToDo' };
  // Restoring a stopped pickup cannot claim units sold or committed since.
  if (p.ship === null && amount(landed(p)) > new Materials(state, corp, claimsFor(state, corp)).depot(p.station, p.good))
    return { ok: false, code: 'noGoods' };
  for (const t of corp.transfers) if (t.automatic === order) stopTransfer(state, corp, t);
  p.ship = ship;
  delete p.lost;
  return { ok: true, made: null };
}

function transfer(id: number, p: Purchase, ship: number, parcels: Parcel[], automatic = false): Transfer {
  const left = bag();
  left[p.good] = amount(parcels);
  return { id, station: p.station, from: 'depot', to: ship, left, moved: 0, pickup: true, parcels,
    ...(automatic && { automatic: p.order }) };
}

/** A single checked request covers the selected fill and trip IDs only.
 * Simulate all room claims in selection order before changing any stock. */
export function collectPurchases(state: State, corp: Corp, c: Extract<Command, { type: 'collectPurchases' }>): Answer {
  const hull = hullOf(state, c.ship);
  if (!hull || hull.owner !== corp.seat) return { ok: false, code: 'noShip' };
  if (c.station >= exchanges(state.world)) return { ok: false, code: 'noTarget' };
  if (!reachable(state, hull, c.station)) return { ok: false, code: 'outOfRange' };
  if (!corp.bots.some((b) => b.home === c.ship)) return { ok: false, code: 'noBots' };
  if (corp.transfers.length + c.lines.length > MAX_TRANSFERS) return { ok: false, code: 'tooManyTransfers' };
  const claims = claimsFor(state, corp);
  const materials = new Materials(state, corp, claims);
  const used = bag();
  const pending = new Map<Parcel, Transfer>();
  for (const line of c.lines) {
    const p = corp.purchases?.find((p) => p.order === line.order);
    const lot = p && landed(p).find((l) => l.fill === line.fill && l.trip === line.trip);
    if (!p || p.station !== c.station || !lot || line.qty > lot.qty || pending.has(lot))
      return { ok: false, code: 'noGoods' };
    if (p.ship === null && (used[p.good] += line.qty) > materials.depot(c.station, p.good))
      return { ok: false, code: 'noGoods' };
    const id = corp.nextTransfer + pending.size;
    if (reserveUpTo(claims, hull, id, p.good, line.qty, state.world.stations[c.station]) !== line.qty)
      return { ok: false, code: 'noStorage' };
    pending.set(lot, transfer(id, p, hull.id, [{ ...line }]));
  }
  if (!pending.size) return { ok: false, code: 'nothingToDo' };
  const first = corp.nextTransfer;
  for (const [lot, t] of pending) {
    lot.qty -= t.parcels![0].qty;
    corp.transfers.push(t);
    corp.nextTransfer++;
  }
  return { ok: true, made: { type: 'transfer', transfer: first } };
}

/** Only the server dispatches. No bids, flight commands, inventory credits
 * or client timers. Unlanded buys occupy their existing exchange space only. */
export function runPurchases(state: State, corp: Corp) {
  if (!corp.purchases?.length) return;
  for (const p of corp.purchases) {
    if (p.ship === null) continue;
    const hull = hullOf(state, p.ship);
    const lost = !hull || hull.owner !== corp.seat;
    if (!lost && reachable(state, hull, p.station) && corp.bots.some((b) => b.home === hull.id)) continue;
    for (const t of corp.transfers) if (t.automatic === p.order) stopTransfer(state, corp, t);
    if (lost) {
      p.ship = null;
      p.lost = true;
    }
  }
  if (state.tick % 5) return;
  let claims: Claims | undefined;
  for (const p of corp.purchases) {
    if (corp.transfers.length >= MAX_TRANSFERS) break;
    if (p.ship === null || corp.transfers.some((t) => t.automatic === p.order)) continue;
    const lots = landed(p);
    if (!lots.length) continue;
    const hull = hullOf(state, p.ship)!;
    if (!reachable(state, hull, p.station) || !corp.bots.some((b) => b.home === hull.id)) continue;
    claims ??= claimsFor(state, corp);
    const n = reserveUpTo(claims, hull, corp.nextTransfer, p.good, amount(lots), state.world.stations[p.station]);
    if (!n) continue;
    corp.transfers.push(transfer(corp.nextTransfer++, p, hull.id, takeParcels(lots, n), true));
  }
  // History is bounded, but a slow freighter or a parked delivery must
  // survive eviction of its order from the recent-orders ring.
  const keep = new Set(state.accounts[corp.seat].closed.map((o) => o.id));
  for (const t of corp.transfers) for (const l of t.parcels ?? []) keep.add(l.order);
  for (const bot of corp.bots) for (const l of bot.job?.parcels ?? []) keep.add(l.order);
  corp.purchases = corp.purchases.filter((p) => {
    p.parcels = p.parcels.filter((lot) => lot.qty > 0);
    return p.open || !!p.parcels.length || (p.paid && keep.has(p.order));
  });
  if (!corp.purchases.length) delete corp.purchases;
}

export function purchasesView(state: State, corp: Corp, claims: Claims): View['me']['purchases'] {
  if (!corp.purchases?.length) return;
  const view: Record<number, PurchaseView> = {};
  const loading = new Map<number, number>();
  const add = (lot: Parcel) => loading.set(lot.order, (loading.get(lot.order) ?? 0) + lot.qty);
  for (const t of corp.transfers) t.parcels?.forEach(add);
  for (const bot of corp.bots) bot.job?.parcels?.forEach(add);
  const materials = new Materials(state, corp, claims);
  const free = state.world.stations.map((_, station) => bag().map((_, g) => materials.depot(station, g)));
  for (const p of corp.purchases) {
    const { order, station, ship, paid, delivered } = p;
    const transit = p.parcels.filter((l) => l.due !== undefined);
    const ready = landed(p);
    const busy = loading.get(order) ?? 0;
    const hull = ship === null ? undefined : hullOf(state, ship);
    const status: PurchaseView['status'] = busy ? 'Loading' : p.lost && (ready.length || transit.length || p.open) ? 'Ship lost' :
      ready.length ? ship === null ? 'Ready for pickup' :
        !hull || !reachable(state, hull, station) ? 'Waiting for range' :
        !corp.bots.some((b) => b.home === ship) ? 'Waiting for bots' :
        corp.transfers.length >= MAX_TRANSFERS ? 'Waiting for transfer slot' :
        !reserveUpTo(claimsFor(state, corp), hull, corp.nextTransfer, p.good, 1, state.world.stations[station])
          ? 'Waiting for space' : 'Ready for pickup' :
      transit.length ? 'In transit' : p.open ? 'Waiting for fill' : paid && delivered === paid ? 'Complete' : 'Released';
    const available = ready.flatMap((lot) => {
      const qty = ship === null ? Math.min(free[station][p.good], lot.qty) : lot.qty;
      if (ship === null) free[station][p.good] -= qty;
      return qty ? [{ fill: lot.fill, trip: lot.trip, qty }] : [];
    });
    view[order] = { good: GOODS[p.good], station, ship, paid, delivered, loading: busy, status, available,
      transit: amount(transit), ...(transit.length && { due: Math.min(...transit.map((l) => l.due!)) }),
      ...(p.lost && { lost: true }) };
  }
  return view;
}
