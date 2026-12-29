import type { View } from '../shared';

/** The current ship projection and the private hit notice are the two sources
 * of identity. A contact track or a projectile is never a substitute. */
export function company(v: View, owner?: number) {
  if (owner === undefined || owner < 0) return;
  return v.corps[owner]?.name || (owner === v.pirateSeat || (v.colony && !v.corps[owner]) ? 'Pirates' : undefined);
}

export function visibleName(v: View, id: number) {
  const ship = v.ships[id];
  if (!ship) return;
  const owner = ship.own ? 'You' : company(v, ship.owner);
  return owner ? owner + ' · ' + ship.name : ship.name;
}
