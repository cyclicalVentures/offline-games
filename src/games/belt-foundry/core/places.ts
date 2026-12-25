import {
  CELL,
  MODULES,
  STEPS,
  TURN,
  boxOf,
  cellOf,
  centreOf,
  cosine,
  distance,
  frontOf,
  headingTo,
  sine,
  wrapHeading,
  type Cell,
  type Placed,
  type Pose,
  type Rot,
} from '../shared';
import { cellNumbers, hullOf, partOf, planOf, sound, working } from './hull';
import type { Find, Hull, Part, State } from './state';

/** Where ships stop: beside a rock, at the depot and airlock to airlock. */

/** Where a deposit should be by now, going by when its finder last saw it. */
export function whereabouts({ x, y, vx, vy, at, radius }: Find, tick: number) {
  const passed = (tick - at) / 10;
  return { x: x + vx * passed, y: y + vy * passed, vx, vy, radius };
}

const turnPoint = (heading: number, p: Cell): Cell => {
  const cos = cosine(heading),
    sin = sine(heading);
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
};

/** What decides how close a hull can get to something. */
interface Outline {
  parts: readonly Placed[];
  pivot: Cell;
}
/**
 * One side of a hull held against something round, as near as the hull's own
 * outline allows with a cell to spare. `point` is the spot on the hull that ends
 * up straight in front of it, `rot` the side of the hull that faces it.
 */
function facing({ parts, pivot }: Outline, point: Cell, rot: Rot, radius: number) {
  const side = STEPS[rot];
  const along = (x: number, y: number) => (x - point.x) * side.x + (y - point.y) * side.y;
  const across = (x: number, y: number) => (y - point.y) * side.x - (x - point.x) * side.y;
  const clear = radius + CELL;
  /** Distance from the middle of the round thing to `point`. */
  let near = clear;
  for (const part of parts) {
    const { x, y, w, h } = boxOf(part);
    const a = across(x * CELL, y * CELL),
      b = across((x + w) * CELL, (y + h) * CELL);
    // How far this box stays from the line between the two.
    const off = Math.max(0, Math.min(a, b), -Math.max(a, b));
    if (off >= clear) continue;
    const front = Math.max(along(x * CELL, y * CELL), along((x + w) * CELL, (y + h) * CELL));
    near = Math.max(near, front + Math.sqrt(clear * clear - off * off));
  }
  near = Math.ceil(near);
  const behind = near - along(pivot.x, pivot.y),
    aside = across(pivot.x, pivot.y);
  return {
    near,
    /** Free space between the round thing and any other spot on the hull. */
    gap: ({ x, y }: Cell) => distance(near - along(x, y), across(x, y), 0, 0) - radius,
    /** The direction, seen from `at`, that keeps a hull on the side it comes from. */
    side({ x, y }: Cell, at: Cell, spare = 0) {
      if (x === at.x && y === at.y) return 0;
      return wrapHeading(headingTo(x - at.x, y - at.y) + headingTo(behind + spare, aside));
    },
    pose(away: number, at: Cell, spare = 0): Pose {
      const heading = wrapHeading(away + TURN / 2 - rot * (TURN / 4));
      const offset = turnPoint(heading, { x: point.x - pivot.x, y: point.y - pivot.y });
      return {
        x: Math.round(at.x + cosine(away) * (near + spare) - offset.x),
        y: Math.round(at.y + sine(away) * (near + spare) - offset.y),
        heading,
      };
    },
  };
}
type Approach = ReturnType<typeof facing>;

/**
 * The approach that lets the most mining arms reach a rock, and how many do.
 * `spare` stays a little short of their range, so rounding never leaves one just out of it.
 */
