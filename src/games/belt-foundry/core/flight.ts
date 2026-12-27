import {
  ALL_ROUND,
  CELL,
  DRAG,
  SPIN_DRAG,
  STEPS,
  TOP_SPIN,
  TURN,
  TURNING,
  clamp,
  cosine,
  distance,
  dragAt,
  flipDown,
  flipSpeed,
  glide,
  handlingOf,
  headingTo,
  isProtected,
  nearestStation,
  sine,
  slowDown,
  spotIn,
  topSpeed,
  toWorld,
  turnBetween,
  turnTime,
  wrapHeading,
  type Cell,
  type Handling,
  type Pose,
  type Stretch,
} from '../shared';
import { firstOnLine, inViewOf, spares } from './cover';
import { defOf, hullOf, loadOf, muzzle, partCentre, partOf, planOf, sip, working } from './hull';
import { digging } from './industry';
import { notify } from './notices';
import { rockShape, shove, wallsOf } from './physics';
import { goodIn } from './rocks';
import { bendSpeed, lengthOf, wayAround, type Round } from './route';
import { ARRIVE, HELD, PASS, REST } from './rules';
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

/** One thing that acts on the ship: a thruster, which only ever pushes away from its nozzle, or the flywheels, which turn it either way. */
interface Act {
  part: Part | null;
  /** Push at full power in hull axes, and its turning push times the arm, all in cells a second squared. */
  x: number;
  y: number;
  t: number;
  /** The least it can give. The most is always 1. */
  low: 0 | -1;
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
  if (gyro) acts.push({ part: null, x: 0, y: 0, t: (gyro * arm) / inertia, low: -1 });
  for (const part of thrusters) {
    if (!running(part)) continue;
    const { main } = defOf(part).thrust!;
    const { w, h } = defOf(part);
    const at = spotIn(part, { x: w / 2, y: h / 2 });
    const way = STEPS[(part.rot + 2) % 4];
    // Torque over inertia, times the arm: the same units as the push.
    const t = (((at.x - centre.x) * way.y - (at.y - centre.y) * way.x) * main * arm) / inertia;
    acts.push({ part, x: (way.x * main) / mass, y: (way.y * main) / mass, t, low: 0 });
  }
  return acts;
}

/** One way in which a ship can push without turning. */
export interface Way {
  /** How far beside its nose it pushes that way, in heading units. */
  off: number;
  /** World units a second squared. */
  push: number;
}
/**
 * What a ship can do without a side effect: push without turning, and turn without moving. A lopsided ship, or one with all
 * its thrusters at the back, does much less of that than its thrusters add up to.
 */
export interface Clean {
  /** World units a second squared: ahead, to the right, astern and to the left. 0 where nothing pushes it. */
  push: readonly number[];
  /** Heading units a second squared. */
  turn: number;
  /** As much of that as its flywheels give, without any thruster. */
  wheels: number;
  /** Every way in which it can push, the best first. To push any other way it has to turn. */
  ways: readonly Way[];
}
/** It counts as lopsided when it can use less than this share of its push ahead without turning. */
const LOPSIDED = 0.7;
/** The slants it looks at are this far apart, and go this many steps to either side. */
const SLANT = { step: TURN / 64, most: 8 };
/** It flies along its nose unless it pushes this much harder some other way. Anything below that share of its best push is of no use. */
const RATHER = 1.3,
  USELESS = 0.08;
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
    const push = [most(acts, 1, 0, 0), most(acts, 0, 1, 0), most(acts, -1, 0, 0), most(acts, 0, -1, 0)].map((n) => n * CELL * empty.mass);
    const [wheels] = acts;
    clean = {
      push,
      wheels: wheels && !wheels.part ? ((wheels.t / armOf(empty)) * TURN * empty.mass) / (2 * PI) : 0,
      turn: ((Math.min(most(acts, 0, 0, 1), most(acts, 0, 0, -1)) / armOf(empty)) * TURN * empty.mass) / (2 * PI),
      ways: waysOf(push, slantOf(acts, empty.ahead / CELL), CELL * empty.mass),
    };
    old.by.set(key, clean);
  }
  return { push: clean.push.map((n) => n / mass), turn: clean.turn / mass, wheels: clean.wheels / mass, ways: clean.ways.map(({ off, push }) => ({ off, push: push / mass })) };
}
/**
 * How far beside its nose a lopsided ship pushes best without turning. Its big thruster turns it, and what holds against that
 * pushes it to the side. Everything together still goes one way, only not where the nose points.
 */
function slantOf(acts: readonly Act[], ahead: number): Way {
  const straight = most(acts, 1, 0, 0);
  if (straight >= ahead * LOPSIDED) return { off: 0, push: straight };
  let off = 0,
    // A little more is not worth flying askew.
    best = straight * 1.2;
  for (let i = -SLANT.most; i <= SLANT.most; i++) {
    const way = i * SLANT.step,
      cos = cosine(way),
      sin = sine(way);
    const push = most(acts.map((a) => ({ ...a, x: a.x * cos + a.y * sin, y: a.y * cos - a.x * sin })), 1, 0, 0);
    if (push > best) {
      best = push;
      off = way;
    }
  }
  return { off, push: off ? best : straight };
}
function waysOf(push: readonly number[], { off, push: along }: Way, scale: number): Way[] {
  const ways = push.map((p, i): Way => (i ? { off: (i * TURN) / 4, push: p } : { off, push: along * scale }));
  const best = Math.max(...ways.map((w) => w.push));
  const first = ways[0].push * RATHER >= best ? ways[0] : ways.find((w) => w.push === best)!;
  return [first, ...ways.filter((w) => w !== first && w.push > best * USELESS)];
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
  /** It turns as hard as it can, although the thrusters that turn it also push it along. */
  hard?: boolean;
  /** It is where it should be, so no thruster has to run only to turn it. */
  quiet?: boolean;
}

