import {
  CARGO_MASS,
  CELL,
  GRID_MAX,
  GRID_MIN,
  SPIN_DRAG,
  TOP_SPIN,
  TURN,
  boxOf,
  centreOf,
  cellNumber,
  cosine,
  distance,
  dragAt,
  sine,
  toHull,
  toWorld,
  turnBetween,
  wrapHeading,
  type Cell,
  type Placed,
} from '../shared';
import { replaying46 } from './worksite';
import { loadOf, planOf } from './hull';
import { KEEP_OFF, REST as SETTLED } from './rules';
import type { Body, Hull, Rock, State, World } from './state';

/**
 * Ships, stations, rocks and wrecks are solid. They have weight and turning
 * weight, they push and turn each other where they touch, and nothing ever
 * breaks from it. Stations do not move at all.
 */

const PI = 3.141592653589793;
/** The least parts of a tick that bodies move and touch in, and the most, which no ship ever needs. */
const PARTS = { least: 3, most: 80 };
/** Two bodies come no farther towards each other than this in one part, so that nothing fast jumps through anything. */
const STRIDE = CELL;
/** Bodies may overlap by this much, so that two lying side by side stay at rest. */
const SLACK = CELL / 12;
/** Rubbing makes things turn a little. More of it would make them stick. */
const RUB = 0.15;
/** Rock damping time in seconds, independent of ship drag. */
const ROCK_DRAG = 20;
/** Weight of a cell of rock, next to the masses in the catalogue. */
export const ROCK_MASS = 7;
/** Slower than this, a body that nothing pushes comes to rest. */
const REST = 25,
  REST_SPIN = 20;

export const isRock = (body: Body): body is Rock => 'rows' in body;
const roams = (body: Body) => isRock(body) && !!body.roams;
/** What `driftOf` needs to know of a rock. */
export const sizeOf = (rock: Rock) => (rock.roams ? rockShape(rock).radius : 0);

/** What the contact code needs to know about a body. */
export interface Shape {
  radius: number;
  mass: number;
  /** In mass units times world units squared. */
  inertia: number;
  /** Centre of mass, in its own points. */
  centre: Cell;
  pivot: Cell;
  rim: readonly Cell[];
  solid(x: number, y: number): boolean;
}

interface RockShape extends Shape {
  revision: number;
}
const rocks = new WeakMap<Rock, RockShape>();
export function rockShape(rock: Rock): RockShape {
  const known = rocks.get(rock);
  if (known?.revision === rock.revision) return known;
  const { rows, pivot } = rock;
  const solid = (x: number, y: number) => {
    const row = rows[y] as string | undefined;
    return row !== undefined && x >= 0 && x < row.length && row.charCodeAt(x) !== 46;
  };
  const rim: Cell[] = [];
  let count = 0,
    far = 0,
    spread = 0,
    sx = 0,
    sy = 0;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row.charCodeAt(x) === 46) continue;
      count++;
      const px = (x + 0.5) * CELL,
        py = (y + 0.5) * CELL;
      sx += px;
      sy += py;
      const d = (px - pivot.x) ** 2 + (py - pivot.y) ** 2;
      spread += d;
      far = Math.max(far, d);
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))
        rim.push({ x: px, y: py });
    }
  });
  // It is held where it always was, but turns around the middle of what is left.
  const centre = count ? { x: sx / count, y: sy / count } : pivot;
  const off = (centre.x - pivot.x) ** 2 + (centre.y - pivot.y) ** 2;
  const shape: RockShape = {
    revision: rock.revision,
    radius: Math.ceil(Math.sqrt(far) + CELL * 0.71),
    mass: Math.max(1, count * ROCK_MASS),
    inertia: Math.max(1, (spread - count * off) * ROCK_MASS + (count * ROCK_MASS * CELL * CELL) / 6),
    centre,
    pivot,
    rim,
    solid,
  };
  rocks.set(rock, shape);
  return shape;
}
/** Plans change only when a module does, so cargo is added on top each time. */
export function hullShape(hull: Hull): Shape {
  const plan = planOf(hull);
  const { frame } = plan;
  const mass = frame.mass + loadOf(hull) * CARGO_MASS;
  return {
    radius: plan.radius,
    mass,
    inertia: (frame.inertia * mass * CELL * CELL) / Math.max(1, frame.mass),
    centre: { x: frame.centre.x * CELL, y: frame.centre.y * CELL },
    pivot: hull.pivot,
    rim: plan.rim,
    solid: (x, y) =>
      x >= GRID_MIN && y >= GRID_MIN && x <= GRID_MAX && y <= GRID_MAX && !!plan.solid[cellNumber(x, y)],
  };
}
export const shapeOf = (body: Body): Shape => (isRock(body) ? rockShape(body) : hullShape(body as Hull));

