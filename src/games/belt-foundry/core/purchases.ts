import { GOODS, exchanges, type Command, type PurchaseView, type RejectCode, type View } from '../shared';
import { bag } from './bag';
import { bestStore, claimsFor, reserveUpTo, stationBy, type Claims } from './claims';
import { hullOf, partOf, sound } from './hull';
import { atExchange, Materials } from './materials';
import { carriedIn, halt } from './moves';
import { opens, roomFor } from './store';
import type { Answer } from './orders';
import { amount, landed, returnParcels, takeParcels } from './parcels';
import { oldQueueFull, staffedDepot } from './transfer-history';
import type { Corp, Hull, Parcel, Purchase, State, Transfer } from './state';

const reachable = (state: State, hull: Hull, station: number) =>
  stationBy(state, hull) === station && atExchange(state, hull, station);

/** The seat's last projection can precede a flight, job, reassignment or
 * loading tick. Reject stale shortcuts before replacing a route or pausing
 * automation. Checking a receipt never claims, moves or buys any goods. */
export function pickupFlightProblem(state: State, corp: Corp, hull: Hull, order: number, station: number): RejectCode | null {
  const p = corp.purchases?.find(p => p.order === order);
  if (!p || p.ship !== hull.id || p.station !== station || !p.paid || !p.parcels.some(l => l.qty > 0))
    return 'nothingToDo';
  if (stationBy(state, hull) === station) return 'nothingToDo';
  if (hull.route.length || hull.combat?.attack || hull.rescue !== undefined ||
      hull.automation?.jobs.some(j => j.plan.kind !== 'industry' && !j.paused)) return 'moving';
  if (!corp.bots.some(b => b.home === hull.id)) return 'noBots';
  const claims = claimsFor(state, corp);
  if (corp.transfers.some(t => (t.from === hull.id || t.to === hull.id) &&
      (claims.fetching.has(t.id) || claims.carried.has(t.id)))) return 'moving';
  return bestStore(hull, claims, p.good, carriedIn(hull, undefined, 'bot', state)) ? null : 'noStorage';
}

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
      if (t.parcels) delete bot.act;
    }
  }
}

/** One deterministic allocation for the review, redirection and collection.
 * Free depot quantities already exclude bids for sale, outbound trips and
 * launch reservations. A client cannot substitute another free receipt. */
function availableParcels(state: State, corp: Corp, claims: Claims) {
  const available = new Map<Parcel, number>();
  const materials = new Materials(state, corp, claims);
  const free = state.world.stations.map(() => new Map<number, number>());
  for (const p of corp.purchases ?? []) {
    const here = free[p.station];
    for (const lot of landed(p)) {
      if (p.ship !== null) {
        available.set(lot, lot.qty);
        continue;
      }
      const left = here.get(p.good) ?? materials.depot(p.station, p.good);
      const qty = Math.min(left, lot.qty);
      here.set(p.good, left - qty);
      available.set(lot, qty);
    }
  }
  return available;
}

