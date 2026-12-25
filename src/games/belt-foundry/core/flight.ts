import {
  ALL_ROUND,
  CELL,
  DRAG,
  SPIN_DRAG,
  STEPS,
  TOP_SPEED,
  TOP_SPIN,
  TURN,
  clamp,
  cosine,
  distance,
  handlingOf,
  headingTo,
  isProtected,
  sine,
  spotIn,
  toWorld,
  turnBetween,
  wrapHeading,
  type Cell,
  type Handling,
  type Pose,
} from '../shared';
import { firstOnLine, inViewOf, spares } from './cover';
import { defOf, hullOf, loadOf, muzzle, partCentre, partOf, planOf, sip, working } from './hull';
import { digging } from './industry';
import { notify } from './notices';
import { rockShape, shove } from './physics';
import { goodIn, rockOf } from './rocks';
import { bendSpeed, wayAround, type Round } from './route';
import { ARRIVE, HELD, SLIDE } from './rules';
import { piloted } from './staff';
import type { Hull, Part, Rock, State, Waypoint } from './state';

const PI = 3.141592653589793;
/** Pilots brake a little earlier than they have to. */
const CARE = 0.7;
/** Space left beside anything on the way, and what will do when there is no such way. */
const MARGINS = [5 * CELL, 1.5 * CELL];
/** Ticks between two looks for the best way. */
const LOOK = 5;
/** Places around a target that an attacker considers. */
const SPOTS = 24;
/** Room beside the line of fire: to pick a place, to stop on the way there, and to stay with it when things move. */
const SPARE = { pick: 3 * CELL, stop: 1.5 * CELL, keep: 0.5 * CELL };
/** Turning right round takes a ship about as long as flying this far. */
const ABOUT = 40 * CELL;

export const running = (part: Part) => working(part) && part.energy > 0;

/** How a hull handles right now, with its load and the thrusters that have energy. */
const known = new WeakMap<Hull, { key: string; value: Handling }>();
export function handlingNow(hull: Hull): Handling {
  const { thrusters, commands } = planOf(hull);
  let key = hull.revision + ':' + loadOf(hull) + ':';
  for (const t of thrusters) key += running(t) ? 1 : 0;
  for (const c of commands) key += running(c) ? 1 : 0;
  const old = known.get(hull);
  if (old?.key === key) return old.value;
  const value = handlingOf(hull.parts, loadOf(hull), (i) => running(hull.parts[i]));
  known.set(hull, { key, value });
  return value;
}

export function runFlight(state: State) {
  for (const hull of state.hulls) {
    if (!hull.parts.length) continue;
    const { thrusters } = planOf(hull);
    if (!thrusters.length) {
      if (hull.route[0]?.kind !== 'attack') hull.route = hull.route.filter((w) => w.kind === 'attack');
      continue;
    }
    if (!piloted(state, hull)) {
      for (const t of thrusters) t.push = t.swing = 0;
      continue;
    }
    steer(state, hull, thrusters);
  }
}

interface Wish {
  /** World acceleration, in world units a second squared. */
  ax: number;
  ay: number;
  heading: number;
  /** Stopping in the right place matters more than turning. */
  careful?: boolean;
}

function steer(state: State, hull: Hull, thrusters: Part[]) {
  const handling = handlingNow(hull);
  const [point] = hull.route;
  const wish = point ? follow(state, hull, point, handling) : settleDown(hull);
  const turn = turnFor(hull, wish?.heading ?? hull.heading, handling);
  if (!wish && !hull.spin) {
    for (const t of thrusters) t.push = t.swing = 0;
    return;
  }
  drive(state, hull, thrusters, handling, wish?.ax ?? 0, wish?.ay ?? 0, turn, wish?.careful ? 0.6 : 8);
}
/** With nothing to do, a ship that still moves brakes. */
function settleDown(hull: Hull): Wish | null {
  if (hull.vx * hull.vx + hull.vy * hull.vy < 250 * 250) return null;
  return { ax: -hull.vx, ay: -hull.vy, heading: hull.heading };
}
/** Turning push that swings the nose round quickly and stops it there. */
function turnFor(hull: Hull, heading: number, { turn }: Handling): number {
  const off = turnBetween(hull.heading, heading);
  if (Math.abs(off) < 200 && Math.abs(hull.spin) < 200) return -hull.spin;
  const fastest = Math.min(TOP_SPIN * 0.9, Math.sqrt(2 * turn * 0.55 * Math.abs(off)));
  const want = off < 0 ? -fastest : fastest;
  return (want - hull.spin) / 0.3 + hull.spin / SPIN_DRAG;
}