const pushed = (body: Body) => !isRock(body) && planOf(body as Hull).thrusters.some((t) => t.push || t.swing);
/** On its way, or not yet lying as it was told to. */
const turning = (body: Body) => {
  if (isRock(body)) return false;
  const [point] = (body as Hull).route;
  if (!point) return Math.abs(body.vx) + Math.abs(body.vy) > SETTLED.slow;
  return !!point.course || (point.heading !== null && Math.abs(turnBetween(body.heading, point.heading)) > SETTLED.turned);
};
const radians = (spin: number) => (spin * 2 * PI) / TURN;
const units = (rad: number) => (rad * TURN) / (2 * PI);

interface Live {
  body: Body;
  shape: Shape;
  /** World place of its centre of mass. */
  cx: number;
  cy: number;
  awake: boolean;
}

/** How finely this tick is cut. Only a fast ship that can reach something within it needs more than the least. */
function partsFor(state: State, all: readonly Live[]): number {
  let most = PARTS.least * STRIDE;
  /** How far two of them come towards each other in this tick, if that is enough to touch and more than any so far. */
  const meet = (vx: number, vy: number, dx: number, dy: number, reach: number) => {
    const move = Math.sqrt(vx * vx + vy * vy) * 0.1;
    if (move <= most) return;
    const near = reach + move;
    if (Math.abs(dx) <= near && Math.abs(dy) <= near && dx * dx + dy * dy <= near * near) most = move;
  };
  const walls = wallsOf(state.world);
  all.forEach(({ body, shape, awake }, i) => {
    if (!awake) return;
    all.forEach((other, k) => {
      // Two that both move are looked at once.
      if (k !== i && (k > i || !other.awake))
        meet(body.vx - other.body.vx, body.vy - other.body.vy, other.body.x - body.x, other.body.y - body.y, shape.radius + other.shape.radius);
    });
    for (const wall of walls) meet(body.vx, body.vy, wall.x - body.x, wall.y - body.y, shape.radius + wall.radius);
  });
  return Math.min(PARTS.most, Math.ceil(most / STRIDE));
}

