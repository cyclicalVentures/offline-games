import type { Cell } from './layout';
import { cosine, sine } from './math';
import { CELL, TICK_RATE } from './units';

/** How fast a bolt flies away from the quasar, in world units a second. */
export const BOLT_SPEED = 30 * CELL;
/** Where a bolt is, as long as nothing stops it. */
export function boltAt(
  { x, y, radius, reach }: { x: number; y: number; radius: number; reach: number },
  { heading, fired }: { heading: number; fired: number },
  tick: number,
): Cell {
  const far = Math.min(reach, radius + ((tick - fired) * BOLT_SPEED) / TICK_RATE);
  return { x: x + cosine(heading) * far, y: y + sine(heading) * far };
}