/** Shares a wanted push and turn out over the thrusters, as well as they can give it. */
function drive(
  state: State,
  hull: Hull,
  thrusters: Part[],
  { mass, inertia, centre }: Handling,
  ax: number,
  ay: number,
  turn: number,
  /** How much turning counts next to pushing. A ship that points the wrong way pushes the wrong way. */
  heavy: number,
) {
  const cos = cosine(hull.heading),
    sin = sine(hull.heading);
  // Everything in hull axes and cells. Turning counts by how far the ends of the ship move.
  const wx = (ax * cos + ay * sin) / CELL,
    wy = (-ax * sin + ay * cos) / CELL;
  const arm = Math.sqrt(inertia / mass);
  const twist = ((turn * 2 * PI) / TURN) * arm;
  const acts: { part: Part | null; x: number; y: number; t: number; low: number; side: boolean; u: number }[] = [];
  // The flywheels come first, because they turn the ship without moving it.
  let gyro = 0;
  for (const c of planOf(hull).commands) if (running(c)) gyro += defOf(c).gyro ?? 0;
  if (gyro) acts.push({ part: null, x: 0, y: 0, t: (gyro * arm) / inertia, low: -1, side: false, u: 0 });
  for (const part of thrusters) {
    if (!running(part)) {
      part.push = part.swing = 0;
      continue;
    }
    const { main, side } = defOf(part).thrust!;
    const { w, h } = defOf(part);
    const at = spotIn(part, { x: w / 2, y: h / 2 });
    const rx = at.x - centre.x,
      ry = at.y - centre.y;
    for (const [way, power, low] of [
      [STEPS[(part.rot + 2) % 4], main, -side / main],
      [STEPS[(part.rot + 3) % 4], side, -1],
    ] as const) {
      const x = (way.x * power) / mass,
        y = (way.y * power) / mass;
      // Torque over inertia, times the arm: the same units as the push.
      const t = ((rx * way.y - ry * way.x) * power * arm) / inertia;
      acts.push({ part, x, y, t, low, side: low === -1, u: low === -1 ? part.swing : part.push });
    }
  }
  let ex = -wx,
    ey = -wy,
    et = -twist;
  for (const a of acts) {
    ex += a.x * a.u;
    ey += a.y * a.u;
    et += a.t * a.u;
  }
  for (let round = 0; round < 6; round++)
    for (const a of acts) {
      const size = a.x * a.x + a.y * a.y + heavy * a.t * a.t + 0.002;
      const u = clamp(a.u - (a.x * ex + a.y * ey + heavy * a.t * et + 0.002 * a.u) / size, a.low, 1);
      const d = u - a.u;
      if (!d) continue;
      a.u = u;
      ex += a.x * d;
      ey += a.y * d;
      et += a.t * d;
    }
  let fx = 0,
    fy = 0,
    ft = 0;
  for (const a of acts) {
    // A push too weak to matter is not worth the energy.
    if (Math.abs(a.u) < 0.04) a.u = 0;
    if (a.part) {
      if (a.side) a.part.swing = a.u;
      else a.part.push = a.u;
    }
    fx += a.x * a.u;
    fy += a.y * a.u;
    ft += a.t * a.u;
  }
  for (const part of thrusters) {
    const work = Math.abs(part.push) + Math.abs(part.swing) * 0.4;
    if (work) sip(state, hull, part, defOf(part).energy!.use * Math.min(1, work));
  }
  shove(
    hull,
    (fx * cos - fy * sin) * CELL,
    (fx * sin + fy * cos) * CELL,
    ((ft / arm) * TURN) / (2 * PI),
  );
}

// --- Orders ---

/** World place of a hull's centre of mass, now or in another pose. */
const middleOf = (hull: Hull, pose: Pose, { centre }: Handling) =>
  toWorld(pose, hull.pivot, { x: centre.x * CELL, y: centre.y * CELL });

