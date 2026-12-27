import {
  ALL_ROUND,
  CELL,
  SPIN_DRAG,
  STEPS,
  TOP_SPIN,
  TURN,
  clamp,
  cosine,
  distance,
  dragAt,
  flipSpeed,
  handlingOf,
  headingTo,
  isProtected,
  nearestStation,
  sine,
  slowDown,
  speedFor,
  spotIn,
  toWorld,
  turnBetween,
  turnTime,
  wrapHeading,
  type Cell,
  type Handling,
  type Pose,
} from '../shared';
import { firstOnLine, inViewOf, spares } from './cover';
import { defOf, hullOf, loadOf, muzzle, partCentre, partOf, planOf, sip, working } from './hull';
import { digging } from './industry';
import { notify } from './notices';
import { rockShape, shove, wallsOf } from './physics';
import { goodIn } from './rocks';
import { bendSpeed, lengthOf, wayAround, type Round } from './route';
import { ARRIVE, HELD, PASS, REST, SLIDE } from './rules';
import { knownRock } from './sight';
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

/** One thing that pushes: a thruster along its nozzle or across it, or the flywheels. */
interface Act {
  part: Part | null;
  /** Push at full power in hull axes, and its turning push times the arm, all in cells a second squared. */
  x: number;
  y: number;
  t: number;
  /** The least it can give. The most is always 1. */
  low: number;
  side: boolean;
}
/** How far out the weight of a ship lies, in cells. Turning times this compares with pushing. */
const armOf = ({ inertia, mass }: Handling) => Math.sqrt(inertia / mass);

function actsOf(hull: Hull, handling: Handling): Act[] {
  const { mass, inertia, centre } = handling;
  const arm = armOf(handling);
  const { thrusters, commands } = planOf(hull);
  const acts: Act[] = [];
  // The flywheels come first, because they turn the ship without moving it.
  let gyro = 0;
  for (const c of commands) if (running(c)) gyro += defOf(c).gyro ?? 0;
  if (gyro) acts.push({ part: null, x: 0, y: 0, t: (gyro * arm) / inertia, low: -1, side: false });
  for (const part of thrusters) {
    if (!running(part)) continue;
    const { main, side } = defOf(part).thrust!;
    const { w, h } = defOf(part);
    const at = spotIn(part, { x: w / 2, y: h / 2 });
    const rx = at.x - centre.x,
      ry = at.y - centre.y;
    for (const [way, power, low] of [
      [STEPS[(part.rot + 2) % 4], main, -side / main],
      [STEPS[(part.rot + 3) % 4], side, -1],
    ] as const) {
      // Torque over inertia, times the arm: the same units as the push.
      const t = ((rx * way.y - ry * way.x) * power * arm) / inertia;
      acts.push({ part, x: (way.x * power) / mass, y: (way.y * power) / mass, t, low, side: low === -1 });
    }
  }
  return acts;
}

/**
 * What a ship can do without a side effect: push without turning, and turn
 * without moving. A lopsided ship, or one with all its thrusters at the back,
 * does much less of that than its thrusters add up to.
 */
