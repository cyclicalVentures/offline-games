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
    put('storage', -3, 1),
    put('reactor', 1, -1),
    put('plating', 0, 1),
    put('plating', 0, -1),
    put('wedge', 1, 1),
  ],
};