export function mineFrom(
  hull: Outline,
  arms: readonly Placed[],
  radius: number,
  spare = CELL / 4,
): { approach: Approach; reached: number } {
  const centres = arms.map(centreOf);
  const mean = (of: (c: Cell) => number) =>
    Math.round(centres.reduce((sum, c) => sum + of(c), 0) / centres.length);
  // In line with all arms together, or with one of them when they are far apart.
  const points = centres.length ? [{ x: mean((c) => c.x), y: mean((c) => c.y) }, ...centres] : [hull.pivot];
  let best: { approach: Approach; reached: number } | null = null,
    most = -1;
  for (const rot of [0, 1, 2, 3] as const) {
    // An arm works in any direction, but looks best pointing at its rock.
    const looks = arms.filter((a) => a.rot === rot).length / (2 * arms.length + 1);
    for (const point of points) {
      const approach = facing(hull, point, rot, radius);
      const reached = centres.filter(
        (c, i) => approach.gap(c) <= MODULES[arms[i].type].mining!.range - spare,
      ).length;
      if (reached + looks <= most) continue;
      most = reached + looks;
      best = { approach, reached };
    }
  }
  return best!;
}
const stations = new WeakMap<Hull, { key: string; approach: Approach }>();
/** Stops just short of a deposit with its arms in range, on a side where there is room. */
export function besideDeposit(
  hull: Hull,
  deposit: { x: number; y: number; radius: number },
  from: Cell,
  room: Room = () => 0,
): Pose {
  const { miners, revision } = planOf(hull);
  const arms = miners.some(working) ? miners.filter(working) : miners;
  const key = [revision, deposit.radius, ...arms.map((a) => a.id)].join();
  let known = stations.get(hull);
  // The same approach works beside any rock of this size.
  if (known?.key !== key)
    stations.set(hull, (known = { key, approach: mineFrom(hull, arms, deposit.radius).approach }));
  const { approach } = known;
  return around(approach.side(from, deposit), room, (away) => approach.pose(away, deposit)).spot;
}

/** How far a spot is from overlapping the nearest other ship. Negative where they overlap, never above 0. */
type Room = (spot: Cell) => number;
/**
 * Leaves the spots its own fleet is in or flies to, and those of rivals in
 * sight. Rivals out of sight count for nothing, or parking would give them away.
 */
export function roomFor(state: State, hull: Hull): Room {
  const own = planOf(hull).radius;
  const others: { x: number; y: number; clear: number }[] = [];
  for (const h of state.hulls) {
    if (h.owner !== hull.owner || h === hull) continue;
    const clear = own + planOf(h).radius;
    const stops = h.route.filter((w, i) => w.kind !== 'move' || i === h.route.length - 1);
    for (const { x, y } of stops.length ? stops : [h]) others.push({ x, y, clear });
  }
  for (const { live, x, y, radius } of state.corps[hull.owner].contacts)
    if (live) others.push({ x, y, clear: own + radius });
  return ({ x, y }) => others.reduce((least, o) => Math.min(least, distance(o.x, o.y, x, y) - o.clear), 0);
}
/** The free spot nearest to one direction from something round. The emptiest one when all are taken. */
export function around(
  start: number,
  room: Room,
  pose: (away: number) => Pose,
): { spot: Pose; free: number } {
  let best: { spot: Pose; free: number } | null = null;
  for (let i = 0; i < 48; i++) {
    const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (TURN / 48);
    const spot = pose(wrapHeading(start + Math.round(turn)));
    const free = room(spot);
    if (!best || free > best.free) best = { spot, free };
    if (free >= 0) break;
  }
  return best!;
}

/** Extra space ships may leave between themselves and the depot when it is crowded there. */
const SPARE = [0, 5, 10, 14].map((n) => n * CELL);
/**
 * A free spot by the depot, closest to where the ship comes from, with an
 * airlock that robots can cross from. When every such spot is taken it shares
 * the emptiest one, because a ship out of reach could never trade.
 */
