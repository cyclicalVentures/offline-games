import { CELL, cosine, distance, moduleId, sine, wrapHeading, type Cell } from '../shared';
import { atPeace, hullOf, massOf, planOf } from './hull';
import { walkwaysOf } from './paths';
import type { Hull, State } from './state';

/**
 * Ships are solid. Where two of them meet, both give way by their weight and go
 * on at the speed they share, so a heavy ship pushes a light one out of its
 * way. Nothing breaks and nothing bounces.
 */

/** Ships may overlap this much, so that two lying side by side stay at rest. */
const SLACK = CELL / 10;
/** The farthest one tick moves ships out of each other. Deeper overlaps take a few ticks. */
const MOST = CELL / 2;

/** Ticks a push may pause without being over. */
const BOB = 5;

/** Hulls held together by their airlocks. They weigh as much as all of them and only move as one. */
type Body = readonly Hull[];

/**
 * Nobody can push or block another company where nobody may fire at it. Ships
 * of two companies pass each other there. A ship never pushes the one it is
 * docking with.
 */
function passes(state: State, a: Body, b: Body): boolean {
  if (a[0].owner !== b[0].owner) return [...a, ...b].some((h) => atPeace(state, h));
  const joins = (one: Body, other: Body) =>
    one.some(({ route: [next] }) => next?.kind === 'dock' && other.some((h) => h.id === next.target));
  return joins(a, b) || joins(b, a);
}

/** Pushes apart whatever touches. */
export function runContact(state: State) {
  const bodies: Body[] = walkwaysOf(state).map((w) => w.hulls);
  bodies.forEach((a, i) => {
    for (const b of bodies.slice(i + 1)) {
      const near = (h: Hull, o: Hull) => distance(h.x, h.y, o.x, o.y) < planOf(h).shell + planOf(o).shell;
      if (!a.some((h) => b.some((o) => near(h, o))) || passes(state, a, b)) continue;
      for (const h of a)
        for (const o of b) {
          const touch = near(h, o) ? overlap(h, o) : null;
          if (touch) part(state, a, b, h, o, touch);
        }
    }
  });
}

interface Touch {
  /** The way the second hull gives, one unit long. */
  x: number;
  y: number;
  /** How far the two have to move apart along it. */
  depth: number;
}

function part(state: State, a: Body, b: Body, h: Hull, o: Hull, { x, y, depth }: Touch) {
  const weigh = (body: Body) => body.reduce((sum, hull) => sum + massOf(hull), 0);
  const heavy = weigh(a),
    other = weigh(b);
  // The lighter side does most of the moving.
  const give = other / (heavy + other);
  const move = Math.min(MOST, depth - SLACK);
  if (move > 0) {
    shift(a, -x * move * give, -y * move * give);
    shift(b, x * move * (1 - give), y * move * (1 - give));
  }
  const closing = (h.vx - o.vx) * x + (h.vy - o.vy) * y;
  if (closing > 0) {
    speedUp(a, -x * closing * give, -y * closing * give);
    speedUp(b, x * closing * (1 - give), y * closing * (1 - give));
  }
  for (const hull of [...a, ...b]) hull.touched = state.tick;
}
/** Touching now, or a moment ago, because ships that push each other bob a little. */
export const touches = (state: State, hull: Hull) =>
  hull.touched !== null && state.tick - hull.touched <= BOB;
/** Every hull of a body moves by the same whole numbers, so airlocks never come apart. */
function shift(body: Body, x: number, y: number) {
  const dx = Math.round(x),
    dy = Math.round(y);
  for (const hull of body) {
    hull.x += dx;
    hull.y += dy;
  }
}
function speedUp(body: Body, x: number, y: number) {
  const dx = Math.round(x),
    dy = Math.round(y);
  for (const hull of body) {
    hull.vx += dx;
    hull.vy += dy;
  }
}

/**
 * Where the finished parts of two hulls overlap. One hull is its real outline,
 * the other one a row of round cells along its edge.
 */