function steer(state: State, hull: Hull, thrusters: Part[]) {
  const handling = handlingNow(hull);
  const [point] = hull.route;
  const wish = point ? follow(state, hull, point, handling) : settleDown(hull, handling);
  if (!wish && !hull.spin) {
    for (const t of thrusters) t.push = t.swing = 0;
    return;
  }
  const clean = cleanOf(hull, handling);
  const turn = wish?.hard ? handling.turn : wish?.quiet && clean.wheels ? clean.wheels : clean.turn;
  // Asked for more than it has, it would also use what turns it a little and pushes it a lot.
  const twist = clamp(turnFor(hull, wish?.heading ?? hull.heading, turn), -turn, turn);
  const { x, y } = within(hull, clean, wish?.ax ?? 0, wish?.ay ?? 0);
  drive(state, hull, thrusters, handling, x, y, twist);
}
/** As much of a wanted push as it can give the way it lies, without turning from it. Nothing pushes it where it has no nozzle for. */
function within(hull: Hull, { push, ways }: Clean, ax: number, ay: number): Cell {
  const cos = cosine(hull.heading),
    sin = sine(hull.heading);
  let x = ax * cos + ay * sin,
    y = ay * cos - ax * sin;
  const size = Math.sqrt(x * x + y * y);
  const askew = ways.find((w) => w.off % (TURN / 4));
  if (size && askew && Math.abs(turnBetween(headingTo(x, y), wrapHeading(askew.off))) < TURN / 24) {
    const share = Math.min(1, askew.push / size);
    return { x: ax * share, y: ay * share };
  }
  const along = push[x > 0 ? 0 : 2],
    across = push[y > 0 ? 1 : 3];
  if (along < 1) x = 0;
  if (across < 1) y = 0;
  // Between two directions both have to share.
  const share = Math.max(1, (x ? Math.abs(x) / along : 0) + (y ? Math.abs(y) / across : 0));
  x /= share;
  y /= share;
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** Drag brings anything slower than this, in world units a second, to rest within less than its place is wide. No ship turns round for that. */
const SLOW = 45;
/** Below this it lies still. */
const REST_SPEED = 25;
/** How far it still gets, from so slow a speed, before drag has it lying still. */
const lastBit = (speed: number) => Math.max(0, speed - REST_SPEED) / DRAG.still;
/** With its nose no further off than this it already pushes while it still turns. */
const LINED = TURN / 18;
/** What it brakes with has to point straight back from the start. Whatever goes aside is still there when it should lie still. */
const STRAIGHT = TURN / 60;
/** Nearer to a place than this it only turns in ways that do not push it, because it has no room left to make up for that. */
const NEAR = 15 * CELL;

/** One way to lose speed: which way it pushes, where its nose has to point for that, and what it takes with the turn. */
interface Halt extends Stretch {
  way: Way;
  heading: number;
  /** It uses its thrusters for the turn, although they push it aside meanwhile. */
  hard: boolean;
}
/** Everything it can do to get down to a speed: push against its way as it lies, or turn round first and use a stronger push. */
function halts(hull: Hull, handling: Handling, { ways, turn }: Clean, to: number, room: number): Halt[] {
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  const back = headingTo(-hull.vx, -hull.vy);
  // Turning with thrusters takes half of them, and most of what they push stays.
  const aside = strongest(handling) / 2;
  return ways.flatMap((way) => {
    const heading = wrapHeading(back - way.off);
    const angle = Math.abs(turnBetween(hull.heading, heading));
    const push = way.push * CARE * lasting(hull, slowDown(speed, to, way.push * CARE).seconds, way.push / strongest(handling));
    const by = (rate: number, drift: number): Halt => {
      const about = swing(angle, rate);
      const { far: on, kept } = glide(speed, about);
      const off = drift * about * 0.6;
      const { far, seconds } = slowDown(Math.max(to, Math.sqrt(kept * kept + off * off)), to, push);
      return { way, heading, hard: drift > 0, far: far + on, seconds: seconds + about };
    };
    return room > NEAR && angle > LINED && handling.turn > turn * 1.05 ? [by(turn, 0), by(handling.turn, aside)] : [by(turn, 0)];
  });
}
/** Seconds until its nose points somewhere, with the turn that it already has. */
function turnTo(hull: Hull, heading: number, rate: number): number {
  const angle = turnBetween(hull.heading, heading);
  const push = rate * TURNING.push;
  // As if it had begun to turn some way back, or as if it first had to undo a turn the other way.
  const spin = angle < 0 ? -hull.spin : hull.spin;
  return Math.max(Math.abs(spin) / push, turnTime(Math.abs(angle) + (spin * spin) / (2 * push), rate) - spin / push);
}
/** The same, until it is near enough for a push. */
const lineUp = (hull: Hull, heading: number, rate: number, lined: number) =>
  Math.abs(turnBetween(hull.heading, heading)) < lined ? 0 : Math.max(0, turnTo(hull, heading, rate) - turnTime(lined, rate) / 2);
/** How near its nose has to be for a push of so many seconds. A short one has to go the right way from the start, a long one makes up for that by itself. */
const linedFor = (seconds: number) => clamp((TURN / 60) * seconds, TURN / 72, LINED);
/** The same for the push that ends a way. What goes aside then is still there afterwards, so a short one waits until its nose points right. */
const trueFor = (speed: number, push: number) => (speed > push * 1.5 ? LINED : clamp((SLOW * 0.7 * TURN) / (2 * PI * Math.max(1, speed)), TURN / 240, LINED));
/** Seconds until its nose points right for that, and stays there. */
const pointed = (angle: number, rate: number) => (angle < TURN / 240 ? 0 : turnTime(angle, rate) + 0.3);
/** Seconds until its nose is near enough to where it turns for a push. */
const swing = (angle: number, rate: number, lined = LINED) => (angle < lined ? 0 : turnTime(angle, rate) - turnTime(lined, rate) / 2);
/** The hardest that it can push any one way. */
const strongest = ({ ahead, astern, left, right }: Handling) => Math.max(1, ahead, astern, left, right);
/** Whichever takes the least time. */
function soonest<T>(list: readonly T[], time: (one: T) => number): T {
  let best = list[0],
    least = Infinity;
  for (const one of list) {
    const t = time(one);
    if (t < least) {
      least = t;
      best = one;
    }
  }
  return best;
}
/** Seconds to turn from one heading to another without moving, if it has to. */
const turnAfter = (from: number, to: number | null, rate: number) => (to === null ? 0 : turnTime(Math.abs(turnBetween(from, to)), rate));

/** Gets rid of all speed, whichever way is over first. `after` is how it should lie then, and `left` how far it is from its place, which it should stay `near`. */
function halt(hull: Hull, handling: Handling, after: number | null, near = 0, left?: Cell): Wish {
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  const rest = { ax: -hull.vx / 0.1, ay: -hull.vy / 0.1 };
  const clean = cleanOf(hull, handling);
  // What is left is gone in a moment, as long as nothing pushes.
  if (speed < REST_SPEED) return { ax: 0, ay: 0, heading: after ?? hull.heading, quiet: true };
  // So slow that it comes to rest at its place by itself: the turn is all that is left to do.
  if (speed < SLOW || (after !== null && left && speed < REST.slow)) {
    const on = lastBit(speed) / Math.max(1, speed);
    if (!left || distance(left.x, left.y, hull.vx * on, hull.vy * on) < near) return { ...rest, heading: after ?? hull.heading };
  }
  // Without a place to be at, it is in no hurry with what is left.
  if (clean.ways[0].push < 1 || (!left && speed < REST.slow)) return { ...rest, heading: after ?? hull.heading };
  const best = soonest(halts(hull, handling, clean, 0, left ? 0 : Infinity), (h) => h.seconds + turnAfter(h.heading, after, clean.turn));
  const off = Math.abs(turnBetween(hull.heading, best.heading));
  return off > trueFor(speed, best.way.push) ? { ax: 0, ay: 0, heading: best.heading, hard: best.hard } : { ...rest, heading: best.heading };
}
/** With nothing to do, a ship that still moves brakes until it lies still. */
const settleDown = (hull: Hull, handling: Handling): Wish | null => (hull.vx || hull.vy ? halt(hull, handling, null) : null);

/** Turning push that swings the nose round quickly and stops it there. */
function turnFor(hull: Hull, heading: number, turn: number): number {
  const off = turnBetween(hull.heading, heading);
  const push = turn * 0.55,
    soft = push / 2;
  const fastest = Math.min(TOP_SPIN * 0.9, Math.sqrt(2 * push * Math.abs(off) + soft * soft) - soft);
  const want = off < 0 ? -fastest : fastest;
  return (want - hull.spin) / 0.3 + hull.spin / SPIN_DRAG;
}

/** How much turning counts next to pushing. A ship that points the wrong way pushes the wrong way. */
const HEAVY = 8;
/** Shares a wanted push and turn out over the thrusters, as well as they can give it. */
function drive(
  state: State,
  hull: Hull,
  thrusters: Part[],
  handling: Handling,
  ax: number,
  ay: number,
  turn: number,
) {
  const cos = cosine(hull.heading),
    sin = sine(hull.heading);
  // Everything in hull axes and cells. Turning counts by how far the ends of the ship move.
  const wx = (ax * cos + ay * sin) / CELL,
    wy = (-ax * sin + ay * cos) / CELL;
  const arm = armOf(handling);
  const twist = ((turn * 2 * PI) / TURN) * arm;
  for (const part of thrusters) if (!running(part)) part.push = part.swing = 0;
  // What an earlier version left of a push backwards or aside is gone with the first look at it.
  const acts = actsOf(hull, handling).map((a) => ({ ...a, u: a.part ? clamp(a.part.push, 0, 1) : 0 }));
  // The flywheels alone, whenever they can do it: they turn the ship without moving it.
  const [wheels] = acts;
  if (!wx && !wy && wheels && !wheels.part && Math.abs(twist) <= wheels.t * 1.001) {
    for (const part of thrusters) part.push = part.swing = 0;
    return shove(hull, 0, 0, turn);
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
      const size = a.x * a.x + a.y * a.y + HEAVY * a.t * a.t + 0.002;
      const u = clamp(a.u - (a.x * ex + a.y * ey + HEAVY * a.t * et + 0.002 * a.u) / size, a.low, 1);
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
    if (Math.abs(a.u) < 0.01) a.u = 0;
    if (a.part) {
      a.part.push = a.u;
      a.part.swing = 0;
    }
    fx += a.x * a.u;
    fy += a.y * a.u;
    ft += a.t * a.u;
  }
  for (const part of thrusters) {
    if (part.push) sip(state, hull, part, defOf(part).energy!.use * part.push);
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
      return hold(hull, point, handling, true);
    }
    if (state.tick % 20 === hull.id % 20 || point.heading === null) Object.assign(point, mineSpot(state, hull, rock));
  }
  if (point.kind === 'attack') {
    const done = pursue(state, hull, point);
    if (done) return next(state, hull);
    // Near enough, it only stops and turns. Nobody has to stand on one exact spot to shoot.
    if (point.x === Math.round(hull.x) && point.y === Math.round(hull.y)) {
      delete point.held;
      return hull.vx * hull.vx + hull.vy * hull.vy > DRIFT * DRIFT ? halt(hull, handling, point.heading) : hold(hull, point, handling);
    }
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
  // Where it comes to rest by itself counts as well as where it is.
  const glides = lastBit(speed) / Math.max(1, speed);
  const rests = distance(goal.x - now.x, goal.y - now.y, hull.vx * glides, hull.vy * glides);
  // Once it has been round for its brake and back, it does not begin again for the last half of a cell.
  const about = 10 * turnTime(TURN / 2, cleanOf(hull, handling).turn);
  const near = !visit ? ARRIVE.near : waited > 2 * about + 60 ? REST.near * 2 : REST.near;
  if (visit) {
    if (last && far < near && rests < near && turned < REST.turned && still) {
      if (hull.route.length === 1) notify(state, hull.owner, { code: 'arrived', urgent: false, ship: hull.id });
      next(state, hull);
      return settleDown(hull, handling);
    }
    // It lies still short of the place although its thrusters run: something holds it, or it cannot turn or push that way.
    // A big one may need longer than that only to turn: round for its brake, back again, and once more when it missed.
    if (still && waited > HELD.still + 4 * about) return giveUp(state, hull);
  } else if (far < ARRIVE.near * 3 && speed < REST.slow) {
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

  // At its place it first stops, whichever way that takes, and only then turns the way it should lie.
  if (last && far < near && (speed < SLOW || far < near * 0.85)) {
    delete point.way;
    delete point.tight;
    delete point.course;
    return halt(hull, handling, heading, near, { x: goal.x - now.x, y: goal.y - now.y });
  }
  if (point.kind !== 'attack' || far > 6 * CELL) {
    const away = backOff(state, hull, point, now, goal, handling);
    if (away) return away;
  }
  if (last && far <= 6 * CELL) {
    delete point.free;
    delete point.way;
    delete point.tight;
    return fly(state, hull, handling, point, goal, { x: goal.x - now.x, y: goal.y - now.y, after: heading, on: null, most: Infinity, near });
  }
  if (!point.way || state.tick % LOOK === hull.id % LOOK) point.way = findWay(state, hull, point, now, goal);
  // The goal may have moved a little since.
  const way = [...point.way.slice(0, -1), goal];
  const most = dodging(state, hull, now, way[0], goal, handling);
  // Points that lie on one line are flown as one way, so that it can turn for its brake before the last of them.
  const past = way.length > 1 || last ? 0 : inLine(state, hull, now);
  const to = hull.route[past];
  const [here, after] = past ? [middleOf(hull, { x: to.x, y: to.y, heading: to.heading ?? heading }, handling), ...hull.route.slice(past + 1, past + 2)] : [...way, ...hull.route.slice(1, 2)];
  const aim = { x: here.x - now.x, y: here.y - now.y, after: to.heading ?? heading, most, near };
  if (way.length === 1 && past === hull.route.length - 1) return fly(state, hull, handling, to, here, { ...aim, on: null });
  const leg = distance(here.x, here.y, after.x, after.y);
  const on = leg < CELL ? { x: 0, y: 0, far: 0, speed: CELL } : { x: (after.x - here.x) / leg, y: (after.y - here.y) / leg, far: leg, speed: Math.max(CELL / 2, bendsAhead(hull, now, past ? [here] : way, past, handling)) };
  return fly(state, hull, handling, to, here, { ...aim, on });
}
/** How many of the next points of its route it passes when it flies straight to the one after them, with nothing in between. */
function inLine(state: State, hull: Hull, now: Cell): number {
  const { route } = hull;
  let past = 0;
  const blocked = solids(state, hull, MARGINS[1]);
  const beside = (p: Cell, a: Cell, b: Cell) => {
    const long = Math.max(1, distance(a.x, a.y, b.x, b.y)),
      ux = (b.x - a.x) / long,
      uy = (b.y - a.y) / long;
    const along = clamp((p.x - a.x) * ux + (p.y - a.y) * uy, 0, long);
    return distance(p.x, p.y, a.x + ux * along, a.y + uy * along);
  };
  while (past < route.length - 1 && past < 4 && route[past].kind === 'move' && route[past + 1].kind === 'move') {
    const end = route[past + 1];
    if (route.slice(0, past + 1).some((p) => beside(p, now, end) > PASS.near / 3)) break;
    if (blocked.some((o) => beside(o, route[past], end) < o.r)) break;
    past++;
  }
  return past;
}
/** How far beside a bend it may pass, on the inside. */
const CUT = 3 * CELL;
/** How fast it may come to the first of these points, to get round it and all that follow, and stop at the end of the route. */
function bendsAhead(hull: Hull, now: Cell, way: readonly Cell[], past: number, handling: Handling): number {
  // A few points of the route are enough: by then it could stop.
  const points = [now, ...way, ...hull.route.slice(past + 1, past + 4)];
  const ends = hull.route.length <= past + 4 || hull.route.slice(0, past + 4).some((w) => w.kind !== 'move');
  const { ways, turn } = cleanOf(hull, handling);
  const [main] = ways;
  const dir = (a: Cell, b: Cell) => headingTo(b.x - a.x, b.y - a.y);
  let until = ends ? 0 : Infinity,
    // Where the push at the end of a leg has to go, and at its start.
    end: number | null = null;
  for (let i = points.length - 2; i > 0; i--) {
    const here = points[i],
      then = points[i + 1];
    const leg = distance(here.x, here.y, then.x, then.y);
    const come = dir(points[i - 1], here),
      go = dir(here, then);
    end ??= wrapHeading(go + TURN / 2);
    const round = turnBetween(come, go);
    const start = Math.abs(round) < TURN * BENDS / 6 ? go : wrapHeading(come + round / 2 + (round < 0 ? -TURN / 4 : TURN / 4));
    const to = end;
    if (until !== Infinity) {
      const next = until;
      until = Math.max(...ways.map((w) => {
        const about = (heading: number) => turnTime(Math.abs(turnBetween(wrapHeading(start - main.off), wrapHeading(heading - w.off))), turn);
        const most = turnSpeed(leg, about(to), 0);
        return most < next ? most : flipSpeed(leg, next, w.push * CARE, about(go + TURN / 2));
      }));
    }
    until = Math.min(until, bendSpeed(points[i - 1], here, then, main.push * CARE, CUT));
    end = start;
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
  const [{ push: main }] = cleanOf(hull, handling).ways;
  const swing = turnTime(TURN / 4, handling.turn);
  const push = Math.max(200, main * CARE);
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

/** A fighter that drifts faster than this stops before it goes on aiming. */
const DRIFT = 2 * CELL;
/** Where a ship has to get to, seen from where it is. */
interface Aim {
  x: number;
  y: number;
  /** How it should lie there, at the end of its route. Null when that is all the same. */
  after: number | null;
  /** Where the way goes on, for a point that it only passes: which way, how far, and how fast it may be there. */
  on: { x: number; y: number; far: number; speed: number } | null;
  /** The fastest that it may be at all, because of what lies beside its way. */
  most: number;
  /** Near enough to the end. */
  near: number;
}
/** What it does about its way next, and the seconds until it is there. */
interface Course {
  seconds: number;
  /** The change of speed that it wants, and which way the nose has to point for that. Nothing to push yet: it only turns there. */
  x: number;
  y: number;
  heading: number;
  push: boolean;
  /** Seconds until it has to begin with the push at the end. */
  wait?: number;
  way: Way;
  back: Way;
}
/** The speed that is left after drifting this far. Below 0 it never gets there. */
function speedAfter(far: number, speed: number): number {
  // Drag grows with the speed, so that the same share of the speed and this much more goes with every cell.
  const more = DRAG.still / DRAG.each,
    y = far * DRAG.each;
  return ((speed + more) * (12 - 6 * y + y * y)) / (12 + 6 * y + y * y) - more;
}
/** Seconds to drift this far, slower and slower. Infinity when it comes to rest before. */
function drifting(far: number, speed: number): number {
  if (far <= 0) return 0;
  const end = speedAfter(far, speed);
  if (end < REST_SPEED) return Infinity;
  return (far / 12) * (1 / speed + 4 / speedAfter(far / 4, speed) + 2 / speedAfter(far / 2, speed) + 4 / speedAfter((far * 3) / 4, speed) + 1 / end);
}
/** The share of its speed that is left after so many seconds, and in how many seconds it would have got as far without drag. */
function coast(speed: number, seconds: number): { kept: number; on: number } {
  if (speed < 1 || seconds <= 0) return { kept: 1, on: Math.max(0, seconds) };
  const { far, kept } = glide(speed, seconds);
  return { kept: kept / speed, on: far / speed };
}
/** A change of direction by less than this needs no thought. It is the length of what lies between two arrows of length 1. */
const BENDS = 0.15;
/**
 * First it pushes until its speed takes it to its goal, all of it: what leads past the goal has to go as well. Then it drifts, and
 * turns meanwhile for the push at the end. That push stops it there, or takes it round the bend. The faster the first push makes it,
 * the sooner it is there, as long as there is time for that turn.
 */
function setOut(hull: Hull, rate: number, aim: Aim, way: Way, back: Way, brakes: readonly Way[]): Course {
  const { vx, vy } = hull;
  const speed = Math.sqrt(vx * vx + vy * vy);
  const top = Math.min(aim.most, topSpeed(way.push) * 0.98);
  const far = Math.max(1, Math.sqrt(aim.x * aim.x + aim.y * aim.y));
  let ux = aim.x / far,
    uy = aim.y / far;
  /** Everything that follows from one speed after the first push. Too fast, and it takes for ever. */
  const attempt = (v: number) => {
    let x = ux * v - vx,
      y = uy * v - vy;
    let change = Math.sqrt(x * x + y * y);
    const heading = change < 1 ? hull.heading : wrapHeading(headingTo(x, y) - way.off);
    const turn = lineUp(hull, heading, rate, linedFor(change / way.push));
    // Drag takes a good part of what it has while a big ship turns.
    const { kept, on } = coast(speed, turn);
    x = ux * v - vx * kept;
    y = uy * v - vy * kept;
    change = Math.sqrt(x * x + y * y);
    // Drag takes a part of the push, or helps when it slows down.
    const mean = (speed * kept + v) / 2,
      drag = mean * dragAt(mean);
    const push = change / Math.max(way.push * 0.15, way.push + (v > speed * kept ? -drag : drag));
    const rx = aim.x - vx * on - ((vx * kept + ux * v) / 2) * push,
      ry = aim.y - vy * on - ((vy * kept + uy * v) / 2) * push;
    const seconds = turn + push + finish(aim, ux, uy, rx * ux + ry * uy, v, v > top * 0.9, heading, rate, back, brakes);
    // Where it would be by then without that push. Everything that the push adds goes along its way.
    return { v, x: ux * v - vx, y: uy * v - vy, heading, seconds, sx: aim.x - vx * (on + (kept * push) / 2), sy: aim.y - vy * (on + (kept * push) / 2) };
  };
  let best = attempt(0);
  // The way that it has to go changes with what it drifts aside until then, so it looks a few times.
  for (let i = 0; i < 4; i++) {
    best = attempt(best.v);
    const look = (v: number) => {
      if (v <= 0 || v > top) return;
      const other = attempt(v);
      if (other.seconds < best.seconds) best = other;
    };
    // As fast as it can be and still come to rest there by itself, or what takes it there and no further.
    look((SLOW + REST_SPEED) / 2 + far * DRAG.still);
    for (let n = 0; n < 10; n++) {
      look(top / 2 ** n);
      if (best.seconds === Infinity) look((top * 0.72) / 2 ** n);
    }
    for (let n = 2; n < 8; n++) {
      const { v } = best;
      look(v - v / 2 ** n);
      look(v + v / 2 ** n);
    }
    const left = Math.sqrt(best.sx * best.sx + best.sy * best.sy);
    if (left < 1) break;
    ux = best.sx / left;
    uy = best.sy / left;
  }
  // Nothing fits when it has next to no room to turn. Then it just goes there slowly.
  if (best.seconds === Infinity) best = attempt(Math.min(top, REST_SPEED + SLOW + far * DRAG.still));
  return { seconds: best.seconds, x: best.x, y: best.y, heading: best.heading, push: false, way, back };
}
/** The seconds from the end of the first push until it is there, with this far to go at this speed. Infinity when that is too fast. */
function finish(aim: Aim, ux: number, uy: number, far: number, v: number, holds: boolean, heading: number, rate: number, back: Way, brakes: readonly Way[]): number {
  const pass = (length: number) => (length < 0 || v < 1 ? Infinity : holds ? length / v : drifting(length, v));
  if (!aim.on) {
    // Slow enough by then to be let go: it turns to how it should lie on the way.
    const kept = speedAfter(far, v);
    if (kept <= SLOW && kept >= REST_SPEED) return Math.max(pass(far), turnAfter(heading, aim.after, rate));
    const end = wrapHeading(headingTo(-ux, -uy) - back.off);
    const push = back.push * CARE;
    const stop = flipDown(v, 0, push, pointed(Math.abs(turnBetween(heading, end)), rate));
    return pass(far - stop.far) + stop.seconds + turnAfter(end, aim.after, rate);
  }
  const { on } = aim;
  const bx = on.x - ux,
    by = on.y - uy;
  const bends = Math.sqrt(bx * bx + by * by);
  const round = bends < BENDS ? heading : wrapHeading(headingTo(bx, by) - back.off);
  const after = on.far / (2 * Math.max(1, Math.min(v, on.speed)));
  if (v <= on.speed) {
    const about = turnTime(Math.abs(turnBetween(heading, round)), rate);
    const time = pass(far);
    // The push round the bend begins before it. Whatever comes too late for that takes it past the bend and back.
    return time + 2 * Math.max(0, about + (bends < BENDS ? 0 : (v * bends) / (2 * back.push)) - time) + after;
  }
  // Fast at first, and down to the speed for the bend in time to turn for that. Or too fast all the way, which costs more later.
  let least = pass(far) + after + Math.min(2, v / Math.max(1, on.speed) - 1) * turnTime(TURN / 2, rate) + ((v - on.speed) * 2) / back.push;
  for (const w of brakes) {
    const against = wrapHeading(headingTo(-ux, -uy) - w.off);
    const down = flipDown(v, on.speed, w.push * CARE, swing(Math.abs(turnBetween(heading, against)), rate));
    const about = turnTime(Math.abs(turnBetween(against, round)), rate);
    least = Math.min(least, pass(far - down.far - glide(on.speed, about).far) + down.seconds + about + after);
  }
  return least;
}
/** The highest speed at which it has this many seconds before the end of a way. `half` is how long the push at the end takes for each unit of speed, up to there. */
function turnSpeed(far: number, seconds: number, half: number): number {
  let v = far / Math.max(1, seconds);
  for (let i = 0; i < 5; i++) v = Math.sqrt((v * v * far) / Math.max(1, glide(v, seconds).far + v * v * half));
  return v;
}
/**
 * What it does when it leaves its speed as it is until it has to brake: it turns for that and waits. Then it brakes along the line
 * that it came by, `line`, and steers with that push: what goes beside the line has to be gone well before the rest.
 */
function brakeLate(hull: Hull, rate: number, aim: Aim, back: Way, main: Way, flip: number, line: Cell = { x: hull.vx, y: hull.vy }): Course {
  const { vx, vy } = hull;
  const long = Math.max(1, Math.sqrt(line.x * line.x + line.y * line.y)),
    ux = line.x / long,
    uy = line.y / long;
  // How far it is along that line and how far beside it, and the same for its speed.
  const along = aim.x * ux + aim.y * uy,
    beside = aim.y * ux - aim.x * uy;
  const speed = Math.max(1, vx * ux + vy * uy),
    aside = vy * ux - vx * uy;
  const push = back.push * CARE;
  const end = wrapHeading(headingTo(-ux, -uy) - back.off);
  const off = Math.abs(turnBetween(hull.heading, end));
  const about = off < trueFor(speed, back.push) && Math.abs(hull.spin) < off * 2 + TURN / 180 ? 0 : turnTo(hull, end, rate) + 0.3;
  const stop = flipDown(speed, 0, push, about);
  const wait = drifting(along - stop.far, speed);
  // Braking harder than it planned to, and leaning a little to the side, makes up for some of what is not right.
  const braking = stop.seconds - about;
  const drift = coast(speed, Math.min(999, wait + about)),
    floats = drift.on + (drift.kept * braking) / 2;
  const late = Math.max(0, stop.far - (stop.far - speed * about) * (1 - CARE) * 0.8 - along),
    // Its nose has to swing over and back again for that.
    steers = braking > 2 * turnTime(LINED, rate),
    wide = Math.max(0, Math.abs(beside - aside * floats) - (steers ? (back.push * braking * braking) / 16 : 0));
  const miss = Math.sqrt(late * late + wide * wide);
  const again = clamp((miss / aim.near - 0.7) * 2, 0, 1) * (turnTime(TURN / 4, rate) + flip + 3 * Math.sqrt(miss / main.push));
  const course = { seconds: wait + stop.seconds + turnAfter(end, aim.after, rate) + again, x: 0, y: 0, heading: end, push: false, wait, way: main, back };
  if (along > 0 && along - slowDown(speed, 0, push).far > speed * 0.1) {
    // On its way round, its nose passes a side. A short push there takes away what would lead it past its goal.
    const more = beside / Math.max(1, floats) - aside;
    const side = wrapHeading(headingTo(more > 0 ? -uy : uy, more > 0 ? ux : -ux) - main.off);
    const there = turnBetween(hull.heading, side),
      on = turnBetween(side, end);
    if (wide > aim.near * 0.3 && Math.abs(there) < TURN * 0.3 && Math.abs(there + on) < TURN * 0.56) {
      const push = Math.abs(there) < STRAIGHT * 2;
      if (push || there > 0 === on > 0) Object.assign(course, { push, x: push ? -uy * more : 0, y: push ? ux * more : 0, heading: wrapHeading(side + on / 2) });
    }
    return course;
  }
  // No harder than what is left of its speed in one tick.
  const hard = Math.min(speed / 0.1, along > 0 ? clamp((push * slowDown(speed, 0, push).far) / along, 0, back.push) : back.push);
  const { seconds } = slowDown(speed, 0, Math.max(1, hard));
  // It does not mind to end a little beside its goal.
  const reach = !steers ? 0 : beside < 0 ? Math.min(0, beside + aim.near * 0.5) : Math.max(0, beside - aim.near * 0.5);
  // At the very end its nose only has to point straight back.
  const lean = seconds < 1.2 ? 0 : clamp(((reach ? 6 * reach : 0) / seconds - (reach ? 4 : 2) * aside) / seconds, -hard * 0.25, hard * 0.25);
  // Speed to lose within a moment, which comes to that push.
  course.x = (-ux * hard - uy * lean) * MOMENT;
  course.y = (-uy * hard + ux * lean) * MOMENT;
  course.heading = wrapHeading(headingTo(course.x, course.y) - back.off);
  // Once it has begun, or when there is no time left, a push that goes somewhat aside is better than none.
  const begun = planOf(hull).thrusters.some((t) => t.push > 0.3);
  course.push = Math.abs(turnBetween(hull.heading, course.heading)) < (seconds > 2 && hard > back.push * 0.95 ? TURN / 8 : begun ? LINED : trueFor(speed, back.push));
  return course;
}
/** A change of speed is asked for within this many seconds. */
const MOMENT = 0.3;
/**
 * The same before a bend: a ship keeps going the way it goes, whatever its nose does. So it turns its nose to where the push has
 * to come from, and pushes from shortly before the bend until shortly after it.
 */
function bendLate(hull: Hull, rate: number, aim: Aim, on: NonNullable<Aim['on']>, back: Way, main: Way, begun: boolean): Course | null {
  const { vx, vy } = hull;
  const speed = Math.max(1, Math.sqrt(vx * vx + vy * vy)),
    ux = vx / speed,
    uy = vy / speed;
  const along = aim.x * ux + aim.y * uy,
    beside = Math.abs(aim.y * ux - aim.x * uy);
  if (along <= 0 || beside > (begun ? PASS.near * 1.5 : PASS.near * 0.6)) return null;
  const pace = Math.min(speed, on.speed);
  const x = on.x * pace - vx,
    y = on.y * pace - vy;
  const change = Math.sqrt(x * x + y * y);
  const after = on.far / (2 * pace);
  const lined = (heading: number, near = LINED) => Math.abs(turnBetween(hull.heading, heading)) < near;
  if (speed > on.speed * 1.15) {
    const end = wrapHeading(headingTo(-ux, -uy) - back.off);
    const round = wrapHeading(headingTo(on.x - ux, on.y - uy) - back.off);
    const room = along - glide(on.speed, turnTime(Math.abs(turnBetween(end, round)), rate)).far;
    const down = flipDown(speed, on.speed, back.push * CARE, lineUp(hull, end, rate, LINED));
    const now = down.far + speed * 0.15 >= room && lined(end);
    const lost = Math.max(0, down.far - room) / speed;
    return { seconds: drifting(room - down.far, speed) + down.seconds + Math.max(0, along - Math.max(room, down.far)) / on.speed + lost * 2 + after, x: now ? on.speed * ux - vx : 0, y: now ? on.speed * uy - vy : 0, heading: end, push: now, way: main, back };
  }
  if (change < pace * BENDS) return null;
  const heading = wrapHeading(headingTo(x, y) - back.off);
  const half = change / (2 * back.push);
  const turn = lineUp(hull, heading, rate, linedFor(change / back.push));
  const left = drifting(along, speed);
  // Afterwards its strongest push has to point along the new way.
  const then = turnAfter(heading, wrapHeading(headingTo(on.x, on.y) - main.off), rate);
  const now = lined(heading, linedFor(change / back.push)) && along <= speed * (half + 0.1);
  return { seconds: left + 2 * Math.max(0, turn + half - left) + after + (back === main ? 0 : then / 4), x: now ? x : 0, y: now ? y : 0, heading, push: now, way: main, back };
}

/**
 * Flies towards a place as fast as it can. Its thrusters only push away from their nozzles, so all it ever does is to turn the
 * right one the right way: to get going, to go straight, and to brake. It makes up its mind once and does it, and thinks again when
 * that is done or when its goal has moved. A ship that wonders about its way all the time turns to and fro.
 */
function fly(state: State, hull: Hull, handling: Handling, point: Waypoint, goal: Cell, aim: Aim): Wish {
  const clean = cleanOf(hull, handling);
  const { ways, turn } = clean;
  const [main] = ways;
  if (main.push < 1) return { ax: 0, ay: 0, heading: hull.heading };
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  const far = distance(aim.x, aim.y, 0, 0);
  const { on } = aim;
  // So slow that it may as well drift the rest of the way, and turn meanwhile.
  if (!on && (!point.course || point.course.braking) && Math.abs(aim.x * hull.vy - aim.y * hull.vx) < speed * aim.near * 0.7 && closingOn(aim, hull) > 0 && speedAfter(far, speed) <= SLOW && drifting(far - aim.near * 0.7, speed) < Math.max(6, aim.after === null ? 0 : turnTo(hull, aim.after, turn))) {
    delete point.course;
    return { ax: 0, ay: 0, heading: aim.after ?? hull.heading };
  }
  // It brakes with as much as its thrusters can keep up for so long.
  const peak = Math.max(speed, flipSpeed(far, 0, main.push * CARE, turnTime(TURN / 2, turn)));
  const brakes = ways.map((w) => ({ ...w, push: w.push * lasting(hull, slowDown(Math.min(peak, topSpeed(main.push)), 0, w.push * CARE).seconds, w.push / strongest(handling)) }));
  const time = (c: Course) => c.seconds;
  // A ship that can brake the way it lies has no need to turn right round.
  const flip = ways.some((w) => Math.abs(turnBetween(main.off, w.off)) > TURN * 0.45) ? 0 : turnTime(TURN / 2, turn);
  const ending = (back: Way, begun: boolean) => (on ? bendLate(hull, turn, aim, on, back, main, begun) : brakeLate(hull, turn, aim, back, main, flip, begun ? { x: point.course!.vx, y: point.course!.vy } : undefined));
  const setOuts = () => soonest(ways.flatMap((way) => brakes.map((back) => setOut(hull, turn, aim, way, back, brakes))), time);
  if (point.free && !on) {
    // Nobody asked how it should lie there. So it lies as it comes to rest, and does not turn back for nothing.
    delete point.free;
    delete point.course;
    aim = { ...aim, after: null };
    point.heading = wrapHeading(headingTo(-aim.x, -aim.y) - setOuts().back.off);
    return { ax: 0, ay: 0, heading: hull.heading };
  }

  let { course } = point;
  if (course && (distance(goal.x, goal.y, course.x, course.y) > CELL + far * 0.05 || distance(course.vx, course.vy, 0, 0) > aim.most * 1.2)) course = undefined;
  const back = course && brakes.find((w) => w.off === course!.end);
  if (!back) course = undefined;
  let last: Course | null = null,
    ready = false;
  if (course?.braking) {
    if (speed >= REST_SPEED && (on || course.vx * hull.vx + course.vy * hull.vy > 0)) last = ending(back!, true);
    // Most of the time is left before it brakes, so it may still be worth it to correct its way.
    if (last?.wait && last.wait > 3 && (state.tick + hull.id) % 10 === 0 && setOuts().seconds * 1.3 + 3 < last.seconds) last = null;
    if (!last) course = undefined;
  }
  if (course && !last) {
    const way = ways.find((w) => w.off === course!.go);
    if (way) aimAgain(hull, turn, aim, course, way);
    const done = !way || pushOn(hull, course, way).done;
    // Any faster, and it could no longer stop.
    const over = !on && closingOn(aim, hull) > far * speed * 0.9 && brakeDue(hull, turn, aim, back!);
    if (over) {
      Object.assign(course, { vx: Math.round(hull.vx), vy: Math.round(hull.vy) });
      last = ending(back!, true);
    }
    ready = done || !way;
  }
  if (!course || (!last && ready)) {
    const go = setOuts();
    const late = speed > aim.most * 1.2 || speed < SLOW ? [] : brakes.flatMap((b) => ending(b, false) ?? []);
    if (late.length) {
      const end = soonest(late, time);
      // Right after a push there is nothing better to do than to get ready for the next one.
      if (end.seconds <= go.seconds * (ready ? 1.2 : 1.05) + (ready ? 1.5 : 0.3)) last = end;
    }
    const { way, back: end } = last ?? go;
    const { x, y } = last ? { x: 0, y: 0 } : go;
    course = { x: goal.x, y: goal.y, vx: Math.round(hull.vx + x), vy: Math.round(hull.vy + y), to: headingTo(x, y), go: way.off, end: end.off, braking: false };
  }
  course.braking = !!last;
  point.course = course;
  if (last) return { ax: last.push ? last.x / MOMENT : 0, ay: last.push ? last.y / MOMENT : 0, heading: last.heading };
  const way = ways.find((w) => w.off === course!.go)!;
  const { x, y } = pushOn(hull, course, way);
  const heading = wrapHeading(headingTo(x, y) - way.off);
  const lined = linedFor(Math.sqrt(x * x + y * y) / way.push);
  if (Math.abs(turnBetween(hull.heading, heading)) >= lined) return { ax: 0, ay: 0, heading };
  // What drag takes meanwhile comes on top.
  const more = dragAt(speed);
  return { ax: x / MOMENT + hull.vx * more, ay: y / MOMENT + hull.vy * more, heading };
}
const closingOn = (aim: Aim, hull: Hull) => aim.x * hull.vx + aim.y * hull.vy;
/** Whether it has to begin now to turn and brake, so as not to run past its goal. */
function brakeDue(hull: Hull, rate: number, aim: Aim, back: Way): boolean {
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  const end = wrapHeading(headingTo(-hull.vx, -hull.vy) - back.off);
  return speed > SLOW && flipDown(speed, 0, back.push * CARE, pointed(Math.abs(turnBetween(hull.heading, end)), rate)).far + speed * 0.05 >= closingOn(aim, hull) / speed;
}
/** What it drifted aside while its nose still came round has to be made up for in the rest of its push. */
function aimAgain(hull: Hull, rate: number, aim: Aim, course: NonNullable<Waypoint['course']>, way: Way) {
  const x = course.vx - hull.vx,
    y = course.vy - hull.vy;
  const change = Math.sqrt(x * x + y * y),
    v = distance(course.vx, course.vy, 0, 0);
  if (change < v * 0.15) return;
  const heading = wrapHeading(headingTo(x, y) - way.off);
  const { kept, on } = coast(Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy), lineUp(hull, heading, rate, linedFor(change / way.push)));
  const seconds = on + (kept * change) / (2 * way.push);
  const sx = aim.x - hull.vx * seconds,
    sy = aim.y - hull.vy * seconds;
  const far = Math.sqrt(sx * sx + sy * sy);
  if (sx * course.vx + sy * course.vy < far * v * 0.8) return;
  course.vx = Math.round((sx / far) * v);
  course.vy = Math.round((sy / far) * v);
  course.to = headingTo(course.vx - hull.vx, course.vy - hull.vy);
}
/** What is left of the change of speed that it set out for. It gets rid of what goes to the side first, so that it does not have to turn for that at the end. */
function pushOn(hull: Hull, course: NonNullable<Waypoint['course']>, way: Way) {
  const x = course.vx - hull.vx,
    y = course.vy - hull.vy;
  const cos = cosine(course.to),
    sin = sine(course.to);
  const ahead = x * cos + y * sin;
  const side = clamp((y * cos - x * sin) * 2, -ahead * 0.6, ahead * 0.6);
  const left = { x: ahead * cos - side * sin, y: ahead * sin + side * cos };
  // A ship that glides for a minute while it turns ends a long way off when its speed is a little off, so that has to be right. It
  // does not turn again for the last tenth of it.
  const speed = distance(course.vx, course.vy, 0, 0);
  const lined = Math.abs(turnBetween(hull.heading, headingTo(left.x, left.y) - way.off)) < linedFor(ahead / way.push);
  return { ...left, done: ahead <= Math.max(10, speed * 0.01, way.push * 0.004) || (!lined && ahead <= Math.min(way.push * 0.05, speed * 0.1)) };
}
/**
 * Stays at its place. As long as it lies there well enough it pushes with nothing: drag takes what is left of its speed, and only
 * its flywheels turn it. `there` says that it does what it came for, wherever that is.
 */
function hold(hull: Hull, point: Waypoint, handling: Handling, there = false): Wish {
  const heading = point.heading ?? hull.heading;
  const goal = middleOf(hull, { x: point.x, y: point.y, heading }, handling);
  const now = middleOf(hull, hull, handling);
  const dx = goal.x - now.x,
    dy = goal.y - now.y;
  const far = there ? 0 : Math.sqrt(dx * dx + dy * dy);
  const speed = Math.sqrt(hull.vx * hull.vx + hull.vy * hull.vy);
  const keeps = Math.abs(turnBetween(hull.heading, heading)) < ARRIVE.turned ? hull.heading : heading;
  if (far < CELL && speed < REST.slow) return { ax: 0, ay: 0, heading: keeps, quiet: true };
  const pull = far > CELL ? 0.3 : 0;
  return { ax: (dx * pull - hull.vx) / 0.9, ay: (dy * pull - hull.vy) / 0.9, heading: keeps, quiet: true };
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
function backOff(state: State, hull: Hull, point: Waypoint, now: Cell, goal: Cell, handling: Handling): Wish | null {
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
  const ax = ((x / long) * pace - hull.vx) / 0.8,
    ay = ((y / long) * pace - hull.vy) / 0.8;
  // It turns no further than it has to, for a nozzle to point at what it lies beside.
  const out = headingTo(ax, ay);
  const { ways } = cleanOf(hull, handling);
  const { off } = soonest(ways, (w) => Math.abs(turnBetween(hull.heading, wrapHeading(out - w.off))));
  const turned = turnBetween(hull.heading, wrapHeading(out - off));
  return { ax, ay, heading: Math.abs(turned) < TURN / 8 ? hull.heading : wrapHeading(out - off) };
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
