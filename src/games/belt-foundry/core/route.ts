import { CELL, cosine, distance, sine, TURN, type Cell } from '../shared';

/**
 * Finds the way around solid things. Everything counts as a circle, already
 * widened by the ship that wants to get past.
 */
export interface Round {
  x: number;
  y: number;
  r: number;
}
/** Points around a circle that a way may bend at. */
const BENDS = 12;
/** 1 over the cosine of half a step, so that the way between two of them stays outside. */
const OUT = 1 / cosine(Math.round(TURN / BENDS / 2)) + 0.005;
/** Looks at no more than this many obstacles at once. */
const MOST = 9;

/** How near a straight way comes to a point. */
export function gap(a: Cell, b: Cell, x: number, y: number): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / long)) : 0;
  return distance(a.x + dx * t, a.y + dy * t, x, y);
}

type Solid = Round & { wide: number };
/** The first circle a way runs into. */
function firstHit(way: readonly Cell[], solid: readonly Solid[], but: readonly Solid[] = []): Solid | null {
  for (let i = 1; i < way.length; i++) {
    let hit: Solid | null = null,
      first = Infinity;
    for (const o of solid) {
      if (o.r <= 0 || but.includes(o) || gap(way[i - 1], way[i], o.x, o.y) >= o.r) continue;
      const far = distance(o.x, o.y, way[i - 1].x, way[i - 1].y);
      if (far < first) {
        first = far;
        hit = o;
      }
    }
    if (hit) return hit;
  }
  return null;
}
export const lengthOf = (way: readonly Cell[]) => {
  let sum = 0;
  for (let i = 1; i < way.length; i++) sum += distance(way[i - 1].x, way[i - 1].y, way[i].x, way[i].y);
  return sum;
};

/**
 * The shortest way from start to goal as the points where it bends, the goal
 * last. Null when there is none. A circle that start or goal lies in only
 * counts as far as that, so that a ship can always leave and always arrive.
 * It stays with the bends it chose before unless another way is much shorter.
 */
export function wayAround(
  start: Cell,
  goal: Cell,
  rounds: readonly Round[],
  edge: number,
  before: readonly Cell[] = [],
  broad = false,
  approach = 0,
): Cell[] | null {
  const solid = rounds.map(({ x, y, r }) => ({
    x,
    y,
    r: Math.min(r, distance(x, y, start.x, start.y) - 1, distance(x, y, goal.x, goal.y) - 1),
    wide: r,
  }));
  const chosen: Solid[] = [];
  let way: Cell[] | null = [start, goal];
  while (way) {
    const hit = firstHit(way, solid, chosen);
    if (!hit) break;
    if (chosen.length === MOST) return null;
    chosen.push(hit);
    way = shortest(start, goal, chosen, edge);
  }
  if (!way) return null;
  if (way.length > 2 && before.length > 1) {
    // Bends that are no longer needed fall away, the first ones first.
    for (let skip = before.length - 2; skip >= 0; skip--) {
      const old = [start, ...before.slice(skip, -1), goal];
      if (firstHit(old, solid)) continue;
      if (lengthOf(old) < lengthOf(way) * 1.3) return old.slice(1);
      break;
    }
  }
  if (broad && way.length > 2) {
    // At cruising speed several close bends may be impossible even though
    // each straight section clears the rocks. Look for a single shallow bend
    // just outside the cluster. Keep the ordinary route in a narrow channel.
    const dx = goal.x - start.x, dy = goal.y - start.y;
    const far = Math.sqrt(dx * dx + dy * dy);
    const first = distance(start.x, start.y, way[1].x, way[1].y);
    const last = distance(goal.x, goal.y, way.at(-2)!.x, way.at(-2)!.y);
    // On arrival, keep both the coast and the leg after the turn clear.
    // A shorter final leg may need a steeper angle for the same clearance.
    const arriving = first > last && approach > 0;
    const along = Math.min(far / 2, arriving ? approach : far - Math.max(first, last) + 100 * CELL);
    const clear = solid.map((o) => ({ ...o, r: Math.min(o.r + 5 * CELL, distance(o.x, o.y, start.x, start.y) - 1, distance(o.x, o.y, goal.x, goal.y) - 1) }));
    const here = first < last ? along : far - along;
    for (let i = 1; i <= (arriving ? 24 : 12); i++) {
      for (const side of [1, -1]) {
        const cross = side * i * 0.02 * along;
        const bend = { x: start.x + (dx * here - dy * cross) / far, y: start.y + (dy * here + dx * cross) / far };
        if (distance(bend.x, bend.y, 0, 0) <= edge && !firstHit([start, bend, goal], clear)) return [bend, goal];
      }
    }
  }
  return way.slice(1);
}

function shortest(start: Cell, goal: Cell, rounds: readonly Solid[], edge: number): Cell[] | null {
  const points: Cell[] = [start, goal];
  for (const o of rounds)
    for (let i = 0; i < BENDS; i++) {
      const angle = Math.round((i * TURN) / BENDS);
      const p = { x: o.x + cosine(angle) * o.wide * OUT, y: o.y + sine(angle) * o.wide * OUT };
      if (distance(p.x, p.y, 0, 0) < edge && rounds.every((other) => other === o || distance(p.x, p.y, other.x, other.y) >= other.r))
        points.push(p);
    }
  const cost = points.map(() => Infinity);
  const from = points.map(() => -1);
  const done = points.map(() => false);
  cost[0] = 0;
  for (;;) {
    let at = -1;
    let least = Infinity;
    for (let i = 0; i < points.length; i++) {
      if (done[i] || cost[i] === Infinity) continue;
      const whole = cost[i] + distance(points[i].x, points[i].y, goal.x, goal.y);
      if (whole < least) {
        least = whole;
        at = i;
      }
    }
    if (at < 0) return null;
    if (at === 1) break;
    done[at] = true;
    const here = points[at];
    for (let i = 1; i < points.length; i++) {
      if (done[i]) continue;
      const total = cost[at] + distance(here.x, here.y, points[i].x, points[i].y);
      if (total >= cost[i] || rounds.some((o) => gap(here, points[i], o.x, o.y) < o.r)) continue;
      cost[i] = total;
      from[i] = at;
    }
  }
  const way: Cell[] = [];
  for (let i = 1; i >= 0; i = from[i]) way.unshift(points[i]);
  return way;
}

/**
 * How fast it may take a bend without cutting more than `room` off it. It pushes evenly from before the bend until after it, so
 * that it flies a parabola, with the bend outside.
 */
export function bendSpeed(before: Cell, bend: Cell, after: Cell, push: number, room: number): number {
  const a = distance(before.x, before.y, bend.x, bend.y),
    b = distance(bend.x, bend.y, after.x, after.y);
  if (a < CELL / 2 || b < CELL / 2) return Infinity;
  const same = ((bend.x - before.x) * (after.x - bend.x) + (bend.y - before.y) * (after.y - bend.y)) / (a * b);
  return Math.sqrt((4 * push * room) / Math.max(0.0005, 1 - same));
}