function follow(state: State, hull: Hull, point: Waypoint, handling: Handling): Wish | null {
  if (point.kind === 'mine') {
    const rock = rockOf(state, point.target);
    if (!rock) return next(state, hull);
    // It stays where it is for as long as its drills have something to cut.
    if (digging(hull) && closeTo(hull, point)) {
      delete point.held;
      return hold(hull, point, handling);
    }
    if (state.tick % 20 === hull.id % 20 || point.heading === null) Object.assign(point, mineSpot(state, hull, rock));
  }
  if (point.kind === 'attack') {
    const done = pursue(state, hull, point);
    if (done) return next(state, hull);
  }
  const heading = point.heading ?? headingTo(point.x - hull.x, point.y - hull.y);
  if (point.heading === null) point.heading = heading;
  const goal = middleOf(hull, { x: point.x, y: point.y, heading }, handling);
  const now = middleOf(hull, hull, handling);
  const far = distance(goal.x, goal.y, now.x, now.y);
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  const turned = Math.abs(turnBetween(hull.heading, heading));

  if (far < ARRIVE.near * 3 && speed < ARRIVE.slow) {
    const exact = far < ARRIVE.near && turned < ARRIVE.turned;
    // Good enough when it cannot get any closer without a lot of fuss.
    const waited = point.held ? state.tick - point.held.since : 0;
    if (exact || (waited > 40 && turned < ARRIVE.turned * 3)) {
      if (point.kind === 'attack') return hold(hull, point, handling);
      if (point.kind === 'mine') {
        const rock = rockOf(state, point.target)!;
        if (!digging(hull) && !(state.tick % 10) && waited > 40 && !reachable(hull, rock)) return next(state, hull);
        point.held ??= { since: state.tick, x: hull.x, y: hull.y };
        return hold(hull, point, handling);
      }
      if (hull.route.length === 1) notify(state, hull.owner, { code: 'arrived', urgent: false, ship: hull.id });
      return next(state, hull);
    }
  }
  if (stuck(state, hull, point, far)) {
    notify(state, hull.owner, { code: 'blocked', urgent: false, ship: hull.id }, 300);
    return next(state, hull);
  }

  const last = point.kind !== 'move' || hull.route.length === 1;
  if (point.kind !== 'attack' || far > 6 * CELL) {
    const away = backOff(state, hull, point, now, goal);
    if (away) return away;
  }
  if (far > 6 * CELL) {
    if (!point.way || state.tick % LOOK === hull.id % LOOK) point.way = findWay(state, hull, now, goal, point.way);
    // The goal may have moved a little since.
    const [bend, after = goal] = point.way;
    if (point.way.length > 1) {
      let slowest = Infinity;
      for (let i = point.way.length - 2; i >= 0; i--) {
        const here = point.way[i],
          then = point.way[i + 1];
        const leg = distance(here.x, here.y, then.x, then.y);
        const push = i === point.way.length - 2 && last ? handling.ahead * 0.5 : Math.max(200, handling.astern * CARE);
        const until = i === point.way.length - 2 && !last ? Infinity : i === point.way.length - 2 ? 0 : slowest;
        slowest = Math.min(
          bendSpeed(i ? point.way[i - 1] : now, here, then, handling.ahead * 0.5, 4 * CELL),
          Math.sqrt(until * until + 2 * push * leg),
        );
      }
      void after;
      return cruise(hull, now, bend, handling, point, null, Math.max(2 * CELL, slowest));
    }
  } else delete point.way;
  if (far < 9 * CELL && speed < 4 * CELL) {
    // The last bit, gently and already facing the right way.
    point.braking = false;
    const pace = Math.min(2.5 * CELL, far * 0.45);
    const ux = far > 1 ? (goal.x - now.x) / far : 0,
      uy = far > 1 ? (goal.y - now.y) / far : 0;
    return {
      ax: (ux * pace - hull.vx) / 0.8 + hull.vx / DRAG,
      ay: (uy * pace - hull.vy) / 0.8 + hull.vy / DRAG,
      heading: turned < TURN / 10 || speed < 1.5 * CELL ? heading : hull.heading,
      careful: true,
    };
  }
  return cruise(hull, now, goal, handling, point, heading, last ? 0 : Infinity);
}

