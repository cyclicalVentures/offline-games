import {
  BRAKING,
  CELL,
  TURN,
  closingSpeed,
  cosine,
  distance,
  headingTo,
  isProtected,
  sine,
  turnBetween,
  wrapHeading,
  type Pose,
} from '../shared';
import { total } from './bag';
import { loading, scrap } from './crew';
import {
  defOf,
  draw,
  hasCommand,
  holdSpace,
  hullOf,
  linksOf,
  motionNow,
  numberOf,
  partOf,
  perTick,
  planOf,
  sound,
  working,
} from './hull';
import { inRange } from './industry';
import { notify } from './notices';
import {
  around,
  berth,
  besideDeposit,
  dockPose,
  fitsBeside,
  freeAirlocks,
  pairing,
  roomFor,
  whereabouts,
} from './places';
import { ARRIVE, ORE_BIN, RECALL } from './rules';
import type { Hull, State, Waypoint } from './state';

export function runFlight(state: State) {
  for (const hull of state.hulls) advance(state, hull);
}

/** Every robot that belongs on this ship is on it, and no visitor remains. */
function crewHome(state: State, hull: Hull): boolean {
  return state.corps[hull.owner].workers.every((w) => {
    if (w.home === hull.id) return w.hull === hull.id && w.toHull === hull.id;
    if (w.hull !== hull.id && w.toHull !== hull.id) return true;
    // A visitor can only go home while its own ship is alongside.
    return !w.home || !linksOf(state, hull).some((l) => l.a.hull === w.home || l.b.hull === w.home);
  });
}
const crossing = (state: State, hull: Hull) =>
  state.corps[hull.owner].workers.some(
    (w) => w.step > 0 && w.hull !== w.toHull && (w.hull === hull.id || w.toHull === hull.id),
  );

function advance(state: State, hull: Hull) {
  drift(state, hull);
  const links = linksOf(state, hull);
  const next = hull.route[0] as Waypoint | undefined;
  if (links.length) {
    hull.vx = hull.vy = 0;
    if (next && hull.leaving === null && !(state.tick % 5) && !loading(state, hull))
      hull.leaving = state.tick;
    if (hull.leaving !== null) part(state, hull);
    return;
  }
  if (!next) {
    hull.leaving = null;
    coast(state, hull);
    return;
  }
  if (!hasCommand(hull)) {
    coast(state, hull);
    return;
  }
  if (hull.leaving === null && !holdsStation(state, hull, next)) hull.leaving = state.tick;
  if (hull.leaving !== null && !crewHome(state, hull) && state.tick - hull.leaving < RECALL) {
    coast(state, hull);
    return;
  }
  follow(state, hull, next);
}

/** Already where the waypoint wants it, so robots may keep working outside. */
function holdsStation(state: State, hull: Hull, next: Waypoint): boolean {
  const goal = goalOf(state, hull, next);
  return (
    !!goal &&
    distance(hull.x, hull.y, goal.x, goal.y) <= ARRIVE.near &&
    Math.abs(hull.vx) + Math.abs(hull.vy) <= ARRIVE.slow
  );
}

/** Lets go once robots are back on their own side, or after waiting long enough. */
function part(state: State, hull: Hull) {
  if (crossing(state, hull)) return;
  if (!crewHome(state, hull) && state.tick - hull.leaving! < RECALL) return;
  const [link] = linksOf(state, hull);
  const own = link.a.hull === hull.id ? link.a : link.b;
  const lock = partOf(hull, own.part);
  const others = linksOf(state, hull).map((l) => hullOf(state, l.a.hull === hull.id ? l.b.hull : l.a.hull)!);
  state.links = state.links.filter((l) => l.a.hull !== hull.id && l.b.hull !== hull.id);
  state.topology++;
  // A foundation without a single finished part does not hold together.
  for (const h of [hull, ...others]) if (h.parts.every((p) => p.phase !== 'built')) scrap(state, h);
  if (!state.hulls.includes(hull)) return;
  if (hull.route.length || !lock) return;
  // Back off a little so the two hulls stop touching.
  const away = wrapHeading(hull.heading + lock.rot * (TURN / 4));
  hull.route.push({
    kind: 'move',
    x: Math.round(hull.x - cosine(away) * 3 * CELL),
    y: Math.round(hull.y - sine(away) * 3 * CELL),
    heading: hull.heading,
    target: null,
  });
}

/**
 * The rock an order is about, as far as the ship's owner knows. When it is gone
 * but nobody has looked yet, the ship still flies to where it should be.
 */