/** Moves everything by one tick and keeps it from overlapping. */
export function runPhysics(state: State) {
  const all: Live[] = [];
  for (const body of [...state.hulls, ...state.rocks]) {
    // An empty plan has no solid cells. It coasts independently from the
    // first tick, with the same damping as a ship, until its first room fits.
    const empty = !isRock(body) && !(body as Hull).parts.length;
    if (empty && (replaying46() || !(body as Hull).foundation || !(body.vx || body.vy))) continue;
    const kept = 1 - 0.1 * (isRock(body) ? 1 / ROCK_DRAG : dragAt(Math.sqrt(body.vx * body.vx + body.vy * body.vy)));
    body.vx *= kept;
    body.vy *= kept;
    body.spin *= 1 - 0.1 / (isRock(body) ? ROCK_DRAG / 2 : SPIN_DRAG);
    // A weak ship starts slower than this, so whatever its thrusters push is left alone.
    if (Math.abs(body.vx) + Math.abs(body.vy) < REST && !pushed(body)) body.vx = body.vy = 0;
    // The same goes for one that is so heavy that its flywheels take a while to get it turning.
    if (Math.abs(body.spin) < REST_SPIN && !turning(body)) body.spin = 0;
    if (empty) {
      body.x += body.vx * 0.1;
      body.y += body.vy * 0.1;
      confine(state.world, body, 0, state.world.reach);
      body.moved = state.tick;
      continue;
    }
    const shape = shapeOf(body);
    const { x, y } = toWorld(body, shape.pivot, shape.centre);
    all.push({ body, shape, cx: x, cy: y, awake: !!(body.vx || body.vy || body.spin) });
  }
  const parts = partsFor(state, all);
  for (let i = 0; i < parts; i++) {
    for (const live of all) if (live.awake) advance(state, live, 0.1 / parts);
    // Everything meets everything once, in the same order every time.
    for (let a = 0; a < all.length; a++) {
      const one = all[a];
      for (let b = a + 1; b < all.length; b++) {
        const other = all[b];
        if (!one.awake && !other.awake) continue;
        const reach = one.shape.radius + other.shape.radius;
        const dx = other.body.x - one.body.x,
          dy = other.body.y - one.body.y;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach || dx * dx + dy * dy > reach * reach) continue;
        const touch = overlap(one, other);
        if (touch) part(state, one, other, touch);
      }
      if (one.awake) for (const station of wallsOf(state.world)) keepOff(state, one, station);
    }
  }
  for (const { body, awake } of all) if (awake) body.moved = state.tick;
}

/**
 * Where a drifting rock comes to rest if nothing touches it, and after how many ticks.
 * `size` is its radius if it belongs to no start, and 0 if it may lie in a protected area.
 */
export function driftOf(world: World, from: Cell, vx: number, vy: number, size: number): Cell & { ticks: number } {
  const at = { x: from.x, y: from.y, vx, vy };
  for (let ticks = 0; ; ticks++) {
    at.vx *= 1 - 0.1 / ROCK_DRAG;
    at.vy *= 1 - 0.1 / ROCK_DRAG;
    if (Math.abs(at.vx) + Math.abs(at.vy) < REST) return { x: at.x, y: at.y, ticks };
    at.x += at.vx * 0.1;
    at.y += at.vy * 0.1;
    confine(world, at, size);
  }
}

type Motion = Cell & { vx: number; vy: number };
/** Nothing leaves the belt, and a rock that belongs to no start slides off the protected areas. */
function confine({ radius, stations, quasar, zones }: World, at: Motion, size: number, edge = radius) {
  slide(at, 0, 0, edge, 1);
  if (!size) return;
  if (quasar) slide(at, quasar.x, quasar.y, quasar.radius + size, -1);
  for (const station of stations) slide(at, station.x, station.y, station.safe + KEEP_OFF + size, -1);
  for (const zone of zones) slide(at, zone.x, zone.y, zone.radius + KEEP_OFF + size, -1);
}
/** Keeps a point inside a circle (1) or outside it (-1) and takes away what speed it has across the line. */
function slide(at: Motion, x: number, y: number, radius: number, side: 1 | -1) {
  let dx = at.x - x,
    dy = at.y - y;
  const far = Math.sqrt(dx * dx + dy * dy);
  if (side * (far - radius) <= 0 || !far) return;
  dx *= radius / far;
  dy *= radius / far;
  at.x = x + dx;
  at.y = y + dy;
  const across = (at.vx * dx + at.vy * dy) / radius;
  if (side * across <= 0) return;
  at.vx -= (across * dx) / radius;
  at.vy -= (across * dy) / radius;
}

function advance({ world }: State, live: Live, seconds: number) {
  const { body, shape } = live;
  body.spin = Math.max(-TOP_SPIN, Math.min(TOP_SPIN, body.spin));
  const at = { x: live.cx + body.vx * seconds, y: live.cy + body.vy * seconds, vx: body.vx, vy: body.vy };
  confine(world, at, roams(body) ? shape.radius : 0, 'owner' in body ? world.reach : undefined);
  live.cx = at.x;
  live.cy = at.y;
  body.vx = at.vx;
  body.vy = at.vy;
  if (body.spin) body.heading = wrapHeading(body.heading + body.spin * seconds);
  settle(live);
}
/** Puts the pivot where it belongs around the centre of mass. */
function settle({ body, shape, cx, cy }: Live) {
  const cos = cosine(body.heading),
    sin = sine(body.heading);
  const dx = shape.pivot.x - shape.centre.x,
    dy = shape.pivot.y - shape.centre.y;
  body.x = cx + dx * cos - dy * sin;
  body.y = cy + dx * sin + dy * cos;
}