export interface Clean {
  /** World units a second squared: ahead, to the right, astern and to the left. */
  push: readonly number[];
  /** Heading units a second squared. */
  turn: number;
  /** The same when it may be pushed to the side meanwhile, but not ahead or astern. */
  swerve: number;
  /**
   * How far beside its nose a lopsided ship pushes best without turning, in
   * heading units. Its big thruster turns it, and what holds against that
   * pushes it to the side. Everything together still goes one way, only not
   * where the nose points. 0 for a ship that pushes well straight ahead.
   */
  slant: number;
  /** World units a second squared that way. */
  along: number;
}
/** It counts as lopsided when it can use less than this share of its push ahead without turning. */
const LOPSIDED = 0.7;
/** The slants it looks at are this far apart, and go this many steps to either side. */
const SLANT = { step: TURN / 64, most: 8 };
/** This near to a point, and with the nose this far off, a ship that flies or turns badly first turns without moving. */
const STEADY = {
  lopsided: { far: 40 * CELL, off: TURN / 24 },
  slow: { far: 30 * CELL, off: TURN / 12 },
};
const cleans = new WeakMap<Hull, { revision: number; by: Map<string, Clean> }>();
export function cleanOf(hull: Hull, { mass }: Handling): Clean {
  let old = cleans.get(hull);
  if (old?.revision !== hull.revision) cleans.set(hull, (old = { revision: hull.revision, by: new Map() }));
  const { thrusters, commands } = planOf(hull);
  let key = '';
  for (const p of [...thrusters, ...commands]) key += running(p) ? 1 : 0;
  let clean = old.by.get(key);
  if (!clean) {
    // Worked out for the empty ship, so that it does not matter when that happens. Cargo makes all of it weaker by the same share.
    const empty = handlingOf(hull.parts, 0, (i) => running(hull.parts[i]));
    const acts = actsOf(hull, empty);
    const turn = (acts: Act[]) => ((Math.min(most(acts, 0, 0, 1), most(acts, 0, 0, -1)) / armOf(empty)) * TURN) / (2 * PI);
    const way = slantOf(acts, empty.ahead / CELL);
    clean = {
      push: [most(acts, 1, 0, 0), most(acts, 0, 1, 0), most(acts, -1, 0, 0), most(acts, 0, -1, 0)].map((n) => n * CELL * empty.mass),
      turn: turn(acts) * empty.mass,
      swerve: turn(acts.map((a) => ({ ...a, y: 0 }))) * empty.mass,
      slant: way.slant,
      along: way.push * CELL * empty.mass,
    };
    old.by.set(key, clean);
  }
  return { push: clean.push.map((n) => n / mass), turn: clean.turn / mass, swerve: clean.swerve / mass, slant: clean.slant, along: clean.along / mass };
}
function slantOf(acts: readonly Act[], ahead: number): { slant: number; push: number } {
  const straight = most(acts, 1, 0, 0);
  if (straight >= ahead * LOPSIDED) return { slant: 0, push: straight };
  let slant = 0,
    // A little more is not worth flying askew.
    best = straight * 1.2;
  for (let i = -SLANT.most; i <= SLANT.most; i++) {
    const way = i * SLANT.step,
      cos = cosine(way),
      sin = sine(way);
    const push = most(acts.map((a) => ({ ...a, x: a.x * cos + a.y * sin, y: a.y * cos - a.x * sin })), 1, 0, 0);
    if (push > best) {
      best = push;
      slant = way;
    }
  }
  return { slant, push: slant ? best : straight };
}
/**
 * The most that all of them together give in one direction (push ahead, push
 * across or turn) with nothing left over in the others. That is as much as the
 * weakest mix of the three directions allows, so it looks for that mix.
 */
function most(acts: readonly Act[], x: number, y: number, t: number): number {
  const give = (u: number, v: number) => {
    const wx = x || u,
      wy = y || (x ? u : v),
      wt = t || v;
    let sum = 0;
    for (const a of acts) {
      const share = a.x * wx + a.y * wy + a.t * wt;
      sum += share > 0 ? share : share * a.low;
    }
    return sum;
  };
  const lowest = (f: (n: number) => number) => {
    let from = -8,
      to = 8;
    for (let i = 0; i < 26; i++) {
      const a = from + (to - from) * 0.382,
        b = to - (to - from) * 0.382;
      if (f(a) < f(b)) to = b;
      else from = a;
    }
    return f((from + to) / 2);
  };
  return Math.max(0, lowest((u) => lowest((v) => give(u, v))));
}

