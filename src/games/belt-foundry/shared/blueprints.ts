import type { Blueprint, Placed } from './layout';
import type { ModuleType } from './modules';
import type { Rot } from './units';

const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
const walk = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

/**
 * Everyone starts with this ship. Its two airlocks are on opposite sides, so it
 * can build a new hull on one while robots fetch parts from the depot by the other.
 */
export const STARTER: Blueprint = {
  name: 'Prospector',
  modules: [
    ...walk(1, 1, 6),
    put('corridor', 5, 2),
    put('airlock', 5, 3, 1),
    put('thruster', 0, 1, 2),
    put('smallHold', 1, 0),
    put('smallHold', 3, 0),
    put('airlock', 5, 0, 3),
    put('cabin', 6, 0),
    put('reactor', 1, 2),
    put('quarters', 3, 2),
    put('miner', 7, 1),
  ],
};