interface Touch {
  /** The way the second body gives, one unit long. */
  x: number;
  y: number;
  /** How far the two overlap along it. */
  depth: number;
  /** Where they touch. */
  px: number;
  py: number;
}

/** Cells of both edges that reach into the other body, one of them as its outline and one as round cells. */
function overlap(a: Live, b: Live): Touch | null {
  const [grid, probe] = a.shape.rim.length >= b.shape.rim.length ? [a, b] : [b, a];
  const g = grid.body,
    p = probe.body;
  const gc = cosine(g.heading),
    gs = sine(g.heading);
  const pc = cosine(p.heading),
    ps = sine(p.heading);
  const { solid, pivot, radius } = grid.shape;
  const round = CELL / 2;
  const most = (radius + round) * (radius + round);
  // From the middle of one to the middle of the other, for cells so deep that nothing else tells the way out.
  let ox = p.x - g.x,
    oy = p.y - g.y;
  const long = Math.sqrt(ox * ox + oy * oy);
  if (long) {
    ox /= long;
    oy /= long;
  } else ox = 1;
  let nx = 0,
    ny = 0,
    px = 0,
    py = 0,
    sum = 0,
    depth = 0;
  for (const c of probe.shape.rim) {
    const lx = c.x - probe.shape.pivot.x,
      ly = c.y - probe.shape.pivot.y;
    const wx = p.x + lx * pc - ly * ps,
      wy = p.y + lx * ps + ly * pc;
    const rx = wx - g.x,
      ry = wy - g.y;
    if (rx * rx + ry * ry > most) continue;
    const x = pivot.x + rx * gc + ry * gs,
      y = pivot.y - rx * gs + ry * gc;
    const x0 = Math.floor((x - round) / CELL),
      x1 = Math.floor((x + round) / CELL),
      y0 = Math.floor((y - round) / CELL),
      y1 = Math.floor((y + round) / CELL);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        if (!solid(cx, cy)) continue;
        const dx = x - Math.max(cx * CELL, Math.min((cx + 1) * CELL, x)),
          dy = y - Math.max(cy * CELL, Math.min((cy + 1) * CELL, y));
        const far = Math.sqrt(dx * dx + dy * dy);
        if (far >= round) continue;
        const deep = far ? round - far : CELL * 0.75;
        if (far) {
          nx += ((dx * gc - dy * gs) / far) * deep;
          ny += ((dx * gs + dy * gc) / far) * deep;
        } else {
          nx += ox * deep;
          ny += oy * deep;
        }
        px += wx * deep;
        py += wy * deep;
        sum += deep;
        depth = Math.max(depth, deep);
      }
  }
  if (!sum) return null;
  let length = Math.sqrt(nx * nx + ny * ny);
  if (length < sum / 10) {
    nx = ox;
    ny = oy;
    length = 1;
  }
  const sign = (grid === a ? 1 : -1) / length;
  return { x: nx * sign, y: ny * sign, depth, px: px / sum, py: py / sum };
}