/** Flies towards a point as fast as it can while it still gets there no faster than `arrive`. */
function cruise(
  hull: Hull,
  now: Cell,
  goal: Cell,
  handling: Handling,
  point: Waypoint,
  final: number | null,
  arrive: number,
): Wish {
  const far = Math.max(1, distance(goal.x, goal.y, now.x, now.y));
  const ux = (goal.x - now.x) / far,
    uy = (goal.y - now.y) / far;
  const { ahead, astern, turn } = handling;
  const closing = hull.vx * ux + hull.vy * uy;
  // Speed across the line to the goal, which only leads past it.
  const aside = hull.vy * ux - hull.vx * uy;
  const most = Math.max(CELL, Math.min(TOP_SPEED, ahead * DRAG) * 0.96);
  let pace = most;
  if (!arrive) {
    const room = Math.max(0, far - 3 * CELL);
    // Either slow down with the weak push backwards, or turn round first and use the strong one.
    const flip = turn ? 2 * Math.sqrt(TURN / 2 / (turn * 0.55)) : 0;
    const gently = Math.sqrt(2 * Math.max(200, astern * CARE) * room);
    const hard = Math.sqrt(2 * Math.max(200, ahead * CARE) * Math.max(0, room - (point.braking ? 0 : closing * flip)));
    pace = Math.min(most, Math.max(gently, hard) + 0.8 * CELL);
    if (!point.braking && hard > gently && closing > pace && closing > 5 * CELL) point.braking = true;
    else if (point.braking && (closing < pace * 0.55 || closing < 2 * CELL)) point.braking = false;
  } else {
    point.braking = false;
    pace = Math.min(most, Math.sqrt(arrive * arrive + 2 * Math.max(200, astern * CARE) * Math.max(0, far - CELL)));
  }
  const ax = (ux * pace - hull.vx) / 0.8 + hull.vx / DRAG,
    ay = (uy * pace - hull.vy) / 0.8 + hull.vy / DRAG;
  // The nose points at the goal, or straight away from it to brake, leaning against what leads aside.
  const lean = Math.max(6 * CELL, Math.abs(closing)) * (point.braking ? -1 : 1);
  let heading = headingTo(ux * lean + uy * aside, uy * lean - ux * aside);
  // A wide turn waits until the ship is slow, because its thrusters cannot brake and turn at once.
  if (final !== null && !point.braking && far < SLIDE && (Math.abs(turnBetween(hull.heading, final)) < TURN / 10 || Math.abs(closing) < 2 * CELL))
    heading = final;
  return { ax, ay, heading, careful: final !== null && !point.braking && !arrive && far < 25 * CELL };
}
/** Stays at its place against anything that pushes it. */
function hold(hull: Hull, point: Waypoint, handling: Handling): Wish {
  const heading = point.heading ?? hull.heading;
  const goal = middleOf(hull, { x: point.x, y: point.y, heading }, handling);
  const now = middleOf(hull, hull, handling);
  const dx = goal.x - now.x,
    dy = goal.y - now.y;
  const far = Math.sqrt(dx * dx + dy * dy);
  const pull = far > CELL ? 0.3 : 0;
  return { ax: (dx * pull - hull.vx) / 0.9, ay: (dy * pull - hull.vy) / 0.9, heading };
}
const closeTo = (hull: Hull, { x, y }: Waypoint) => distance(hull.x, hull.y, x, y) < 25 * CELL;

function next(state: State, hull: Hull): null {
  const [done] = hull.route.splice(0, 1);
  if (done?.kind === 'attack') hull.target = null;
  void state;
  return null;
}

/** Notices when something solid keeps a ship from getting anywhere. */
function stuck(state: State, hull: Hull, point: Waypoint, far: number): boolean {
  const { held } = point;
  if (!held || distance(held.x, held.y, hull.x, hull.y) > HELD.far) {
    point.held = { since: state.tick, x: hull.x, y: hull.y };
    return false;
  }
  if (state.tick - held.since < HELD.wait || far < 9 * CELL) return false;
  return hull.touched !== null && state.tick - hull.touched < 30 && point.kind !== 'attack';
}

