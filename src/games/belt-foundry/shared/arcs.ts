import { headingTo } from './math';
import { turnBetween, wrapHeading } from './units';
import type { Cell } from './layout';

/**
 * Where a line first gets inside a circle, as a share of its length. Null when it starts inside, or
 * never gets there. What comes out of a circle does not count.
 */
export function entersCircle(from: Cell, to: Cell, centre: Cell, radius: number): number | null {
  const x = from.x - centre.x,
    y = from.y - centre.y,
    dx = to.x - from.x,
    dy = to.y - from.y;
  const outside = x * x + y * y - radius * radius;
  if (outside <= 0) return null;
  const long = dx * dx + dy * dy,
    half = x * dx + y * dy;
  const root = half * half - long * outside;
  if (half >= 0 || root < 0) return null;
  const share = (-half - Math.sqrt(root)) / long;
  return share <= 1 ? share : null;
}
/**
 * Where a shot crosses the edge that a shield covers, from outside. `facing` is the way the front of the
 * shield looks and `arc` how far it covers to either side of that, in heading units.
 */
export function crossesArc(from: Cell, to: Cell, centre: Cell, radius: number, facing: number, arc: number) {
  const share = entersCircle(from, to, centre, radius);
  if (share === null) return null;
  const at = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
  return Math.abs(turnBetween(wrapHeading(facing), headingTo(at.x - centre.x, at.y - centre.y))) <= arc ? { share, at } : null;
}
