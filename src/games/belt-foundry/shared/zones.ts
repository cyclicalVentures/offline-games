import type { Cell } from './layout';
import { distance } from './math';
import type { MapView } from './view';

/**
 * True around the depot and around everybody's start. Nobody can fight into
 * such a zone or out of one. A ship counts as inside when its middle is.
 */
export const isProtected = ({ depot, zones }: Pick<MapView, 'depot' | 'zones'>, { x, y }: Cell) =>
  distance(x, y, depot.x, depot.y) <= depot.safe ||
  Object.values(zones).some((z) => distance(x, y, z.x, z.y) <= z.radius);
