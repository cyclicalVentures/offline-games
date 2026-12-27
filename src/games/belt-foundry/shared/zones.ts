import type { Cell } from './layout';
import { distance } from './math';
import { MODULES, type ModuleDef, type ModuleType } from './modules';
import type { MapView } from './view';

/**
 * True around every station and around everybody's start. Nobody can fight into
 * such a zone or out of one. A ship counts as inside when its middle is.
 */
export const isProtected = ({ stations, zones }: Pick<MapView, 'stations' | 'zones'>, { x, y }: Cell) =>
  stations.some((s) => distance(x, y, s.x, s.y) <= s.safe) ||
  Object.values(zones).some((z) => distance(x, y, z.x, z.y) <= z.radius);

/** How many of the stations are exchanges. They are the first ones. In a colony match the last station is the colony. */
export const exchanges = ({ stations }: Pick<MapView, 'stations'>) => stations.filter((s) => !s.colony).length;

/** The station closest to a place. */
export const nearestStation = ({ stations }: Pick<MapView, 'stations'>, { x, y }: Cell) =>
  stations.reduce((a, b) => (distance(x, y, b.x, b.y) < distance(x, y, a.x, a.y) ? b : a));

/**
 * How far a ship sees by one of its modules: while that works, while it is only whole and switched on,
 * or not at all. The best of them counts, and `BARE_SIGHT` is the least.
 */
export const sightBy = (type: ModuleType, works: boolean, whole: boolean): number => {
  const { sight = 0, idleSight = 0 }: ModuleDef = MODULES[type];
  return works ? sight : whole ? idleSight : 0;
};