/** Everything solid that a ship has to keep clear of, as circles its middle must not enter. */
function solids(state: State, hull: Hull, margin: number): Round[] {
  const own = planOf(hull).radius + margin;
  const { depot } = state.world;
  const list: Round[] = [{ x: depot.x, y: depot.y, r: depot.radius + own }];
  for (const rock of state.rocks) list.push({ x: rock.x, y: rock.y, r: rockShape(rock).radius + own });
  for (const other of state.hulls)
    if (other !== hull && other.parts.length) list.push({ x: other.x, y: other.y, r: planOf(other).radius + own });
  return list;
}
function findWay(state: State, hull: Hull, now: Cell, goal: Cell, before?: Cell[]): Cell[] {
  for (const margin of MARGINS) {
    const way = wayAround(now, goal, solids(state, hull, margin), state.world.radius, before);
    if (way) return way.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));
  }
  // No way at all. It goes straight and pushes what is in front of it.
  return [goal];
}
/** Right beside something it wants to get away from, a ship first slides clear of it and only then turns. */
function backOff(state: State, hull: Hull, point: Waypoint, now: Cell, goal: Cell): Wish | null {
  const own = planOf(hull).radius;
  let x = 0,
    y = 0;
  for (const o of solids(state, hull, 0)) {
    const dx = now.x - o.x,
      dy = now.y - o.y;
    if (Math.abs(dx) >= o.r || Math.abs(dy) >= o.r) continue;
    const far = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    if (far >= o.r || distance(goal.x, goal.y, o.x, o.y) < o.r + CELL) continue;
    const deep = (o.r - far) / own;
    x += (dx / far) * deep;
    y += (dy / far) * deep;
  }
  const long = Math.sqrt(x * x + y * y);
  if (long < 0.05) {
    delete point.off;
    return null;
  }
  // When that leads nowhere it tries the usual way for a while.
  point.off ??= state.tick;
  if ((state.tick - point.off) % 200 >= 100) return null;
  const pace = 3 * CELL;
  return {
    ax: ((x / long) * pace - hull.vx) / 0.8,
    ay: ((y / long) * pace - hull.vy) / 0.8,
    heading: hull.heading,
  };
}

// --- Where to stand ---

/** The way most of a hull's drills or guns face, in quarter turns, and the middle of their fronts in cells. */
function facing(parts: readonly Part[]): { rot: number; x: number; y: number } | null {
  if (!parts.length) return null;
  const by = [0, 1, 2, 3].map((rot) => parts.filter((p) => p.rot === rot));
  const most = by.reduce((a, b) => (b.length > a.length ? b : a));
  let x = 0,
    y = 0;
  for (const p of most) {
    const { w, h } = defOf(p);
    const at = spotIn(p, { x: w, y: h / 2 });
    x += at.x / most.length;
    y += at.y / most.length;
  }
  return { rot: most[0].rot, x, y };
}
/** Pose with the drills a few cells in front of the nearest part of a rock where the ship has room. */
export function mineSpot(state: State, hull: Hull, rock: Rock): Pose {
  const { drills, radius } = planOf(hull);
  const face = facing(drills.filter(working)) ?? facing(drills);
  const shape = rockShape(rock);
  const cos = cosine(rock.heading),
    sin = sine(rock.heading);
  const middle = toWorld(rock, shape.pivot, shape.centre);
  const near: Round[] = [];
  for (const other of [...state.rocks, ...state.hulls]) {
    if (other === rock || other === hull) continue;
    const r = 'rows' in other ? rockShape(other).radius : other.parts.length ? planOf(other).radius : 0;
    if (r && distance(other.x, other.y, rock.x, rock.y) < shape.radius + 2 * radius + r) near.push({ x: other.x, y: other.y, r: r + radius });
  }
  /** Puts the fronts of the drills just before a cell, on the line that comes out of the rock at an angle. */
  const pose = (x: number, y: number): Pose => {
    let dx = x - middle.x,
      dy = y - middle.y;
    if (!near.length) {
      // With all the room in the world it comes in the way it already is.
      dx = hull.x - middle.x;
      dy = hull.y - middle.y;
    }
    const long = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    dx /= long;
    dy /= long;
    const heading = wrapHeading(headingTo(-dx, -dy) - ((face?.rot ?? 0) * TURN) / 4);
    const gap = 4.5 * CELL;
    const front = { x: x + dx * gap, y: y + dy * gap };
    if (!face) return { x: Math.round(front.x + dx * radius), y: Math.round(front.y + dy * radius), heading };
    // The pivot belongs where the fronts of the drills come out at that point.
    const c = cosine(heading),
      s = sine(heading);
    const ox = hull.pivot.x - face.x * CELL,
      oy = hull.pivot.y - face.y * CELL;
    return { x: Math.round(front.x + ox * c - oy * s), y: Math.round(front.y + ox * s + oy * c), heading };
  };
  const ore = rock.rows.some((r) => [...r].some((c) => goodIn(c.charCodeAt(0)) >= 0));
  let best = pose(rock.x, rock.y),
    least = Infinity;
  for (const c of shape.rim) {
    const lx = c.x - shape.pivot.x,
      ly = c.y - shape.pivot.y;
    const x = rock.x + lx * cos - ly * sin,
      y = rock.y + lx * sin + ly * cos;
    // Going for the side with ore is worth a few cells more.
    const rich = ore && goodIn(rock.rows[Math.floor(c.y / CELL)].charCodeAt(Math.floor(c.x / CELL))) >= 0;
    let far = distance(x, y, hull.x, hull.y) - (rich ? 3 * CELL : 0);
    if (far >= least) continue;
    const spot = pose(x, y);
    for (const o of near) far += 6 * Math.max(0, o.r - distance(spot.x, spot.y, o.x, o.y));
    if (far < least) {
      least = far;
      best = spot;
    }
  }
  return best;
}
/** Whether standing beside a rock again would give the drills anything. */
function reachable(hull: Hull, rock: Rock) {
  return planOf(hull).drills.some(working) && rockShape(rock).rim.length > 0;
}

