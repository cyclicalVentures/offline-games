import {
  GRID_MAX,
  GRID_MIN,
  TICK_RATE,
  cellNumber,
  cross,
  toHull,
  toWorld,
  wrapHeading,
  type Cell,
  type Met,
} from '../shared';
import { atPeace, planOf } from './hull';
import { isRock, rockShape, shapeOf } from './physics';
import type { Hull, Part, Rock, State } from './state';

/** The rock, the wreck or the module that a straight line meets first. */
export type Contact = Met & ({ rock: Rock; hull?: undefined; part?: undefined } | { rock?: undefined; hull: Hull; part: Part });

/**
 * The first solid thing on a straight line. With `moving` the line is what a
 * shell flew in the last tick, and everything else moved in the same time.
 */
export function firstOnLine(
  bodies: readonly (Hull | Rock)[],
  from: Cell,
  to: Cell,
  { counts = () => true, moving = false }: { counts?: (body: Hull | Rock) => boolean; moving?: boolean } = {},
): Contact | null {
  let best: Contact | null = null;
  for (const body of bodies) {
    const start = moving ? carried(body, from) : from;
    const contact = isRock(body) ? onRock(body, start, to) : onHull(body, start, to);
    if (contact && (!best || contact.share < best.share) && counts(body)) best = contact;
  }
  return best;
}
function onRock(rock: Rock, from: Cell, to: Cell): Contact | null {
  const { x, y, heading, pivot } = rock;
  const { radius, solid } = rockShape(rock);
  const met = cross({ x, y, heading, pivot, radius }, solid, from, to);
  return met && { ...met, rock };
}
function onHull(hull: Hull, from: Cell, to: Cell): Contact | null {
  if (!hull.parts.length) return null;
  const { x, y, heading, pivot } = hull;
  const plan = planOf(hull);
  const partAt = (cx: number, cy: number) =>
    cx < GRID_MIN || cy < GRID_MIN || cx > GRID_MAX || cy > GRID_MAX ? undefined : plan.at.get(cellNumber(cx, cy));
  const met = cross({ x, y, heading, pivot, radius: plan.radius }, (cx, cy) => !!partAt(cx, cy), from, to);
  return met && { ...met, hull, part: partAt(met.x, met.y)! };
}
/** Where a point beside a body would be now, had it moved and turned along with it for the last tick. */
export function carried(body: Hull | Rock, point: Cell): Cell {
  const { vx, vy, spin, heading } = body;
  if (!vx && !vy && !spin) return point;
  const { pivot, centre } = shapeOf(body);
  const now = toWorld(body, pivot, centre);
  const before = { x: now.x - vx / TICK_RATE, y: now.y - vy / TICK_RATE, heading: wrapHeading(heading - spin / TICK_RATE) };
  return toWorld({ ...now, heading }, centre, toHull(before, centre, point));
}

/** Gunners and pilots only reckon with what somebody of their company can see. */
export function inViewOf(state: State, seat: number) {
  const { finds, contacts } = state.corps[seat];
  return (body: Hull | Rock) =>
    isRock(body)
      ? finds.some((f) => f.live && f.rock === body.id)
      : body.owner === seat || contacts.some((c) => c.live && c.hull === body.id);
}
/**
 * Ships that gunners do not fire into on purpose: their own, those nobody may
 * attack, and those of a third company unless they were told to attack.
 */
export const spares = (state: State, hull: Hull, target: Hull, ordered: boolean) => (other: Hull) =>
  other.owner === hull.owner ||
  atPeace(state, other) ||
  (other.owner !== target.owner && !ordered && hull.stance !== 'attack');