/** Stops two bodies from moving into each other and shifts them apart, each by its weight. */
function part(state: State, a: Live, b: Live, { x, y, depth, px, py }: Touch) {
  const ma = 1 / a.shape.mass,
    mb = 1 / b.shape.mass;
  const ia = 1 / a.shape.inertia,
    ib = 1 / b.shape.inertia;
  const ax = px - a.cx,
    ay = py - a.cy,
    bx = px - b.cx,
    by = py - b.cy;
  const push = (nx: number, ny: number, most: number): number => {
    const wa = radians(a.body.spin),
      wb = radians(b.body.spin);
    const rx = b.body.vx - wb * by - a.body.vx + wa * ay,
      ry = b.body.vy + wb * bx - a.body.vy - wa * ax;
    const closing = rx * nx + ry * ny;
    const ca = ax * ny - ay * nx,
      cb = bx * ny - by * nx;
    const j = Math.min(most, -closing / (ma + mb + ca * ca * ia + cb * cb * ib));
    if (j <= 0) return 0;
    a.body.vx -= j * nx * ma;
    a.body.vy -= j * ny * ma;
    b.body.vx += j * nx * mb;
    b.body.vy += j * ny * mb;
    a.body.spin -= units(j * ca * ia);
    b.body.spin += units(j * cb * ib);
    return j;
  };
  const j = push(x, y, Infinity);
  if (j) {
    const wa = radians(a.body.spin),
      wb = radians(b.body.spin);
    const rx = b.body.vx - wb * by - a.body.vx + wa * ay,
      ry = b.body.vy + wb * bx - a.body.vy - wa * ax;
    const slide = rx * -y + ry * x;
    if (slide > 0) push(y, -x, j * RUB);
    else push(-y, x, j * RUB);
  }
  const move = Math.min(CELL, (depth - SLACK) * 0.7);
  if (move > 0) {
    const share = move / (ma + mb);
    a.cx -= x * share * ma;
    a.cy -= y * share * ma;
    b.cx += x * share * mb;
    b.cy += y * share * mb;
    settle(a);
    settle(b);
  }
  a.awake = b.awake = true;
  for (const { body } of [a, b]) if (!isRock(body)) (body as Hull).touched = state.tick;
}

/** Round walls that never give: the stations, and the quasar. */
export const wallsOf = ({ stations, quasar }: World): { x: number; y: number; radius: number }[] => (quasar ? [...stations, quasar] : stations);
/** Keeps a body off one of them. */
function keepOff(state: State, live: Live, depot: { x: number; y: number; radius: number }) {
  const { body, shape } = live;
  const far = (body.x - depot.x) ** 2 + (body.y - depot.y) ** 2;
  if (far > (depot.radius + shape.radius) ** 2) return;
  const cos = cosine(body.heading),
    sin = sine(body.heading);
  let deepest = 0,
    px = 0,
    py = 0;
  for (const c of shape.rim) {
    const lx = c.x - shape.pivot.x,
      ly = c.y - shape.pivot.y;
    const x = body.x + lx * cos - ly * sin,
      y = body.y + lx * sin + ly * cos;
    const deep = depot.radius + CELL / 2 - Math.sqrt((x - depot.x) ** 2 + (y - depot.y) ** 2);
    if (deep > deepest) {
      deepest = deep;
      px = x;
      py = y;
    }
  }
  if (!deepest) return;
  const long = Math.max(1, Math.sqrt((px - depot.x) ** 2 + (py - depot.y) ** 2));
  const nx = (px - depot.x) / long,
    ny = (py - depot.y) / long;
  const rx = px - live.cx,
    ry = py - live.cy;
  const w = radians(body.spin);
  const closing = (body.vx - w * ry) * nx + (body.vy + w * rx) * ny;
  if (closing < 0) {
    const c = rx * ny - ry * nx;
    const j = -closing / (1 / shape.mass + (c * c) / shape.inertia);
    body.vx += (j * nx) / shape.mass;
    body.vy += (j * ny) / shape.mass;
    body.spin += units((j * c) / shape.inertia);
  }
  const move = (deepest - SLACK) * 0.8;
  if (move > 0) {
    live.cx += nx * move;
    live.cy += ny * move;
    settle(live);
  }
  if (!isRock(body)) (body as Hull).touched = state.tick;
}