export function runFlight(state: State) {
  for (const hull of state.hulls) {
    if (!hull.parts.length) continue;
    const { thrusters, choked } = planOf(hull);
    for (const t of choked) t.push = t.swing = 0;
    if (!thrusters.length) {
      if (hull.route[0]?.kind !== 'attack') hull.route = hull.route.filter((w) => w.kind === 'attack');
      continue;
    }
    const manned = piloted(state, hull);
    // Time without a pilot or without energy says nothing about what is in the way.
    if (hull.route.length && !(manned && thrusters.some(running))) delete hull.route[0].held;
    if (!manned) {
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
  /** Being in the right place matters, so it turns no harder than it can without moving. */
  careful?: boolean;
  /** It turns as hard as it can without a push ahead or astern, and drifts aside meanwhile. */
  swerve?: boolean;
}

function steer(state: State, hull: Hull, thrusters: Part[]) {
  const handling = handlingNow(hull);
  const [point] = hull.route;
  const wish = point ? follow(state, hull, point, handling) : settleDown(hull, handling);
  if (!wish && !hull.spin) {
    for (const t of thrusters) t.push = t.swing = 0;
    return;
  }
  let ax = wish?.ax ?? 0,
    ay = wish?.ay ?? 0,
    { turn } = handling;
  if (wish?.careful) {
    const clean = cleanOf(hull, handling);
    turn = clean.turn;
    // More than it can do cleanly would only push it somewhere else.
    const cos = cosine(hull.heading),
      sin = sine(hull.heading);
    const along = ax * cos + ay * sin,
      across = ay * cos - ax * sin;
    const share = Math.abs(along) / Math.max(1, clean.push[along > 0 ? 0 : 2]) + Math.abs(across) / Math.max(1, clean.push[across > 0 ? 1 : 3]);
    if (share > 1) {
      ax /= share;
      ay /= share;
    }
  }
  if (wish?.swerve) turn = cleanOf(hull, handling).swerve;
  const twist = turnFor(hull, wish?.heading ?? hull.heading, turn);
  // Asked for more than it has, it would also use what turns it a little and pushes it a lot.
  const most = turn + Math.abs(hull.spin) / SPIN_DRAG;
  drive(state, hull, thrusters, handling, ax, ay, wish?.careful || wish?.swerve ? clamp(twist, -most, most) : twist, wish?.careful ? 0.2 : 8);
}
/** How hard it can push one way as it lies, with enough left over to keep its nose where it is. `ux` and `uy` are one unit long. */
function pushTo(hull: Hull, { push }: Clean, ux: number, uy: number): number {
  const cos = cosine(hull.heading),
    sin = sine(hull.heading);
  // Between two directions both have to share.
  const x = ux * cos + uy * sin,
    y = uy * cos - ux * sin;
  return 1 / (Math.abs(x) / Math.max(20, push[x > 0 ? 0 : 2]) + Math.abs(y) / Math.max(20, push[y > 0 ? 1 : 3]));
}
/** First it only turns, as fast as it can without a push. Braking askew at the same time takes a long ship several times as long. */
const round = (hull: Hull, away: number, { ax, ay }: Pick<Wish, 'ax' | 'ay'>): Wish =>
  Math.abs(turnBetween(hull.heading, away)) > TURN / 10 ? { ax: 0, ay: 0, heading: away, careful: true } : { ax, ay, heading: away, careful: true };
/** Slower than this it is not worth turning round. */
const CRAWL = 4 * CELL;
/**
 * With nothing to do, a ship that still moves brakes until it lies still. A fast one turns its strongest push against the way
 * if that takes less time.
 */
function settleDown(hull: Hull, handling: Handling): Wish | null {
  if (!hull.vx && !hull.vy) return null;
  const rest = { ax: -hull.vx / 0.25, ay: -hull.vy / 0.25 };
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  if (speed > CRAWL) {
    const clean = cleanOf(hull, handling);
    const away = wrapHeading(headingTo(-hull.vx, -hull.vy) - clean.slant);
    const about = turnTime(Math.abs(turnBetween(hull.heading, away)), clean.turn);
    const kept = speed / (1 + dragAt(speed) * about);
    if (about + slowDown(kept, 0, clean.along * CARE).seconds < slowDown(speed, 0, pushTo(hull, clean, -hull.vx / speed, -hull.vy / speed) * CARE).seconds)
      return round(hull, away, rest);
  }
  return { ...rest, heading: hull.heading, careful: true };
}
/**
 * The speed to have this far from the end, to come to rest there. Far out it
 * brakes evenly. Near the end the speed falls with the distance, `keen` times
 * it a second, so that it neither runs past nor has to come back.
 */
function easing(far: number, brake: number, keen: number): number {
  const soft = brake / keen;
  return Math.sqrt(2 * brake * far + soft * soft) - soft;
}
/** How hard it brakes at that speed to keep to it. */
const slowing = (pace: number, brake: number, keen: number) => (brake * pace) / (pace + brake / keen);
/** With less push than this, in world units a second squared, every movement takes a ship all that it has. */
const WEAK = 300;
/** The share of its push that it brakes with. A weak one needs a good part of it for the turn as well. */
const sparing = (push: number, turn: number) => (push < WEAK && turn > TURN / 32 ? REACH.brake / 2 : REACH.brake);
/** Coming to rest at a place it uses this much of its weakest push, and closes in this share of the distance a second. */
const REACH = { brake: 0.7, keen: 1.1 };
/** Turning push that swings the nose round quickly and stops it there. */
function turnFor(hull: Hull, heading: number, turn: number): number {
  const off = turnBetween(hull.heading, heading);
  const fastest = Math.min(TOP_SPIN * 0.9, easing(Math.abs(off), turn * 0.55, 2));
  const want = off < 0 ? -fastest : fastest;
  return (want - hull.spin) / 0.3 + hull.spin / SPIN_DRAG;
}

/** Shares a wanted push and turn out over the thrusters, as well as they can give it. */
function drive(
  state: State,
  hull: Hull,
  thrusters: Part[],
  handling: Handling,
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
  const arm = armOf(handling);
  const twist = ((turn * 2 * PI) / TURN) * arm;
  for (const part of thrusters) if (!running(part)) part.push = part.swing = 0;
  const acts = actsOf(hull, handling).map((a) => ({ ...a, u: !a.part ? 0 : a.side ? a.part.swing : a.part.push }));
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
    // Only what its company can see leads it, never where the rock really is.
    const rock = knownRock(state, hull.owner, point.target);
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

  const last = point.kind !== 'move' || hull.route.length === 1;
  if (!last) {
    // A point on the way is passed, not stopped at. It may also slip by at a small distance.
    const leaving = (goal.x - now.x) * hull.vx + (goal.y - now.y) * hull.vy < 0;
    if (far < PASS.near || (far < PASS.missed && leaving && speed > CELL)) {
      next(state, hull);
      return follow(state, hull, hull.route[0], handling);
    }
  }
  const visit = point.kind === 'move' || point.kind === 'depot';
  const still = speed < REST.slow && Math.abs(hull.spin) < REST.spin;
  const waited = point.held ? state.tick - point.held.since : 0;
  if (visit) {
    if (last && far < REST.near && turned < REST.turned && still) {
      if (hull.route.length === 1) notify(state, hull.owner, { code: 'arrived', urgent: false, ship: hull.id });
      next(state, hull);
      return settleDown(hull, handling);
    }
    // It lies still short of the place although its thrusters run: something holds it, or it cannot turn or push that way.
    if (still && waited > HELD.still) return giveUp(state, hull);
  } else if (far < ARRIVE.near * 3 && speed < ARRIVE.slow) {
    // Good enough when it cannot get any closer without a lot of fuss.
    if ((far < ARRIVE.near && turned < ARRIVE.turned) || (waited > 40 && turned < ARRIVE.turned * 3)) {
      if (point.kind === 'mine') {
        const rock = knownRock(state, hull.owner, point.target)!;
        if (!digging(hull) && !(state.tick % 10) && waited > 40 && !reachable(hull, rock)) return next(state, hull);
        point.held ??= { since: state.tick, x: hull.x, y: hull.y };
      }
      return hold(hull, point, handling);
    }
  }
  if (stuck(state, hull, point, far)) return giveUp(state, hull);

  if (point.kind !== 'attack' || far > 6 * CELL) {
    const away = backOff(state, hull, point, now, goal);
    if (away) return away;
  }
  let arrive = 0,
    most = Infinity;
  if (far > 6 * CELL || !last) {
    if (!point.way || state.tick % LOOK === hull.id % LOOK) point.way = findWay(state, hull, point, now, goal);
    // The goal may have moved a little since.
    const way = [...point.way.slice(0, -1), goal];
    arrive = bendsAhead(hull, now, way, handling);
    most = dodging(state, hull, now, way[0], goal, handling);
    if (way.length > 1) {
      delete point.slide;
      return cruise(hull, now, way[0], handling, point, null, Math.max(2 * CELL, arrive), false, most);
    }
    if (!last) return cruise(hull, now, goal, handling, point, null, Math.max(2 * CELL, arrive), true, most);
  } else {
    delete point.way;
    delete point.tight;
  }
  // It slides into place from where it is slow enough to stop in time.
  let brake = far > 1 ? pushTo(hull, cleanOf(hull, handling), (now.x - goal.x) / far, (now.y - goal.y) / far) : 1;
  brake *= sparing(brake, turned);
  const pace = Math.min(6 * CELL, easing(far, brake, REACH.keen));
  if (far > SLIDE * 1.2 || speed > pace + 3 * CELL) delete point.slide;
  else if (far < SLIDE && speed < pace + CELL / 2) point.slide = true;
  if (point.slide) {
    point.braking = false;
    const ux = far > 1 ? (goal.x - now.x) / far : 0,
      uy = far > 1 ? (goal.y - now.y) / far : 0;
    // It brakes in step with the pace that it should have, not only once it is too fast.
    const less = pace < 6 * CELL && speed > pace * 0.8 ? slowing(pace, brake, REACH.keen) : 0;
    return {
      ax: (ux * pace - hull.vx) / 0.5 + hull.vx * dragAt(speed) - ux * less,
      ay: (uy * pace - hull.vy) / 0.5 + hull.vy * dragAt(speed) - uy * less,
      heading,
      careful: true,
    };
  }
  return cruise(hull, now, goal, handling, point, heading, 0, true, most);
}
/** How fast it may come to the first of these points, to get round it and all that follow, and stop at the end of the route. */
function bendsAhead(hull: Hull, now: Cell, way: readonly Cell[], handling: Handling): number {
  // A few points of the route are enough: by then it could stop.
  const points = [now, ...way, ...hull.route.slice(1, 4)];
  const bend = (clumsy(hull, handling) ? handling.astern : handling.ahead) * 0.5;
  const ends = hull.route.length <= 4 || hull.route.slice(0, 4).some((w) => w.kind !== 'move');
  const clean = cleanOf(hull, handling);
  const weak = Math.max(200, clean.push[2] * CARE);
  const about = turnTime(TURN / 2, clean.turn);
  let until = ends ? 0 : Infinity;
  for (let i = points.length - 2; i > 0; i--) {
    const here = points[i],
      then = points[i + 1];
    const leg = distance(here.x, here.y, then.x, then.y);
    if (until !== Infinity) {
      const direct = speedFor(leg, until, weak);
      // Before the end it may also turn right round and use its strongest push.
      until = i === points.length - 2 ? Math.max(direct, flipSpeed(leg, until, clean.along * CARE, about)) : direct;
    }
    until = Math.min(until, bendSpeed(points[i - 1], here, then, bend, 4 * CELL));
  }
  return until;
}
/** The share of a push that its thrusters can keep up for so long, `part` of their full one, with what is in them and what bots bring at the moment. */
function lasting(hull: Hull, seconds: number, part = 1): number {
  let use = 0,
    have = 0;
  for (const t of planOf(hull).thrusters) {
    if (!running(t)) continue;
    use += defOf(t).energy!.use * part;
    have += t.energy;
  }
  if (!use || seconds <= 0) return 1;
  const brought = hull.used.reduce((a, b) => a + b, 0) / 10;
  return clamp((have + brought * seconds) / (use * seconds), 0.3, 1);
}

/** Whether it hardly turns without moving, like with a single big thruster at the back. */
const clumsy = (hull: Hull, handling: Handling) => cleanOf(hull, handling).turn < handling.turn * 0.4;

/** Up to this speed any ship gets out of the way of anything in time. */
const NIMBLE = 10 * CELL;
/** It counts on this much more time than it needs to dodge. */
const EARLY = 1.3;
/**
 * How fast it may be so that it still gets past whatever its present movement leads to, on the side that its way goes. To push
 * itself aside it first has to turn its nose there. A slow ship does all of that in a moment.
 */
function dodging(state: State, hull: Hull, now: Cell, next: Cell, goal: Cell, handling: Handling): number {
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  if (speed < NIMBLE) return Infinity;
  const ux = hull.vx / speed,
    uy = hull.vy / speed;
  const clean = cleanOf(hull, handling);
  const swing = turnTime(TURN / 4, clean.turn);
  const push = Math.max(200, clean.along * CARE);
  // 1 when the way leads to its right, -1 when it leads to its left.
  const side = (next.x - now.x) * -uy + (next.y - now.y) * ux < 0 ? -1 : 1;
  const far = distance(goal.x, goal.y, now.x, now.y);
  let most = Infinity;
  for (const o of solids(state, hull, MARGINS[1])) {
    const { x, y } = o;
    // It comes to rest before anything that lies beside or behind the end of its way.
    const r = Math.min(o.r, distance(x, y, goal.x, goal.y) - 1);
    const dx = x - now.x,
      dy = y - now.y;
    const along = dx * ux + dy * uy,
      across = dy * ux - dx * uy;
    if (along <= 0 || Math.abs(across) >= r) continue;
    const until = along - Math.sqrt(r * r - across * across);
    // Already beside it, closer than it likes. The way out is slow anyway.
    if (until <= 0 || until >= far) continue;
    most = Math.min(most, until / ((swing + Math.sqrt((2 * (r + side * across)) / push)) * EARLY));
  }
  return Math.max(NIMBLE * 0.8, most);
}

/** Movement aside that matters in full to a ship that turns badly. Less of it matters by its share. */
const DRIFT = 1.5 * CELL;
/** Flies towards a point as fast as it can while it still gets there no faster than `arrive`. */
function cruise(
  hull: Hull,
  now: Cell,
  goal: Cell,
  handling: Handling,
  point: Waypoint,
  final: number | null,
  arrive: number,
  /** It may turn round to brake with its strongest push. */
  mayFlip: boolean,
  /** No faster than this, whatever lies ahead. */
  most: number,
): Wish {
  const far = Math.max(1, distance(goal.x, goal.y, now.x, now.y));
  const ux = (goal.x - now.x) / far,
    uy = (goal.y - now.y) / far;
  const closing = hull.vx * ux + hull.vy * uy;
  // Speed across the line to the goal, which only leads past it.
  const aside = hull.vy * ux - hull.vx * uy;
  const clean = cleanOf(hull, handling);
  const drag = dragAt(Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy));
  const slow = clumsy(hull, handling);
  // One that turns badly and drifts aside needs the time to turn round before it is there. Else it slides past beside the place,
  // again and again.
  if (slow || clean.slant) {
    const about = turnTime(TURN / 2, slow ? clean.swerve : clean.turn) * Math.min(1, Math.abs(aside) / DRIFT);
    most = Math.min(most, Math.max(2 * CELL, far / Math.max(0.1, about)));
  }
  const top = Math.max(CELL, Math.min(most, handling.speed * 0.96));
  const room = Math.max(0, far - (arrive ? 1 : 3) * CELL);
  // It may keep its nose ahead and slow down with what pushes backwards. Close to the end that gets gentler.
  let weak = Math.max(20, clean.push[2] * sparing(clean.push[2], final === null ? 0 : Math.abs(turnBetween(hull.heading, final))));
  weak *= lasting(hull, slowDown(Math.max(0, closing), arrive, weak).seconds, clean.push[2] / Math.max(1, handling.ahead));
  weak = Math.max(clean.push[2] < WEAK ? 20 : 100, weak);
  const least = speedFor(room, arrive, weak);
  const even = room > 0 ? Math.max(weak, (least * least) / (2 * room)) : weak;
  const gently = arrive ? least : easing(far, even, REACH.keen);
  // Or it turns right round and slows down with its strongest push. That has to begin early enough for the turn as well.
  let hard = 0,
    main = 0;
  if (mayFlip) {
    const away = wrapHeading(headingTo(-ux, -uy) - clean.slant);
    const about = point.braking ? 0 : turnTime(Math.abs(turnBetween(hull.heading, away)), slow ? clean.swerve : clean.turn);
    const still = Math.max(0, closing);
    const kept = 1 / (1 + drag * about);
    const glide = still * about * ((1 + kept) / 2);
    main = clean.along * CARE;
    main *= lasting(hull, slowDown(still * kept, arrive, main).seconds);
    hard = flipSpeed(room, arrive, main, about);
    if (!point.braking) {
      // Whichever gets it there first, lying the way that it should in the end.
      const back = slowDown(still, arrive, weak),
        strong = slowDown(still * kept, arrive, main);
      const rest = (from: number) => (final === null ? 0 : turnTime(Math.abs(turnBetween(from, final)), clean.turn));
      const pass = Math.max(CELL, still);
      const direct = Math.max(0, room - back.far) / pass + back.seconds + rest(hull.heading);
      const flip = Math.max(0, room - glide - strong.far) / pass + about + strong.seconds + rest(away);
      if (!(flip < direct || (back.far > room * 1.1 && glide + strong.far < back.far))) hard = 0;
    }
  }
  const pace = Math.min(top, Math.max(gently, hard + (arrive || !hard ? 0 : 0.8 * CELL)));
  if (!mayFlip) point.braking = false;
  else if (!point.braking && hard > gently && closing > pace && closing > 5 * CELL) point.braking = true;
  else if (point.braking && (closing < pace * 0.55 || closing < Math.max(2 * CELL, arrive))) point.braking = false;
  // It brakes in step with the pace that it should have, not only once it is too fast.
  let less = 0;
  if (closing > pace * 0.8 && pace < top) less = pace !== gently ? (point.braking ? main + closing * drag : 0) : arrive ? weak + closing * drag : slowing(pace, even, REACH.keen);
  const ax = (ux * pace - hull.vx) / 0.8 + hull.vx * drag - ux * less,
    ay = (uy * pace - hull.vy) / 0.8 + hull.vy * drag - uy * less;
  // The nose points at the goal, or straight away from it to brake, leaning against what leads aside.
  const lean = Math.max(6 * CELL, Math.abs(closing)) * (point.braking ? -1 : 1);
  // A lopsided ship points beside it, so that its whole push goes there.
  const { slant } = clean;
  let heading = wrapHeading(headingTo(ux * lean + uy * aside, uy * lean - ux * aside) - slant);
  // One that turns badly and is far too fast for where it is first gets rid of that speed, with its nose against it.
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  if (slow && !point.braking && speed > 2 * DRIFT && speed > pace * 1.5 && closing < speed * 0.7) heading = wrapHeading(headingTo(ux * pace - hull.vx, uy * pace - hull.vy) - slant);
  // A wide turn waits until the ship is slow, because its thrusters cannot brake and turn at once.
  if (final !== null && !point.braking && far < SLIDE && (Math.abs(turnBetween(hull.heading, final)) < TURN / 10 || Math.abs(closing) < 2 * CELL))
    heading = final;
  // Turning hard also pushes. With the nose far off that would carry it further the wrong way.
  const off = Math.abs(turnBetween(hull.heading, heading));
  if (point.braking && off > TURN / 10) return round(hull, heading, { ax, ay });
  // Turning hard would push it aside faster than its nose follows the goal, and near one it would fly round it for ever.
  const steady = heading === final ? null : slant ? STEADY.lopsided : slow ? STEADY.slow : null;
  if (steady && far < steady.far && off > steady.off) return { ax, ay, heading, careful: true };
  // It turns first and pushes then.
  if (slow && off > TURN / 12) {
    const share = Math.min(1, handling.astern / Math.max(1, distance(0, 0, ax, ay)));
    return { ax: ax * share, ay: ay * share, heading, swerve: true };
  }
  return { ax, ay, heading, careful: (final !== null && !point.braking && !arrive && far < 25 * CELL) || off > TURN / 12 };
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

function giveUp(state: State, hull: Hull): null {
  notify(state, hull.owner, { code: 'blocked', urgent: false, ship: hull.id }, 300);
  return next(state, hull);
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
  const list: Round[] = wallsOf(state.world).map(({ x, y, radius }) => ({ x, y, r: radius + own }));
  for (const rock of state.rocks) list.push({ x: rock.x, y: rock.y, r: rockShape(rock).radius + own });
  for (const other of state.hulls)
    if (other !== hull && other.parts.length) list.push({ x: other.x, y: other.y, r: planOf(other).radius + own });
  return list;
}
/**
 * How much longer a way with more room beside it may be than one with less. A ship on a way with little room changes
 * only for one that is clearly shorter.
 */
const DETOUR = { take: 1.5, change: 0.8 };
/**
 * The way with enough room beside it, unless there is none or it is a long way round. Then it is one with less room.
 * Between rocks the first kind can come and go with every step of the ship. Going by that alone, it would turn to and
 * fro between two ways and never leave.
 */
function findWay(state: State, hull: Hull, point: Waypoint, now: Cell, goal: Cell): Cell[] {
  // Nobody flies through the bolts of the quasar who has no business there.
  const { quasar } = state.world;
  const round = quasar && { x: quasar.x, y: quasar.y, r: quasar.reach + planOf(hull).radius };
  const avoid = round && [now, goal].every((p) => distance(p.x, p.y, round.x, round.y) > round.r) ? [round] : [];
  const find = (margin: number, before?: Cell[]) => wayAround(now, goal, [...solids(state, hull, margin), ...avoid], state.world.reach ?? state.world.radius, before);
  const long = (way: Cell[]) => lengthOf([now, ...way]);
  const wide = find(MARGINS[0], point.tight ? undefined : point.way);
  let way = wide;
  if (!wide || (wide.length > 1 && (point.tight || long(wide) > distance(now.x, now.y, goal.x, goal.y) * DETOUR.take))) {
    const tight = find(MARGINS[1], point.way);
    if (!wide || (tight && long(wide) > long(tight) * (point.tight ? DETOUR.change : DETOUR.take))) way = tight;
  }
  if (way && way !== wide) point.tight = true;
  else delete point.tight;
  // No way at all: it goes straight and pushes what is in front of it.
  return way ? way.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })) : [goal];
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
    if (other.id === rock.id || other === hull) continue;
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