export function routePurchase(state: State, corp: Corp, order: number, ship: number | null): Answer {
  const p = corp.purchases?.find((p) => p.order === order);
  if (!p) return { ok: false, code: 'noOrder' };
  if (ship !== null && hullOf(state, ship)?.owner !== corp.seat) return { ok: false, code: 'noShip' };
  if (p.ship === ship) return { ok: false, code: 'nothingToDo' };
  // Restoring a stopped pickup cannot claim units sold or committed since.
  if (p.ship === null) {
    const available = availableParcels(state, corp, claimsFor(state, corp));
    if (landed(p).some((lot) => available.get(lot) !== lot.qty)) return { ok: false, code: 'noGoods' };
  }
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
  if (!staffedDepot(state, corp, c.station) && !corp.bots.some((b) => b.home === c.ship)) return { ok: false, code: 'noBots' };
  if (oldQueueFull(corp, c.lines.length)) return { ok: false, code: 'tooManyTransfers' };
  const claims = claimsFor(state, corp);
  const available = availableParcels(state, corp, claims);
  const pending = new Map<Parcel, Transfer>();
  for (const line of c.lines) {
    const p = corp.purchases?.find((p) => p.order === line.order);
    const lot = p && landed(p).find((l) => l.fill === line.fill && l.trip === line.trip);
    if (!p || p.station !== c.station || !lot || line.qty > (available.get(lot) ?? 0) || pending.has(lot))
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

/** A refit, filter change or loss can invalidate slots after assignment.
 * Validate both the unassigned balance and the exact room each bot expects. */
function stillFits(state: State, corp: Corp, hull: Hull, t: Transfer, claims: Claims) {
  const g = t.left.findIndex((n) => n > 0);
  if (g < 0) return true;
  let held = claims.fetching.get(t.id)?.[g] ?? 0;
  for (const stock of claims.loads?.get(t.id)?.values() ?? []) held += stock[g];
  if (held < t.left[g]) return false;
  const accessible = carriedIn(hull, state.world.stations[t.station!]);
  for (const { job, n } of corp.bots) {
    if (job?.transfer !== t.id || n || !('part' in job.to)) continue;
    const part = partOf(hull, job.to.part);
    if (!part?.store || part.leaving || !sound(part) || !opens(part) || !accessible(part)) return false;
    const incoming = [...claims.into.get(part.id)!];
    incoming[g] -= job.n;
    if (roomFor(part, g, incoming) < job.n) return false;
  }
  return true;
}

/** Only the server dispatches. No bids, flight commands, inventory credits
 * or client timers. Unlanded buys occupy their existing exchange space only. */
export function runPurchases(state: State, corp: Corp) {
  if (!corp.purchases?.length) return;
  let claims: Claims | undefined;
  for (const t of corp.transfers) {
    if (!t.parcels || t.to === 'depot' || !t.left.some(Boolean)) continue;
    const hull = hullOf(state, t.to);
    const check = !(state.tick % 5) || corp.bots.some((b) =>
      b.job?.transfer === t.id && b.job.step === 'loading' && b.due <= state.tick);
    if (!hull || hull.owner !== corp.seat || !reachable(state, hull, t.station!) ||
      (!staffedDepot(state, corp, t.station) && !corp.bots.some((b) => b.home === t.to)) || (check && !stillFits(state, corp, hull, t, claims ??= claimsFor(state, corp)))) {
      stopTransfer(state, corp, t);
      claims = undefined;
    }
  }
  for (const p of corp.purchases) {
    if (p.ship !== null && (p.open || p.delivered < p.paid) && hullOf(state, p.ship)?.owner !== corp.seat) {
      p.ship = null;
      p.lost = true;
      claims = undefined;
    }
  }
  if (state.tick % 5) return;
  for (const p of corp.purchases) {
    if (oldQueueFull(corp)) break;
    if (p.ship === null || corp.transfers.some((t) => t.automatic === p.order)) continue;
    const lots = landed(p);
    if (!lots.length) continue;
    const hull = hullOf(state, p.ship)!;
    if (!reachable(state, hull, p.station) || (!staffedDepot(state, corp, p.station) && !corp.bots.some((b) => b.home === hull.id))) continue;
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
  const remaining = availableParcels(state, corp, claims);
  for (const p of corp.purchases) {
    const { order, station, ship, paid, delivered } = p;
    const transit = p.parcels.filter((l) => l.due !== undefined);
    const ready = landed(p);
    const busy = loading.get(order) ?? 0;
    const hull = ship === null ? undefined : hullOf(state, ship);
    const status: PurchaseView['status'] = busy ? 'Loading' : p.lost && (ready.length || transit.length || p.open) ? 'Ship lost' :
      ready.length ? ship === null ? 'Ready for pickup' :
        !hull || !reachable(state, hull, station) ? 'Waiting for range' :
        !staffedDepot(state, corp, station) && !corp.bots.some((b) => b.home === ship) ? 'Waiting for bots' :
        !bestStore(hull, claims, p.good, carriedIn(hull, state.world.stations[station]))
          ? 'Waiting for space' : 'Ready for pickup' :
      transit.length ? 'In transit' : p.open ? 'Waiting for fill' : paid && delivered === paid ? 'Complete' : 'Released';
    const available = ready.flatMap((lot) => {
      const qty = remaining.get(lot)!;
      return qty ? [{ fill: lot.fill, trip: lot.trip, qty }] : [];
    });
    view[order] = { good: GOODS[p.good], station, ship, paid, delivered, loading: busy, status, available,
      transit: amount(transit), ...(transit.length && { due: Math.min(...transit.map((l) => l.due!)) }),
      ...(p.lost && { lost: true }) };
  }
  return view;
}