function rockFor(state: State, hull: Hull, point: Waypoint) {
  const deposit = state.deposits.find((d) => d.id === point.target);
  if (deposit) return deposit;
  const find = state.corps[hull.owner].finds.find((f) => f.deposit === point.target);
  return find ? whereabouts(find, state.tick) : null;
}
/** Stops beside a drifting rock drift along with it. */
function drift(state: State, hull: Hull) {
  for (const point of hull.route) {
    if (point.kind !== 'mine') continue;
    const rock = rockFor(state, hull, point);
    if (!rock) continue;
    point.x += rock.vx / 10;
    point.y += rock.vy / 10;
  }
}

/** Where a waypoint wants the ship right now. Null when its target is gone. */
export function goalOf(state: State, hull: Hull, point: Waypoint): Pose | null {
  if (point.kind === 'move' || point.kind === 'depot') return point;
  if (point.kind === 'attack') return standOff(state, hull, point);
  if (point.kind === 'mine') {
    const rock = rockFor(state, hull, point);
    return rock && besideDeposit(hull, rock, point);
  }
  const other = hullOf(state, point.target!);
  if (!other) return null;
  if (point.kind === 'dock') {
    const [a, b] = point.airlocks!;
    const mine = partOf(hull, a),
      theirs = partOf(other, b);
    return mine && theirs ? dockPose(other, theirs, hull, mine) : null;
  }
  const gap = planOf(hull).radius + planOf(other).radius + 3 * CELL;
  const far = distance(hull.x, hull.y, other.x, other.y);
  // Trail the leader, or stay put when already close behind it.
  if (
    far <= gap + 2 * CELL &&
    far >= gap - 2 * CELL &&
    !other.vx &&
    !other.vy &&
    roomFor(state, hull)(hull) >= 0
  )
    return { x: hull.x, y: hull.y, heading: hull.heading };
  const back =
    far > 1 ? headingTo(hull.x - other.x, hull.y - other.y) : wrapHeading(other.heading + TURN / 2);
  return around(back, roomFor(state, hull), (away) => ({
    x: Math.round(other.x + cosine(away) * gap),
    y: Math.round(other.y + sine(away) * gap),
    heading: other.heading,
  })).spot;
}

/**
 * Keeps a target in range of every gun and turns towards it. A target out of
 * sight is looked for where it was last seen. Null when nobody may fire at it
 * any more, or when there is nothing left to attack.
 */
function standOff(state: State, hull: Hull, point: Waypoint): Pose | null {
  const contact = state.corps[hull.owner].contacts.find((c) => c.hull === point.target);
  if (!contact || !(contact.live || contact.marked) || isProtected(state.world, contact)) return null;
  if (state.tick < state.corps[contact.owner].truce) return null;
  const { x, y } = contact;
  const heading = headingTo(x - hull.x, y - hull.y);
  if (!contact.live) return { x, y, heading };
  const ranges = planOf(hull)
    .guns.filter(working)
    .map((gun) => defOf(gun).weapon!.range);
  if (!ranges.length) return null;
  const room = planOf(hull).radius + contact.radius + 2 * CELL;
  const reach = Math.max(room, Math.min(...ranges) - contact.radius);
  const far = distance(x, y, hull.x, hull.y);
  // Guns stay silent in a protected zone, so it comes out first.
  const hiding = isProtected(state.world, hull);
  const free = roomFor(state, hull);
  if (far <= reach && far >= room && !hiding && free(hull) >= 0) return { x: hull.x, y: hull.y, heading };
  const stop = hiding ? room : Math.max(room, reach * 0.85);
  return around(wrapHeading(heading + TURN / 2), free, (away) => ({
    x: Math.round(x + cosine(away) * stop),
    y: Math.round(y + sine(away) * stop),
    heading,
  })).spot;
}