/** A free place at a station, where bots can cross over. Null takes the nearest. */
export function depotSpot(state: State, hull: Hull, from: Cell, station: number | null): Pose {
  const depot = station === null ? nearestStation(state.world, from) : state.world.stations[station];
  const r = planOf(hull).radius;
  const far = depot.radius + r + 8 * CELL;
  const first = headingTo(from.x - depot.x, from.y - depot.y);
  const step = Math.round((TURN * (r + 4 * CELL)) / (PI * far));
  for (let i = 0; i < 40; i++) {
    const angle = wrapHeading(first + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step);
    const x = Math.round(depot.x + cosine(angle) * far),
      y = Math.round(depot.y + sine(angle) * far);
    // Neutral factories are not solid, but nobody has to lie on top of one.
    const factory = state.firms?.some(({ hull: f }) => distance(f.x, f.y, x, y) < r + planOf(f).radius + 2 * CELL);
    const taken = factory || state.hulls.some((h) => {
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
      if (isProtected(state.world, { x, y }) || distance(x, y, 0, 0) > (state.world.reach ?? state.world.radius)) continue;
      if (taken.some((o) => distance(x, y, o.x, o.y) < o.r) || !open(x, y, SPARE.pick)) continue;
      free.push({ x, y, far: distance(x, y, hull.x, hull.y) });
    }
  // The one it gets to soonest, around whatever lies in between and without turning back.
  free.sort((a, b) => a.far - b.far);
  let best: Cell | null = null,
    least = Infinity;
  for (const { x, y, far } of free) {
    if (far >= least) break;
    const way = wayAround(hull, { x, y }, taken, state.world.reach ?? state.world.radius);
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
