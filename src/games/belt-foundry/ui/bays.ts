import { MODULES, SLOT_SPOTS, slotSpots, type ModuleType, type Spot } from '../shared';

/**
 * Goods in a storage room, stack by stack as the host has them. Each stack has
 * a bay of its own around the spot where bots pick up and put down, and the
 * bays fill the room from wall to wall. Goods are piled on the floor, one piece
 * for every load a bot carries, so bots still walk over all of it.
 */
export interface Bay {
  x: number;
  y: number;
  w: number;
  h: number;
}
const bays = (spots: readonly Spot[], wide: number): Bay[] =>
  spots.map(({ x, y }) => {
    const left = Math.max(0.125, x - 0.22),
      right = Math.min(wide - 0.125, x + 0.22);
    return { x: left, y: y < 1 ? 0.125 : 1.03, w: right - left, h: 0.845 };
  });
/** In cells of a room that is not turned, in the order of the slots. */
export const BAYS: readonly Bay[] = bays(SLOT_SPOTS, 3);
const known = new Map<ModuleType, readonly Bay[]>([['storage', BAYS]]);
/** The same for any storage room. In a high-density one several stacks stand above each other in each of them. */
export function baysOf(type: ModuleType): readonly Bay[] {
  let list = known.get(type);
  if (!list) known.set(type, (list = bays(slotSpots(type), MODULES[type].w)));
  return list;
}