function follow(state: State, hull: Hull, next: Waypoint) {
  const done = () => {
    hull.route.shift();
  };
  if (next.kind === 'mine') {
    const deposit = state.deposits.find((d) => d.id === next.target);
    const rock = deposit ?? rockFor(state, hull, next);
    if (!rock) {
      // Someone else was faster.
      if (next.x !== hull.x || next.y !== hull.y)
        notify(state, hull.owner, { code: 'depositEmpty', urgent: false, ship: numberOf(hull) });
      hull.mining = null;
      done();
      return;
    }
    // It keeps the side it was given, unless someone took it. A drifting rock
    // may show it another one until it gets close.
    const parked = !!deposit && hull.mining === deposit.id;
    const free = roomFor(state, hull);
    const early = !!(rock.vx || rock.vy) && distance(hull.x, hull.y, next.x, next.y) > SETTLED;
    if (!parked && (early || (!(state.tick % 10) && free(next) < 0)))
      Object.assign(next, besideDeposit(hull, rock, hull, free));
    // Its arms hold on to the rock and let it carry the ship along.
    const there = steer(state, hull, besideDeposit(hull, rock, next), true, rock, true);
    if ((there || hull.mining === deposit?.id) && deposit) {
      if (hull.mining !== deposit.id) {
        hull.mining = deposit.id;
        hull.leaving = null;
        if (!planOf(hull).miners.some((arm) => inRange(hull, arm, deposit)))
          notify(state, hull.owner, {
            code: 'unreachable',
            urgent: false,
            ship: numberOf(hull),
            deposit: state.corps[hull.owner].finds.find((f) => f.deposit === deposit.id)?.id,
          });
      }
      next.x = hull.x;
      next.y = hull.y;
      if (hull.route.length > 1 && !(state.tick % 5) && isFull(hull)) {
        hull.mining = null;
        done();
      }
    }
    return;
  }
  if (hull.mining !== null) hull.mining = null;
  // Someone may have taken the berth it was heading for.
  if (next.kind === 'depot' && !(state.tick % 10) && roomFor(state, hull)(next) < 0)
    Object.assign(next, berth(state, hull));
  if (next.kind === 'attack') {
    const seen = state.corps[hull.owner].contacts.some((c) => c.hull === next.target && c.live);
    const aim = seen && hullOf(state, next.target!);
    // The order was for one module. What comes next is up to the player.
    if (aim && (partOf(aim, next.aim!)?.phase ?? 'planned') === 'planned') {
      notify(state, hull.owner, { code: 'targetGone', urgent: false, ship: numberOf(hull) });
      done();
      return;
    }
  }
  const goal = goalOf(state, hull, next);
  if (!goal) {
    done();
    return;
  }
  const stop = next.kind !== 'move' || hull.route.length === 1 || hull.route[1].kind !== 'move';
  if (next.kind === 'dock') {
    dockWith(state, hull, next, goal);
    return;
  }
  if (next.kind === 'attack' || next.kind === 'follow') {
    next.x = goal.x;
    next.y = goal.y;
  }
  if (next.kind === 'attack') {
    const seen = state.corps[hull.owner].contacts.some((c) => c.hull === next.target && c.live);
    // It keeps up with a target in sight. At an empty spot the hunt is over.
    if (steer(state, hull, goal, true, seen ? hullOf(state, next.target!) : undefined)) {
      hull.leaving = null;
      if (!seen) done();
    }
    return;
  }
  if (!steer(state, hull, goal, stop)) return;
  if (next.kind === 'follow') return;
  hull.leaving = null;
  if (next.kind === 'depot' && hull.route.length > 1 && (state.tick % 5 || loading(state, hull))) return;
  done();
  if (!hull.route.length) notify(state, hull.owner, { code: 'arrived', urgent: false, ship: numberOf(hull) });
}

/** No hold can take another unit and no arm can cut one. */
export function isFull(hull: Hull): boolean {
  const { holds, miners } = planOf(hull);
  if (holds.some((p) => sound(p) && holdSpace(p) > 0)) return false;
  return miners.every((p) => !working(p) || total(p.output!) >= ORE_BIN);
}

/** Closer to a drifting rock than this, a ship keeps the side it is on. */
const SETTLED = 25 * CELL;
interface Speed {
  vx: number;
  vy: number;
}
const STILL: Speed = { vx: 0, vy: 0 };

/**
 * Moves one tick towards a pose. True once the ship has settled there. When the
 * pose moves, the ship steers for the point where the two meet. `grip` lets it
 * hold on to something faster than itself once it is there.
 */
function steer(
  state: State,
  hull: Hull,
  goal: Pose,
  stop: boolean,
  moving: Speed = STILL,
  grip = moving === STILL,
): boolean {
  const motion = motionNow(hull);
  const dx = goal.x - hull.x,
    dy = goal.y - hull.y;
  const far = Math.sqrt(dx * dx + dy * dy);
  const slow = Math.abs(hull.vx - moving.vx) + Math.abs(hull.vy - moving.vy) <= ARRIVE.slow;
  const there = stop && far <= ARRIVE.near && slow;
  if (there && grip) {
    hull.x = goal.x;
    hull.y = goal.y;
    hull.vx = moving.vx;
    hull.vy = moving.vy;
    return face(state, hull, goal.heading, motion.turn);
  }
  if (!stop && far <= 2.5 * CELL) return true;
  const pace = closingSpeed(motion.speed, dx, dy, moving.vx, moving.vy);
  const limit = Math.min(pace, stop ? Math.sqrt(2 * motion.brake * far * BRAKING) : Infinity);
  let vx = (dx / Math.max(1, far)) * limit + moving.vx,
    vy = (dy / Math.max(1, far)) * limit + moving.vy;
  if (!pace && far) {
    // Too fast to catch, so it follows as well as it can.
    vx = (dx / far) * motion.speed;
    vy = (dy / far) * motion.speed;
  } else if (!grip) {
    const over = Math.sqrt(vx * vx + vy * vy) / Math.max(1, motion.speed);
    if (over > 1) {
      vx /= over;
      vy /= over;
    }
  }
  // It can slow down facing any way, so it turns for its stop as soon as it does.
  const nearing = ((hull.vx - moving.vx) * dx + (hull.vy - moving.vy) * dy) / Math.max(1, far);
  const slowing = stop && limit < pace && nearing >= limit * 0.9;
  const facing = there || slowing || far <= 4 * CELL || (!vx && !vy) ? goal.heading : headingTo(vx, vy);
  const lined = face(state, hull, facing, motion.turn);
  push(state, hull, vx, vy, moving);
  return there && lined;
}

