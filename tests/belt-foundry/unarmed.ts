import { STARTER, type Blueprint, type Placed } from '../../src/games/belt-foundry/shared';

/** The first ship as it was before it had a beam: armor at the bow and nothing that shoots. Tests build their own on it. */
export const UNARMED: Blueprint = {
  name: STARTER.name,
  modules: STARTER.modules.map((m): Placed =>
    m.type === 'beam' ? { type: 'wedge', x: m.x, y: m.y, rot: 0 } : m.type === 'corridor' && m.x === 1 && m.y === -1 ? { ...m, type: 'plating' } : m,
  ),
};