function overlap(a: Hull, b: Hull): Touch | null {
  const [grid, probe] = planOf(a).rim.length >= planOf(b).rim.length ? [a, b] : [b, a];
  const { at, shell } = planOf(grid);
  const solid = (x: number, y: number) =>
    x >= -32 && x < 32 && y >= -32 && y < 32 && (at.get(moduleId(x, y))?.phase ?? 'planned') !== 'planned';
  // Everything is worked out on the grid's own cells.
  const back = turned(-grid.heading, { x: probe.x - grid.x, y: probe.y - grid.y });
  const cos = cosine(wrapHeading(probe.heading - grid.heading)),
    sin = sine(wrapHeading(probe.heading - grid.heading));
  const round = CELL / 2;
  const middle = away(grid, probe),
    inwards = turned(-grid.heading, middle);
  let nx = 0,
    ny = 0,
    depth = 0,
    sum = 0;
  for (const c of planOf(probe).rim) {
    const px = back.x + c.x * cos - c.y * sin,
      py = back.y + c.x * sin + c.y * cos;
    if (px * px + py * py > (shell + round) * (shell + round)) continue;
    const x = px + grid.pivot.x,
      y = py + grid.pivot.y;
    for (let cx = Math.floor((x - round) / CELL); cx <= Math.floor((x + round) / CELL); cx++)
      for (let cy = Math.floor((y - round) / CELL); cy <= Math.floor((y + round) / CELL); cy++) {
        if (!solid(cx, cy)) continue;
        const dx = x - Math.max(cx * CELL, Math.min((cx + 1) * CELL, x)),
          dy = y - Math.max(cy * CELL, Math.min((cy + 1) * CELL, y));
        const far = Math.sqrt(dx * dx + dy * dy);
        if (far >= round) continue;
        // Deep inside there is no telling which way is out, so it goes by the middles of the two.
        const deep = far ? round - far : CELL;
        nx += (far ? dx / far : inwards.x) * deep;
        ny += (far ? dy / far : inwards.y) * deep;
        sum += deep;
        depth = Math.max(depth, deep);
      }
  }
  if (!depth) return null;
  const long = Math.sqrt(nx * nx + ny * ny);
  let way = middle,
    straight = 1;
  if (long > sum / 10) {
    // Straight off the surface, and a little to the side it is on, so that it slides past.
    const face = turned(grid.heading, { x: nx / long, y: ny / long });
    const x = face.x + middle.x / 2,
      y = face.y + middle.y / 2;
    const length = Math.sqrt(x * x + y * y);
    straight = (x * face.x + y * face.y) / length;
    way = { x: x / length, y: y / length };
  }
  const sign = grid === a ? 1 : -1;
  return { x: way.x * sign, y: way.y * sign, depth: depth / straight };
}
const turned = (heading: number, { x, y }: Cell): Cell => {
  const cos = cosine(wrapHeading(heading)),
    sin = sine(wrapHeading(heading));
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};
/** The way from one hull to another. Any way will do when one is exactly on top of the other. */
function away(from: Hull, to: Hull): Cell {
  const far = distance(from.x, from.y, to.x, to.y);
  return far ? { x: (to.x - from.x) / far, y: (to.y - from.y) / far } : { x: 1, y: 0 };
}

/** Seconds a ship looks ahead for others in its way. */
const AHEAD = 20;
/** The part of a hull that sweeps past something when it flies nose first, on either side. */
const halfOf = (hull: Hull) => Math.min(planOf(hull).radius, planOf(hull).beam + 2 * CELL);
/** How far from another ship's middle a ship keeps while it flies past. */
export const clearOf = (hull: Hull, radius: number) => halfOf(hull) + radius + CELL;

/** Its own fleet, and rivals its owner can see that it cannot pass through. */
function* inSight(state: State, hull: Hull) {
  for (const ship of state.hulls)
    if (ship.owner === hull.owner && ship !== hull)
      yield { ship, x: ship.x, y: ship.y, radius: planOf(ship).radius };
  for (const { live, hull: id, x, y, radius } of state.corps[hull.owner].contacts) {
    const ship = live && hullOf(state, id);
    if (ship && !atPeace(state, ship)) yield { ship, x, y, radius };
  }
}

/**
 * Bends the speed a ship wants, so that it flies around the first ship it would
 * run into, going only by what its owner can see. When its goal is right beside
 * a ship at rest it goes straight there, and pushes its way in if it has to.
 */
export function dodge(state: State, hull: Hull, goal: Cell, vx: number, vy: number) {
  const straight = { vx, vy };
  const pace = Math.sqrt(vx * vx + vy * vy);
  if (!pace) return straight;
  let soon = Math.min(AHEAD, distance(hull.x, hull.y, goal.x, goal.y) / pace);
  let first: { dx: number; dy: number; clear: number; ship: Hull; right: boolean } | null = null;
  for (const { ship, x, y, radius } of inSight(state, hull)) {
    const clear = clearOf(hull, radius);
    if (!ship.vx && !ship.vy && distance(goal.x, goal.y, x, y) < clear) continue;
    const dx = x - hull.x,
      dy = y - hull.y;
    // Seen from the other ship, so it works for two that both move.
    const rx = vx - ship.vx,
      ry = vy - ship.vy;
    const fast = Math.sqrt(rx * rx + ry * ry);
    if (!fast) continue;
    const along = (dx * rx + dy * ry) / fast,
      across = (dy * rx - dx * ry) / fast;
    if (along <= 0 || Math.abs(across) >= clear) continue;
    const enters = Math.max(0, along - Math.sqrt(clear * clear - across * across)) / fast;
    if (enters >= soon) continue;
    soon = enters;
    // Two ships that meet head on both keep right.
    first = { dx, dy, clear, ship, right: across <= 0 };
  }
  if (!first) return straight;
  const { dx, dy, clear, ship, right } = first;
  const far = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const ux = dx / far,
    uy = dy / far;
  // Past its edge, or along it and outwards when already too close.
  const s = Math.min(1, clear / far) * (right ? 1 : -1);
  const c = Math.sqrt(1 - s * s);
  const out = (3 * Math.max(0, clear - far)) / clear;
  let wx = ux * c - uy * s - ux * out,
    wy = uy * c + ux * s - uy * out;
  const long = Math.sqrt(wx * wx + wy * wy);
  const fast = distance(vx, vy, ship.vx, ship.vy);
  wx = (wx / long) * fast + ship.vx;
  wy = (wy / long) * fast + ship.vy;
  const over = Math.max(1, Math.sqrt(wx * wx + wy * wy) / pace);
  return { vx: wx / over, vy: wy / over };
}
