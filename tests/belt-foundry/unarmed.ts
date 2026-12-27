import type { Blueprint, ModuleType, Placed, Rot } from '../../src/games/belt-foundry/shared';

const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
const walk = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

/**
 * The first ship as it was up to 0.21.0: a 3 by 2 storage room, and no thruster that brakes. Ships like it are in saved matches.
 * They keep what they have, so they have to get about by turning.
 */
export const FIRST_SHIP: Blueprint = {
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
    put('corridor', 1, -1),
    put('beam', 1, -2),
    put('wedge', 2, 1),
    put('wedge', -6, -1, 2),
    put('wedge', -6, 1, 2),
  ],
};
/** The same before it had a beam: armor at the bow and nothing that shoots. Tests build their own on it. */
export const UNARMED: Blueprint = {
  name: FIRST_SHIP.name,
  modules: FIRST_SHIP.modules.map((m): Placed =>
    m.type === 'beam' ? { type: 'wedge', x: m.x, y: m.y, rot: 0 } : m.type === 'corridor' && m.x === 1 && m.y === -1 ? { ...m, type: 'plating' } : m,
  ),
};
