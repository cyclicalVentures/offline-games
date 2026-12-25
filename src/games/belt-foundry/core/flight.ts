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
import { clearOf, dodge, touches } from './contact';
import { loading, scrap } from './crew';
import {
  defOf,
  draw,
  hasCommand,
  holdSpace,
  hullOf,
  linksOf,
  massOf,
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
import { walkwaysOf } from './paths';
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
import { ARRIVE, HELD, HOLD, ORE_BIN, RECALL } from './rules';
import type { Hull, State, Waypoint } from './state';

export function runFlight(state: State) {
  for (const { hulls } of walkwaysOf(state)) if (hulls.length > 1) glide(state, hulls);
  for (const hull of state.hulls) advance(state, hull);
}

/**
 * Ships joined at their airlocks do not fly, but others can push them. They
 * brake with all their engines together and always move as one.
 */
function glide(state: State, body: readonly Hull[]) {
  let { vx, vy } = body[0];
  const speed = Math.sqrt(vx * vx + vy * vy);
  if (speed) {
    const force = body.reduce((sum, h) => sum + massOf(h) * motionNow(h).brake, 0);
    const brake = force / body.reduce((sum, h) => sum + massOf(h), 0);
    const slower = (touches(state, body[0]) ? Math.min(brake, HOLD) : brake) / 10;
    const rest = force ? Math.max(0, 1 - Math.max(1, slower) / speed) : speed > ADRIFT ? GLIDE : 0;
    vx = Math.trunc(vx * rest);
    vy = Math.trunc(vy * rest);
  }
  for (const hull of body) {
    if (speed) burn(state, hull, COAST);
    hull.vx = vx;
    hull.vy = vy;
    hull.x += Math.round(vx / 10);
    hull.y += Math.round(vy / 10);
  }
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
  if (!state.hulls.includes(hull) || !lock) return;
  // Back off straight for a little first, so it does not turn into the hull beside it.
  const away = wrapHeading(hull.heading + lock.rot * (TURN / 4));
  const far = hull.route.length ? STRAIGHT : 3 * CELL;
  hull.route.unshift({
    kind: 'move',
    x: Math.round(hull.x - cosine(away) * far),
    y: Math.round(hull.y - sine(away) * far),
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
  const stuck = isStuck(state, hull, next);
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
    // Its arms hold on to the rock and let it carry the ship along. Pushed off, it comes back later.
    const pushed = parked && touches(state, hull);
    if (pushed) push(state, hull, rock.vx, rock.vy, rock, HOLD);
    const there = !pushed && steer(state, hull, besideDeposit(hull, rock, next), true, rock, true);
    const reached = !!deposit && planOf(hull).miners.some((arm) => inRange(hull, arm, deposit));
    if (stuck && !there && !parked && !reached) {
      giveUp(state, hull);
      done();
      return;
    }
    // Between other ships it may have to do with less than the perfect place.
    if ((there || parked || (stuck && reached)) && deposit) {
      if (hull.mining !== deposit.id) {
        hull.mining = deposit.id;
        hull.leaving = null;
        if (!reached)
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
    if (stuck) {
      giveUp(state, hull);
      done();
    } else dockWith(state, hull, next, goal);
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
  if (!steer(state, hull, goal, stop)) {
    if (!stuck || next.kind === 'follow') return;
    // Close enough counts, when others are in its place.
    if (distance(hull.x, hull.y, goal.x, goal.y) > HELD.far) {
      giveUp(state, hull);
      done();
      return;
    }
  }
  if (next.kind === 'follow') return;
  hull.leaving = null;
  if (next.kind === 'depot' && hull.route.length > 1 && (state.tick % 5 || loading(state, hull))) return;
  done();
  if (!hull.route.length) notify(state, hull.owner, { code: 'arrived', urgent: false, ship: numberOf(hull) });
}

/** Other ships have kept it on the same spot for a while, although it is trying to get on. */
function isStuck(state: State, hull: Hull, next: Waypoint): boolean {
  if (!touches(state, hull)) {
    delete next.held;
    return false;
  }
  const { held } = next;
  if (held && distance(held.x, held.y, hull.x, hull.y) <= HELD.far)
    return state.tick - held.since >= HELD.wait;
  next.held = { since: state.tick, x: hull.x, y: hull.y };
  return false;
}
const giveUp = (state: State, hull: Hull) =>
  notify(state, hull.owner, { code: 'blocked', urgent: false, ship: numberOf(hull) }, HELD.wait);

/** No hold can take another unit and no arm can cut one. */
export function isFull(hull: Hull): boolean {
  const { holds, miners } = planOf(hull);
  if (holds.some((p) => sound(p) && holdSpace(p) > 0)) return false;
  return miners.every((p) => !working(p) || total(p.output!) >= ORE_BIN);
}

/** Near enough to a stop on the way to go on to the next one. */
const PASSED = 2.5 * CELL;
/** This close to a stop, a ship already points the way it will lie there. */
const STRAIGHT = 4 * CELL;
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
  if (!stop && far <= PASSED) return true;
  const pace = closingSpeed(motion.speed, dx, dy, moving.vx, moving.vy);
  // Flying past at an angle takes braking power as well.
  const swing = ((hull.vx - moving.vx) * dy - (hull.vy - moving.vy) * dx) / Math.max(1, far);
  const room = Math.max(0, 2 * motion.brake * far * BRAKING - swing * swing);
  const limit = Math.min(pace, stop ? Math.sqrt(room) : Infinity);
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
  const settling = there || slowing || far <= STRAIGHT || (!vx && !vy);
  if (!there) ({ vx, vy } = dodge(state, hull, goal, vx, vy));
  const lined = face(state, hull, settling ? goal.heading : headingTo(vx, vy), motion.turn);
  push(state, hull, vx, vy, moving);
  return there && lined;
}

/** Changes velocity as far as the thrusters allow in one tick, or less hard than that, then moves. */
function push(state: State, hull: Hull, vx: number, vy: number, beside: Speed = STILL, hard = Infinity) {
  const motion = motionNow(hull);
  const ax = vx - hull.vx,
    ay = vy - hull.vy;
  const change = Math.sqrt(ax * ax + ay * ay);
  if (change > 0 && motion.accel > 0) {
    // Every ship can slow down facing any way, seen from whatever it stops beside.
    const slowing = ax * (hull.vx - beside.vx) + ay * (hull.vy - beside.vy) < 0;
    const lined = Math.max(0.35, cosine(turnBetween(hull.heading, headingTo(ax, ay))));
    const most = Math.max(1, Math.min(hard, Math.max(slowing ? motion.brake : 0, motion.accel * lined)) / 10);
    const part = Math.min(1, most / change);
    hull.vx = Math.round(hull.vx + ax * part);
    hull.vy = Math.round(hull.vy + ay * part);
    burn(state, hull, change >= most / 2 && hard === Infinity ? FULL : COAST);
  } else if (change > 0) {
    // Out of energy. It slows down by itself but cannot steer.
    const rest = Math.abs(hull.vx) + Math.abs(hull.vy) > ADRIFT ? GLIDE : 0;
    hull.vx = Math.trunc(hull.vx * rest);
    hull.vy = Math.trunc(hull.vy * rest);
  } else if (hull.vx || hull.vy) burn(state, hull, COAST);
  hull.x = Math.round(hull.x + hull.vx / 10);
  hull.y = Math.round(hull.y + hull.vy / 10);
}
/** What a ship without power keeps of its speed each tick, until it is too slow to matter. */
const GLIDE = 0.97,
  ADRIFT = 100;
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
  if (hull.vx || hull.vy) push(state, hull, 0, 0, STILL, touches(state, hull) ? HOLD : Infinity);
}

function dockWith(state: State, hull: Hull, next: Waypoint, goal: Pose) {
  const target = hullOf(state, next.target!)!;
  const [a, b] = next.airlocks!;
  const mine = partOf(hull, a)!,
    theirs = partOf(target, b)!;
  const out = wrapHeading(target.heading + theirs.rot * (TURN / 4));
  // Coming from behind or from the side, it goes around the other ship first.
  const ahead = (hull.x - goal.x) * cosine(out) + (hull.y - goal.y) * sine(out);
  if (ahead < 0) {
    const clear = clearOf(hull, planOf(target).radius) + CELL;
    const front = {
      x: Math.round(target.x + cosine(out) * clear),
      y: Math.round(target.y + sine(out) * clear),
      heading: goal.heading,
    };
    steer(state, hull, front, false);
    return;
  }
  // Line up a few cells out, then slide straight in.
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
  hull.vx = hull.vy = 0;
  hull.leaving = null;
  hull.route.shift();
}
