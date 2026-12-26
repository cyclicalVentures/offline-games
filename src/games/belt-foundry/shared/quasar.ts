import type { Cell } from './layout';
import { cosine, sine } from './math';
import { CELL, TICK_RATE, wrapHeading } from './units';

/** How fast a bolt flies away from the quasar, in world units a second. */
export const BOLT_SPEED = 30 * CELL;
/** Where a bolt is, as long as nothing stops it. It turns evenly on its way, so its path is part of a spiral. */
export function boltAt(
  { x, y, radius, reach }: { x: number; y: number; radius: number; reach: number },
  { heading, bend, fired }: { heading: number; bend: number; fired: number },
  tick: number,
): Cell {
  const far = Math.min(reach, radius + ((tick - fired) * BOLT_SPEED) / TICK_RATE);
  const angle = wrapHeading(heading + Math.round((bend * far) / CELL));
  return { x: x + cosine(angle) * far, y: y + sine(angle) * far };
}
