import { CELL, TURN, distance, toRadians, toWorld, type Cell } from '../shared';
import { planOf } from './hull';
import type { Hull } from './state';

// A .23 journal may have several concurrent unlinked ship orders.
let oldProduction = false;
export const replaying48 = () => oldProduction;
export function withProduction48<T>(play: () => T): T {
  const before = oldProduction;
  oldProduction = true;
  try {
    return play();
  } finally {
    oldProduction = before;
  }
}

// Before rules 74 a construction queue borrowed one fabricator for each ship
// and stopped every other order aboard. See `production.ts`.
let borrowed = false;
export const replaying68 = () => borrowed;
export function withProduction68<T>(play: () => T): T {
  const before = borrowed;
  borrowed = true;
  try {
    return play();
  } finally {
    borrowed = before;
  }
}

// Old journals finish with per-crew construction and batch allocation.
let oldBuilds = false;
export const replaying47 = () => oldBuilds;
export function withBuild47<T>(play: () => T): T {
  const before = oldBuilds;
  oldBuilds = true;
  try {
    return play();
  } finally {
    oldBuilds = before;
  }
}

// Only during synchronous playback. The next live tick uses the new rules.
let previous = false;
export const replaying46 = () => previous;
export function withRefit46<T>(play: () => T): T {
  const before = previous;
  previous = true;
  try {
    return play();
  } finally {
    previous = before;
  }
}

/** A new hull takes over the velocity of the point where its pivot is laid.
 * vx and vy belong to the mass centre, which need not be the grid pivot. */
export function atSite(parent: Hull, point: Cell) {
  const { centre } = planOf(parent).frame;
  const here = toWorld(parent, parent.pivot, { x: centre.x * CELL, y: centre.y * CELL });
  const w = toRadians(parent.spin);
  return { vx: parent.vx - w * (point.y - here.y), vy: parent.vy + w * (point.x - here.x) };
}

const START_SPEED = 2 * CELL;
const START_SPIN = TURN / 360;
export const launchSlow = (h: Hull) =>
  h.vx * h.vx + h.vy * h.vy <= START_SPEED ** 2 && Math.abs(h.spin) <= START_SPIN;

/** Keep exterior work inside the normal bot flight envelope. Even two slow
 * hulls can be passing in opposite directions. Include their turning edges. */
function edgeSpeed(h: Hull) {
  if (!h.spin) return 0;
  const { radius, frame: { centre } } = planOf(h);
  return Math.abs(toRadians(h.spin)) * (radius + distance(centre.x * CELL, centre.y * CELL, h.pivot.x, h.pivot.y));
}
export const calm = (h: Pick<Hull, 'vx' | 'vy'>) => h.vx ** 2 + h.vy ** 2 < (2.5 * CELL) ** 2;
export function together(a: Hull, b: Hull): boolean {
  if (a === b || previous) return true;
  if (!calm(a) || !calm(b)) return false;
  return distance(a.vx, a.vy, b.vx, b.vy) + edgeSpeed(a) + edgeSpeed(b) <= START_SPEED;
}
