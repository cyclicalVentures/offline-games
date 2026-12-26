import type { Cell } from './layout';
import { distance } from './math';
import { MODULES, type ModuleDef, type ModuleType } from './modules';
import type { MapView } from './view';

/**
 * True around the depot and around everybody's start. Nobody can fight into
 * such a zone or out of one. A ship counts as inside when its middle is.
 */
export const isProtected = ({ depot, zones }: Pick<MapView, 'depot' | 'zones'>, { x, y }: Cell) =>
  distance(x, y, depot.x, depot.y) <= depot.safe ||
  Object.values(zones).some((z) => distance(x, y, z.x, z.y) <= z.radius);

/**
 * How far a ship sees by one of its modules: while that works, while it is only whole and switched on,
 * or not at all. The best of them counts, and `BARE_SIGHT` is the least.
 */
export const sightBy = (type: ModuleType, works: boolean, whole: boolean): number => {
  const { sight = 0, idleSight = 0 }: ModuleDef = MODULES[type];
  return works ? sight : whole ? idleSight : 0;
};
