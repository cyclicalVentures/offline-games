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
 * Free goods the bots of a ship can use for building right now: on board, on
 * your other ships within bot range, and in your depot account when it is near.
 */
export function stockInReach(view: View, ship: ShipId): Stock {
  const own = view.ships[ship];
  if (!own?.own) return {};
  const sum = stockAboard(view, ship);
  for (const other of own.near.ships) addStock(sum, stockAboard(view, other));
  if (own.near.depot) addStock(sum, less(view.me.depot.stock, view.me.depot.held));
  return sum;
}
/** Free goods you own anywhere: every ship and the depot. */
export function stockOwned(view: View): Stock {
  const sum = less(view.me.depot.stock, view.me.depot.held);
  for (const [id, ship] of Object.entries(view.ships)) if (ship.own) addStock(sum, stockAboard(view, Number(id)));
  return sum;
}

export interface Material {
  good: Good;
  needed: number;
  /** Bots of this ship can get to it now. */
  available: number;
  /** Everywhere. */
  owned: number;
  /** Needed but not available. */
  missing: number;
}
/** The one table every build screen shows for a bill of materials. */
export function materialsFor(view: View, ship: ShipId, bill: Stock): Material[] {
  const near = stockInReach(view, ship),
    all = stockOwned(view);
  return GOODS.filter((good) => bill[good]).map((good) => ({
    good,
    needed: bill[good]!,
    available: near[good] ?? 0,
    owned: all[good] ?? 0,
    missing: Math.max(0, bill[good]! - (near[good] ?? 0)),
  }));
}
