import type { RejectCode } from './receipts';
import type { ModuleId, ShipId } from './units';
import type { View } from './view';
import { isProtected } from './zones';

/** Modules a player can pick on a rival ship in sight. */
export function targetsOn({ ships }: Pick<View, 'ships'>, target: ShipId): ModuleId[] {
  const ship = ships[target];
  return !ship || ship.own ? [] : Object.keys(ship.modules).map(Number);
}

/**
 * Why nobody can order an attack on this module right now, or null. For
 * greying things out before a tap. The host checks all of it again.
 */
export function aimProblem(
  view: Pick<View, 'ships' | 'map' | 'corps'>,
  target: ShipId,
  module: ModuleId,
): RejectCode | null {
  const ship = view.ships[target];
  if (!ship) return 'noTarget';
  if (ship.own) return 'ownShip';
  if (isProtected(view.map, ship)) return 'protected';
  // Pirates are no company, and nobody has a truce with them.
  if ((view.corps[ship.owner]?.truce ?? null) !== null) return 'truce';
  return targetsOn(view, target).includes(module) ? null : 'noModule';
}