/** True when a hull or a rock laid out like this would overlap something solid. For placing new ships. */
export function blockedAt(state: State, body: Body, shape: Shape, but?: Body): boolean {
  const { x, y } = toWorld(body, shape.pivot, shape.centre);
  const live: Live = { body, shape, cx: x, cy: y, awake: false };
  if (wallsOf(state.world).some((s) => (body.x - s.x) ** 2 + (body.y - s.y) ** 2 < (s.radius + shape.radius) ** 2)) return true;
  for (const other of [...state.hulls, ...state.rocks]) {
    if (other === body || other === but || (!isRock(other) && !(other as Hull).parts.length)) continue;
    const there = shapeOf(other);
    if ((other.x - body.x) ** 2 + (other.y - body.y) ** 2 > (there.radius + shape.radius) ** 2) continue;
    const centre = toWorld(other, there.pivot, there.centre);
    if (overlap(live, { body: other, shape: there, cx: centre.x, cy: centre.y, awake: false })) return true;
  }
  return false;
}
/** Changes the speed and spin of a body as a push at its centre of mass and a twist would. */
export function shove(body: Body, ax: number, ay: number, turn: number) {
  body.vx += ax * 0.1;
  body.vy += ay * 0.1;
  body.spin += turn * 0.1;
}

/** The same clearance check for a proposed room and an emergency hatch. */
export function blockedCell(state: State, hull: Hull, at: Cell): boolean {
  if (wallsOf(state.world).some((s) => distance(at.x, at.y, s.x, s.y) < s.radius + CELL / 2)) return true;
  for (const other of [...state.hulls, ...state.rocks]) {
    if (other === hull || (!isRock(other) && !(other as Hull).parts.length)) continue;
    const shape = shapeOf(other);
    if (distance(at.x, at.y, other.x, other.y) > shape.radius + CELL) continue;
    const point = toHull(other, shape.pivot, at);
    if (shape.solid(Math.floor(point.x / CELL), Math.floor(point.y / CELL))) return true;
  }
  return false;
}

/** Check the proposed rectangle at the current pose, including a corner
 * grazing another moving grid. Test the two axes of each grid. A shared
 * edge is OK. Checking only cell centres misses oblique intersections. */
export function blockedRoom(state: State, hull: Hull, placed: Placed): boolean {
  const here = centreOf(placed);
  const at = toWorld(hull, hull.pivot, here);
  const { w, h } = boxOf(placed);
  const a = w * CELL / 2, b = h * CELL / 2;
  const reach = Math.sqrt(a * a + b * b);
  for (const wall of wallsOf(state.world)) {
    if (distance(wall.x, wall.y, at.x, at.y) >= wall.radius + reach) continue;
    const p = toHull(hull, hull.pivot, wall);
    const dx = Math.max(0, Math.abs(p.x - here.x) - a);
    const dy = Math.max(0, Math.abs(p.y - here.y) - b);
    if (dx * dx + dy * dy < wall.radius ** 2) return true;
  }
  for (const other of [...state.hulls, ...state.rocks]) {
    if (other === hull || (!isRock(other) && !(other as Hull).parts.length)) continue;
    const shape = shapeOf(other);
    if (distance(at.x, at.y, other.x, other.y) >= shape.radius + reach) continue;
    const p = toHull(other, shape.pivot, at);
    const c = cosine(hull.heading - other.heading), s = sine(hull.heading - other.heading);
    // Round-off from the two heading transforms must not turn tangency into overlap.
    const epsilon = 0.01;
    const rx = Math.abs(c) * a + Math.abs(s) * b - epsilon;
    const ry = Math.abs(s) * a + Math.abs(c) * b - epsilon;
    const r = CELL * (Math.abs(c) + Math.abs(s)) / 2 - epsilon;
    for (let x = Math.floor((p.x - rx) / CELL); x <= Math.floor((p.x + rx) / CELL); x++)
      for (let y = Math.floor((p.y - ry) / CELL); y <= Math.floor((p.y + ry) / CELL); y++) {
        if (!shape.solid(x, y)) continue;
        const dx = (x + 0.5) * CELL - p.x, dy = (y + 0.5) * CELL - p.y;
        if (Math.abs(dx * c + dy * s) < a + r && Math.abs(dy * c - dx * s) < b + r) return true;
      }
  }
  return false;
}
