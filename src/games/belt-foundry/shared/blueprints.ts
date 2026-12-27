import type { Blueprint, Placed } from './layout';
import type { ModuleType } from './modules';
import type { Rot } from './units';

const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
const walk = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

/**
 * Everyone starts with this ship. It faces right: drill and a light beam in front, thrusters
 * behind and far apart, so that together they can turn it on the spot.
 */
export const STARTER: Blueprint = {
  name: 'Prospector',
  modules: [
    ...walk(0, -5, 1),
    ...[-2, -1, 1, 2].map((y) => put('corridor', -5, y)),
    put('thruster', -7, -2, 2),
    put('thruster', -7, 2, 2),
    put('quarters', -4, -2),
    put('command', -1, -2),
    put('reactor', -4, 1),
    put('storage', -2, 1),
    put('airlock', 1, 1, 1),
    put('drill', 2, -1),
    // A light beam beside the drill, and the corridor its bot comes by.
    put('corridor', 1, -1),
    put('beam', 1, -2),
    put('wedge', 2, 1),
    put('wedge', -6, -1, 2),
    put('wedge', -6, 1, 2),
  ],
};
/**
 * The same ship in a colony match, which has other storage rooms. The second one lies between the thrusters, so there is
 * room for what a first trip needs.
 */
export const COLONY_STARTER: Blueprint = {
  name: STARTER.name,
  modules: [
    ...STARTER.modules.filter((m) => m.type !== 'storage' && !(m.type === 'wedge' && m.x === -6 && m.y === -1)),
    put('smallStorage', -2, 1),
    put('corridor', 0, 1),
    put('smallStorage', -7, -1),
  ],
};
/**
 * Neutral factories. They work, but nobody thought about the ways. In this one ore comes in at one end, the machines stand
 * at the other, and the only reactor is beside the airlock.
 */
export const SMELTER: Blueprint = {
  name: 'Harrow Smelters',
  modules: [
    put('airlock', -15, 0, 2),
    ...walk(0, -14, 13),
    put('largeStorage', -14, -2),
    put('reactor', -14, 1, 2),
    put('quarters', -8, -2),
    put('command', -4, -2),
    put('fab1', 8, -2),
    put('fab1', 10, -2),
    put('fab1', 12, -2),
    put('thruster', 14, 0),
  ],
};
/** Everything goes all the way round a corner twice, and there is one storage room for six kinds of goods. */
export const COMPONENTS: Blueprint = {
  name: 'Lowell Components',
  modules: [
    put('airlock', -13, 0, 2),
    ...walk(0, -12, 6),
    ...[1, 2, 3, 4, 5, 6, 7].map((y) => put('corridor', 6, y)),
    ...walk(8, -6, 6),
    put('largeStorage', -12, -2),
    put('quarters', -2, -2),
    put('command', 3, -2),
    put('reactor', 7, 1),
    put('fab2', -6, 6),
    put('fab2', -2, 6),
    put('thruster', 7, 0),
  ],
};
/** The reactor stands at the wrong end, and trusses go to the storage room by the airlock and all the way back. */
export const POWERWORKS: Blueprint = {
  name: 'Vesper Power Works',
  modules: [
    put('airlock', -14, 0, 2),
    ...walk(0, -13, 12),
    put('largeStorage', -13, -2),
    put('reactor', -13, 1, 2),
    put('quarters', -7, -2),
    put('command', -3, -2),
    put('fab2', 5, -2),
    put('fab3', 10, -3),
    put('thruster', 13, 0),
  ],
};
/** The same ship without its drill, for the practice game. The player adds that first. */
export const PRACTICE_STARTER: Blueprint = {
  name: STARTER.name,
  modules: STARTER.modules.filter((m) => m.type !== 'drill'),
};
/** What the practice game has to shoot at. Nobody lives on it, and it has nothing to move or shoot with. It faces the player. */
export const PRACTICE_TARGET: Blueprint = {
  name: 'Practice target',
  modules: [
    ...walk(0, -3, 0),
    put('command', -2, -2),
    put('smallStorage', -2, 1),
    put('reactor', 1, -1),
    put('plating', 0, 1),
    put('plating', 0, -1),
    put('wedge', 1, 1),
  ],
};