/** A free place at the depot, where bots can cross over. */
export function depotSpot(state: State, hull: Hull, from: Cell): Pose {
  const { depot } = state.world;
  const r = planOf(hull).radius;
  const far = depot.radius + r + 8 * CELL;
  const first = headingTo(from.x - depot.x, from.y - depot.y);
  const step = Math.round((TURN * (r + 4 * CELL)) / (PI * far));
  for (let i = 0; i < 40; i++) {
    const angle = wrapHeading(first + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step);
    const x = Math.round(depot.x + cosine(angle) * far),
      y = Math.round(depot.y + sine(angle) * far);
    const taken = state.hulls.some((h) => {
      if (h === hull) return false;
      const [plan] = h.route.filter((w) => w.kind === 'depot');
      const room = r + planOf(h).radius + 2 * CELL;
      return distance(h.x, h.y, x, y) < room || (plan && distance(plan.x, plan.y, x, y) < room);
    });
    // It comes to rest broadside, ready to leave either way.
    if (!taken) return { x, y, heading: wrapHeading(angle + TURN / 4) };
  }
  return { x: Math.round(depot.x + cosine(first) * far * 1.6), y: Math.round(depot.y + sine(first) * far * 1.6), heading: first };
}

/** Keeps an attacker in range of its target and turned towards it. True when there is nothing left to chase. */
function pursue(state: State, hull: Hull, point: Waypoint): boolean {
  const contact = state.corps[hull.owner].contacts.find((c) => c.hull === point.target);
  const target = hullOf(state, point.target!);
  if (!contact || (!contact.live && !contact.marked)) return true;
  const guns = planOf(hull).guns.filter(working);
  if (!guns.length) return true;
  let at: Cell = contact;
  if (contact.live && target) {
    const part = partOf(target, point.aim!);
    if (!part) {
      notify(state, hull.owner, { code: 'targetGone', urgent: false, ship: hull.id });
      return true;
    }
    at = partCentre(target, part);
  }
  // Guns that turn all the way round do not mind where the ship points.
  const picky = guns.filter((g) => defOf(g).weapon!.arc < ALL_ROUND);
  const { rot } = facing(picky.length ? picky : guns)!;
  const bearing = guns.filter((g) => Math.abs(turnBetween((rot * TURN) / 4, (g.rot * TURN) / 4)) <= defOf(g).weapon!.arc);
  const range = Math.min(...guns.map((g) => defOf(g).weapon!.range)) * 0.8;
  const dx = hull.x - at.x,
    dy = hull.y - at.y;
  const far = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const heading = wrapHeading(headingTo(-dx, -dy) - (rot * TURN) / 4);
  // Close in to range, and back off only when far too close.
  const near = contact.live && far <= range && far >= range * 0.55;
  const stand = contact.live ? clamp(far, range * 0.55, range) : 0;
  const place = near
    ? { x: Math.round(hull.x), y: Math.round(hull.y) }
    : { x: Math.round(at.x + (dx / far) * stand), y: Math.round(at.y + (dy / far) * stand) };
  Object.assign(point, place, { heading });
  if (!contact.live) delete point.spot;
  else if (target) comeRound(state, hull, target, point, bearing, rot, at, range);
  return false;
}
/** Sends an attacker with a rock or a friend in its line of fire to the nearest place without one. */
function comeRound(state: State, hull: Hull, target: Hull, point: Waypoint, guns: readonly Part[], rot: number, at: Cell, range: number) {
  const seen = inViewOf(state, hull.owner);
  const own = planOf(hull).radius;
  const near = (body: Hull | Rock, radius: number) => distance(body.x, body.y, at.x, at.y) < range + own + radius && seen(body);
  const spared = spares(state, hull, target, true);
  const cover = [
    ...state.rocks.filter((r) => near(r, rockShape(r).radius)),
    ...state.hulls.filter((h) => h !== hull && h !== target && spared(h) && near(h, planOf(h).radius)),
  ];
  /** Whether all guns see the target from a place. `spare` asks for some room beside the line. */
  const open = (x: number, y: number, spare: number) => {
    const heading = wrapHeading(headingTo(at.x - x, at.y - y) - (rot * TURN) / 4);
    const far = Math.max(1, distance(x, y, at.x, at.y));
    const sx = (-(at.y - y) / far) * spare,
      sy = ((at.x - x) / far) * spare;
    return guns.every((gun) => {
      const from = muzzle({ x, y, heading, pivot: hull.pivot }, gun);
      return (spare ? [-1, 1] : [0]).every((side) => !firstOnLine(cover, { x: from.x + sx * side, y: from.y + sy * side }, at));
    });
  };
  const { spot } = point;
  if (open(point.x, point.y, spot ? SPARE.stop : 0)) {
    delete point.spot;
    return;
  }
  const take = ({ x, y }: Cell) => {
    point.x = Math.round(at.x + x);
    point.y = Math.round(at.y + y);
    point.heading = wrapHeading(headingTo(-x, -y) - (rot * TURN) / 4);
  };
  const look = state.tick % LOOK === hull.id % LOOK;
  if (spot && (!look || open(at.x + spot.x, at.y + spot.y, SPARE.keep))) return take(spot);
  if (!look) return;
  const taken = solids(state, hull, MARGINS[1]);
  const free: { x: number; y: number; far: number }[] = [];
  for (const share of [0.95, 0.75, 0.55])
    for (let i = 0; i < SPOTS; i++) {
      const angle = (i * TURN) / SPOTS;
      const x = at.x + cosine(angle) * range * share,
        y = at.y + sine(angle) * range * share;
      if (isProtected(state.world, { x, y }) || distance(x, y, 0, 0) > state.world.radius) continue;
      if (taken.some((o) => distance(x, y, o.x, o.y) < o.r) || !open(x, y, SPARE.pick)) continue;
      free.push({ x, y, far: distance(x, y, hull.x, hull.y) });
    }
  // The one it gets to soonest, around whatever lies in between and without turning back.
  free.sort((a, b) => a.far - b.far);
  let best: Cell | null = null,
    least = Infinity;
  for (const { x, y, far } of free) {
    if (far >= least) break;
    const way = wayAround(hull, { x, y }, taken, state.world.radius);
    if (!way) continue;
    let long = (Math.abs(turnBetween(hull.heading, headingTo(way[0].x - hull.x, way[0].y - hull.y))) * 2 * ABOUT) / TURN;
    way.forEach((p, i) => (long += distance(p.x, p.y, (way[i - 1] ?? hull).x, (way[i - 1] ?? hull).y)));
    if (long >= least) continue;
    least = long;
    best = { x: Math.round(x - at.x), y: Math.round(y - at.y) };
  }
  // With no such place it stays, and waits for the target to come out.
  if (!best) return void delete point.spot;
  point.spot = best;
  take(best);
}
