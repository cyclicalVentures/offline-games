import { GOODS, addStock, type Good, type Stock } from './goods';
import type { ShipId } from './units';
import type { View } from './view';

const less = (a: Stock, b: Stock) => {
  const left: Stock = {};
  for (const good of GOODS) if ((a[good] ?? 0) > (b[good] ?? 0)) left[good] = (a[good] ?? 0) - (b[good] ?? 0);
  return left;
};

/** Free goods in one ship's storage rooms. */
export function stockAboard(view: View, ship: ShipId): Stock {
  const own = view.ships[ship];
  return own?.own ? less(own.cargo.stock, own.cargo.held) : {};
}
/**
 * Where the parts for a ship come from right now: your other ships within bot range, and the station. Bots of the ships
 * beside it build a new one, so everything that those can get to counts there.
 */
export function suppliers(view: View, ship: ShipId): { ships: ShipId[]; stations: number[] } {
  const own = view.ships[ship];
  if (!own?.own) return { ships: [], stations: [] };
  const ships = new Set(own.near.ships);
  const stations = new Set([own.near.station]);
  if (own.activity === 'foundation')
    for (const [id, other] of Object.entries(view.ships)) {
      if (!other.own || other.activity === 'foundation' || !other.near.ships.includes(ship)) continue;
      ships.add(+id);
      for (const more of other.near.ships) ships.add(more);
      stations.add(other.near.station);
    }
  ships.delete(ship);
  return { ships: [...ships], stations: [...stations].filter((s) => s !== null) };
}
/** What freighters bring to a station and nobody can use yet. */
export function comingTo({ me }: Pick<View, 'me'>, station: number): Stock {
  const sum: Stock = {};
  for (const { good, qty, to, ready } of Object.values(me.freight ?? {})) if (to === station && !ready) sum[good] = (sum[good] ?? 0) + qty;
  return sum;
}
/** Your goods at a station that no order and no bot has been promised. */
export function freeAt({ me }: Pick<View, 'me'>, station: number): Stock {
  const { stock, held } = me.depot.stations[station];
  return less(stock, held);
}
/**
 * Free goods that bots can use to build on a ship right now: on board, on
 * your other ships within bot range, and in your account at the station when it is near.
 */
export function stockInReach(view: View, ship: ShipId): Stock {
  const sum = stockAboard(view, ship);
  const { ships, stations } = suppliers(view, ship);
  for (const other of ships) addStock(sum, stockAboard(view, other));
  for (const station of stations) addStock(sum, freeAt(view, station));
  return sum;
}
export interface Material {
  good: Good;
  needed: number;
  /** The part of `owned` that bots of this ship can get to right now. */
  available: number;
  /** Everywhere, see `View.me.owned`. */
  owned: number;
  /** Needed minus owned. This much has to be mined, made or bought. */
  missing: number;
  /** Needed and owned, but out of reach. This much only has to be brought here. */
  bring: number;
}
/**
 * The one table every build screen shows for a bill of materials. Needing 8 with
 * 3 available and 6 owned means 2 missing, and 3 to bring from somewhere else.
 */
export const materialsFor = (view: View, ship: ShipId, bill: Stock) =>
  materials(bill, stockInReach(view, ship), view.me.owned);
/** The same table for any goods in reach and any goods owned. */
export function materials(bill: Stock, near: Stock, all: Stock): Material[] {
  return GOODS.filter((good) => bill[good]).map((good) => {
    const needed = bill[good]!;
    const available = Math.max(0, near[good] ?? 0);
    // Goods in reach are always owned as well.
    const owned = Math.max(available, all[good] ?? 0);
    const missing = Math.max(0, needed - owned);
    return { good, needed, available, owned, missing, bring: Math.max(0, needed - available) - missing };
  });
}