/** Changes velocity as far as the thrusters allow in one tick, then moves. */
function push(state: State, hull: Hull, vx: number, vy: number, beside: Speed = STILL) {
  const motion = motionNow(hull);
  const ax = vx - hull.vx,
    ay = vy - hull.vy;
  const change = Math.sqrt(ax * ax + ay * ay);
  if (change > 0 && motion.accel > 0) {
    // Every ship can slow down facing any way, seen from whatever it stops beside.
    const slowing = ax * (hull.vx - beside.vx) + ay * (hull.vy - beside.vy) < 0;
    const lined = Math.max(0.35, cosine(turnBetween(hull.heading, headingTo(ax, ay))));
    const most = Math.max(1, Math.max(slowing ? motion.brake : 0, motion.accel * lined) / 10);
    const part = Math.min(1, most / change);
    hull.vx = Math.round(hull.vx + ax * part);
    hull.vy = Math.round(hull.vy + ay * part);
    burn(state, hull, change >= most / 2 ? FULL : COAST);
  } else if (change > 0) {
    // Out of energy. It slows down by itself but cannot steer.
    hull.vx = Math.trunc(hull.vx * 0.97);
    hull.vy = Math.trunc(hull.vy * 0.97);
  } else if (hull.vx || hull.vy) burn(state, hull, COAST);
  hull.x = Math.round(hull.x + hull.vx / 10);
  hull.y = Math.round(hull.y + hull.vy / 10);
}
/** How hard the thrusters work, in tenths. Speeding up and braking cost energy, coasting hardly any. */
const FULL = 10,
  TURNING = 2,
  COAST = 1;
function burn(state: State, hull: Hull, tenths: number) {
  for (const part of planOf(hull).thrusters) {
    if (!working(part) || !part.energy) continue;
    const n = Math.min(part.energy, perTick((defOf(part).energy!.use * tenths) / 10, state.tick));
    draw(state, hull, part, n);
  }
}

function face(state: State, hull: Hull, heading: number, turn: number): boolean {
  const left = turnBetween(hull.heading, heading);
  if (Math.abs(left) <= ARRIVE.turned) {
    hull.heading = heading;
    return true;
  }
  if (!turn) return false;
  const step = Math.max(-turn / 10, Math.min(turn / 10, left));
  hull.heading = wrapHeading(hull.heading + Math.round(step));
  burn(state, hull, TURNING);
  return false;
}

/** Comes to rest without an order. */
function coast(state: State, hull: Hull) {
  if (!hull.vx && !hull.vy) return;
  if (Math.abs(hull.vx) + Math.abs(hull.vy) <= ARRIVE.slow) hull.vx = hull.vy = 0;
  else push(state, hull, 0, 0);
}

function dockWith(state: State, hull: Hull, next: Waypoint, goal: Pose) {
  const target = hullOf(state, next.target!)!;
  const [a, b] = next.airlocks!;
  const mine = partOf(hull, a)!,
    theirs = partOf(target, b)!;
  // Line up a few cells out, then slide straight in.
  const out = wrapHeading(target.heading + theirs.rot * (TURN / 4));
  const side = (hull.x - goal.x) * -sine(out) + (hull.y - goal.y) * cosine(out);
  const lined =
    Math.abs(side) < CELL / 2 && Math.abs(turnBetween(hull.heading, goal.heading)) < ARRIVE.turned * 2;
  const approach = lined
    ? goal
    : {
        x: Math.round(goal.x + cosine(out) * 4 * CELL),
        y: Math.round(goal.y + sine(out) * 4 * CELL),
        heading: goal.heading,
      };
  if (!steer(state, hull, approach, true) || !lined) return;
  if (target.vx || target.vy) return;
  if (
    !freeAirlocks(state, target).includes(theirs) ||
    !freeAirlocks(state, hull).includes(mine) ||
    !fitsBeside(state, target, theirs, hull, mine)
  ) {
    const other = pairing(state, hull, target);
    if (other) next.airlocks = other.airlocks;
    else hull.route.shift();
    return;
  }
  state.links.push({ a: { hull: hull.id, part: mine.id }, b: { hull: target.id, part: theirs.id } });
  state.topology++;
  hull.leaving = null;
  hull.route.shift();
}
