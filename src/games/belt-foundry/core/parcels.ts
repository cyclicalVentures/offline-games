import type { Corp, Parcel, Purchase } from './state';

/** These are labels on real goods, never balances to be added to inventory.
 * A label follows an actual fill through its trip, transfer and carrier. */
export function takeParcels(from: Parcel[], qty: number): Parcel[] {
  const result: Parcel[] = [];
  for (const lot of from) {
    if (!qty) break;
    const n = Math.min(qty, lot.qty);
    if (!n) continue;
    result.push({ ...lot, qty: n });
    lot.qty -= n;
    qty -= n;
  }
  return result;
}

export const landed = (p: Purchase) => p.parcels.filter((l) => l.due === undefined && l.qty);
export const amount = (lots: readonly Parcel[]) => lots.reduce((sum, l) => sum + l.qty, 0);

/** Only unassigned, depot-only stock can be sold, consumed or manually
 * collected by resource. Never use a later arrival as a replacement. */
export function useDepotParcels(corp: Corp | undefined, station: number, good: number, qty: number) {
  const labels: Parcel[] = [];
  for (const p of corp?.purchases ?? []) {
    if (!qty) break;
    if (p.ship !== null || p.station !== station || p.good !== good) continue;
    const taken = takeParcels(landed(p), qty);
    labels.push(...taken);
    qty -= amount(taken);
  }
  return labels;
}

/** Cancelling a transfer restores only the units that never left the exchange. */
export function returnParcels(corp: Corp, lots: Parcel[]) {
  for (const lot of lots) {
    if (!lot.qty) continue;
    const p = corp.purchases?.find((p) => p.order === lot.order);
    if (!p) continue;
    const stored = p.parcels.find((l) => l.fill === lot.fill && l.trip === lot.trip);
    if (stored) stored.qty += lot.qty;
    else p.parcels.push({ ...lot });
  }
}

export function delivered(corp: Corp, lots: Parcel[], n: number) {
  for (const lot of takeParcels(lots, n)) {
    const p = corp.purchases?.find((p) => p.order === lot.order);
    if (p) p.delivered += lot.qty;
  }
}