export function berth(state: State, hull: Hull, from: Cell = hull): Pose {
  const { depot } = state.world;
  const room = roomFor(state, hull);
  // The airlock that gets closest, so a long hull does not hold it out of reach.
  const approach = freeAirlocks(state, hull)
    .map((lock) => {
      const [front] = frontOf(lock);
      return facing(hull, { x: (front.x + 0.5) * CELL, y: (front.y + 0.5) * CELL }, lock.rot, depot.radius);
    })
    .reduce<Approach | null>((best, a) => (best && best.near <= a.near ? best : a), null);
  const { side, pose, near } = approach ?? facing(hull, hull.pivot, 0, depot.radius);
  let best: { spot: Pose; free: number } | null = null;
  for (const spare of SPARE) {
    if (spare && near + spare > depot.radius + depot.reach - CELL) break;
    const found = around(side(from, depot, spare), room, (away) => pose(away, depot, spare));
    if (!best || found.free > best.free) best = found;
    if (best.free >= 0) break;
  }
  return best!.spot;
}

/** Exact pose that puts one airlock against another. */
export function dockPose(target: Hull, theirs: Part, hull: Hull, mine: Part): Pose {
  const quarter = (theirs.rot + 2 - mine.rot + 4) % 4;
  const heading = wrapHeading(target.heading + quarter * (TURN / 4));
  const [front] = frontOf(theirs);
  const at = turnPoint(target.heading, {
    x: (front.x + 0.5) * CELL - target.pivot.x,
    y: (front.y + 0.5) * CELL - target.pivot.y,
  });
  const own = centreOf(mine);
  const offset = turnPoint(heading, { x: own.x - hull.pivot.x, y: own.y - hull.pivot.y });
  return { x: Math.round(target.x + at.x - offset.x), y: Math.round(target.y + at.y - offset.y), heading };
}
const key = (x: number, y: number) => y * 1024 + x;
/** Cells of `hull` in the grid of `target`, once the two airlocks meet. */
function placedCells(theirs: Part, hull: Pick<Hull, 'parts'>, mine: Part): number[] {
  const quarter = (theirs.rot + 2 - mine.rot + 4) % 4;
  const step = STEPS[theirs.rot];
  return hull.parts.flatMap((p) =>
    cellNumbers(p).map((n) => {
      const c = cellOf(n);
      const x = c.x - mine.x,
        y = c.y - mine.y;
      const [rx, ry] = quarter === 0 ? [x, y] : quarter === 1 ? [-y, x] : quarter === 2 ? [-x, -y] : [y, -x];
      return key(theirs.x + step.x + rx, theirs.y + step.y + ry);
    }),
  );
}
/** True when nothing already at the target is in the way. */
export function fitsBeside(
  state: State,
  target: Hull,
  theirs: Part,
  hull: Pick<Hull, 'parts'>,
  mine: Part,
): boolean {
  const taken = new Set(
    target.parts.flatMap((p) => cellNumbers(p).map((n) => key(cellOf(n).x, cellOf(n).y))),
  );
  for (const { a, b } of state.links)
    for (const [here, there] of [
      [a, b],
      [b, a],
    ]) {
      if (here.hull !== target.id) continue;
      const other = hullOf(state, there.hull);
      const door = partOf(target, here.part),
        lock = other && partOf(other, there.part);
      if (other && door && lock) for (const cell of placedCells(door, other, lock)) taken.add(cell);
    }
  return !placedCells(theirs, hull, mine).some((cell) => taken.has(cell));
}
export const freeAirlocks = (state: State, hull: Hull) =>
  hull.parts.filter(
    (p) =>
      p.type === 'airlock' &&
      sound(p) &&
      !state.links.some(
        (l) => (l.a.hull === hull.id && l.a.part === p.id) || (l.b.hull === hull.id && l.b.part === p.id),
      ),
  );
/** The nearest pair of free airlocks that lets two hulls meet. */
export function pairing(
  state: State,
  hull: Hull,
  target: Hull,
): { airlocks: [number, number]; pose: Pose } | null {
  let best: { airlocks: [number, number]; pose: Pose } | null = null,
    near = Infinity;
  for (const theirs of freeAirlocks(state, target))
    for (const mine of freeAirlocks(state, hull)) {
      if (!fitsBeside(state, target, theirs, hull, mine)) continue;
      const pose = dockPose(target, theirs, hull, mine);
      const far = distance(hull.x, hull.y, pose.x, pose.y);
      if (far < near) {
        near = far;
        best = { airlocks: [mine.id, theirs.id], pose };
      }
    }
  return best;
}
