import type { Blueprint, Placed } from './layout';

/** Reserved for the solo Colony lesson. The practice flag, never the seed alone, selects this setup. */
export const COLONY_LESSON_SEED = 0x434f4c;
export const PROVISIONS = { food: 10, water: 20 };
export const GENERATOR: Placed = { type: 'oxygen', x: 7, y: 1, rot: 0 };

/** Two beds and one gap on the lower side of the corridor. A refit fills it with the materials in storage. */
export const SHUTTLE: Blueprint = {
  name: 'Shuttle',
  modules: [
    ...Array.from({ length: 11 }, (_, x): Placed => ({ type: 'corridor', x, y: 0, rot: 0 })),
    { type: 'largeThruster', x: -4, y: -1, rot: 2 },
    { type: 'quarters', x: 0, y: -2, rot: 0 },
    { type: 'quarters', x: 3, y: -2, rot: 0 },
    { type: 'cabin', x: 6, y: -2, rot: 0 },
    { type: 'cafeteria', x: 8, y: -2, rot: 0 },
    { type: 'bigReactor', x: 0, y: 1, rot: 0 },
    { type: 'reactionWheel', x: 3, y: 1, rot: 0 },
    { type: 'bathroom', x: 5, y: 1, rot: 0 },
    { type: 'command', x: 9, y: 1, rot: 0 },
    { type: 'corridor', x: 11, y: 0, rot: 0 },
    { type: 'smallStorage', x: 11, y: -2, rot: 0 },
    { type: 'airlock', x: 12, y: 0, rot: 0 },
  ],
};
