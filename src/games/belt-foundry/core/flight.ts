import {
  CELL,
  STEPS,
  TURN,
  cellOf,
  centreOf,
  cosine,
  distance,
  frontOf,
  headingTo,
  sine,
  turnBetween,
  wrapHeading,
  type Cell,
  type Pose,
} from '../shared';
import { total } from './bag';
import { loading } from './crew';
import { scrap } from './debris';
import {
  cellNumbers,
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
import { notify } from './notices';
import { ARRIVE, ORE_BIN, RECALL } from './rules';
import type { Deposit, Hull, Part, State, Waypoint } from './state';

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
  for (const h of [hull, ...others]) if (h.parts.every((p) => p.phase === 'planned')) scrap(state, h);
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

/** Where a waypoint wants the ship right now. Null when its target is gone. */
export function goalOf(state: State, hull: Hull, point: Waypoint): Pose | null {
  if (point.kind === 'move' || point.kind === 'depot') return point;
  if (point.kind === 'mine') {
    const deposit = state.deposits.find((d) => d.id === point.target);
    return deposit ? besideDeposit(hull, deposit, point) : null;
  }
  const other = hullOf(state, point.target!);
  if (!other) return null;
  if (point.kind === 'dock') {
    const [a, b] = point.airlocks!;
    const mine = partOf(hull, a),
      theirs = partOf(other, b);
    return mine && theirs ? dockPose(other, theirs, hull, mine) : null;
  }
  const gap = planOf(hull).radius + planOf(other).radius + (point.kind === 'follow' ? 3 : 1) * CELL;
  if (point.kind === 'attack') return null;
  const far = distance(hull.x, hull.y, other.x, other.y);
  // Trail the leader, or stay put when already close behind it.
  if (far <= gap + 2 * CELL && far >= gap - 2 * CELL && !other.vx && !other.vy)
    return { x: hull.x, y: hull.y, heading: hull.heading };
  const back =
    far > 1 ? headingTo(hull.x - other.x, hull.y - other.y) : wrapHeading(other.heading + TURN / 2);
  return {
    x: Math.round(other.x + cosine(back) * gap),
    y: Math.round(other.y + sine(back) * gap),
    heading: other.heading,
  };
}

/** Stops just short of a deposit with the mining arms facing it. */
export function besideDeposit(hull: Hull, deposit: Deposit, from: Cell): Pose {
  const { radius, miners } = planOf(hull);
  const gap = deposit.radius + radius + CELL;
  const away =
    from.x === deposit.x && from.y === deposit.y ? 0 : headingTo(from.x - deposit.x, from.y - deposit.y);
  const arm = miners.find(working) ?? miners[0];
  return {
    x: Math.round(deposit.x + cosine(away) * gap),
    y: Math.round(deposit.y + sine(away) * gap),
    heading: wrapHeading(away + TURN / 2 - (arm?.rot ?? 0) * (TURN / 4)),
  };
}

function follow(state: State, hull: Hull, next: Waypoint) {
  const done = () => {
    hull.route.shift();
  };
  if (next.kind === 'mine') {
    const deposit = state.deposits.find((d) => d.id === next.target);
    if (!deposit) {
      hull.mining = null;
      done();
      return;
    }
    const goal = besideDeposit(hull, deposit, hull.mining === deposit.id ? next : hull);
    // Keep the side it arrived on while a drifting rock carries it along.
    if (steer(state, hull, goal, true, deposit) || hull.mining === deposit.id) {
      if (hull.mining !== deposit.id) {
        hull.mining = deposit.id;
        hull.leaving = null;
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

/** Moves one tick towards a pose. True once the ship has settled there. */
function steer(state: State, hull: Hull, goal: Pose, stop: boolean, moving?: Deposit): boolean {
  const motion = motionNow(hull);
  const dx = goal.x - hull.x,
    dy = goal.y - hull.y;
  const far = Math.sqrt(dx * dx + dy * dy);
  const carry = { x: moving?.vx ?? 0, y: moving?.vy ?? 0 };
  const slow = Math.abs(hull.vx - carry.x) + Math.abs(hull.vy - carry.y) <= ARRIVE.slow;
  if (stop && far <= ARRIVE.near && slow) {
    hull.x = goal.x;
    hull.y = goal.y;
    hull.vx = carry.x;
    hull.vy = carry.y;
    return face(state, hull, goal.heading, motion.turn);
  }
  if (!stop && far <= 2.5 * CELL) return true;
  const travel = far ? headingTo(dx, dy) : hull.heading;
  face(state, hull, far > 4 * CELL ? travel : goal.heading, motion.turn);
  const limit = Math.min(motion.speed, stop ? Math.sqrt(2 * motion.brake * far * 0.8) : Infinity);
  push(state, hull, (dx / Math.max(1, far)) * limit + carry.x, (dy / Math.max(1, far)) * limit + carry.y);
  return false;
}

/** Changes velocity as far as the thrusters allow in one tick, then moves. */
function push(state: State, hull: Hull, vx: number, vy: number) {
  const motion = motionNow(hull);
  const ax = vx - hull.vx,
    ay = vy - hull.vy;
  const change = Math.sqrt(ax * ax + ay * ay);
  if (change > 0 && motion.accel > 0) {
    const slowing = ax * hull.vx + ay * hull.vy < 0;
    const lined = Math.max(0.35, cosine(turnBetween(hull.heading, headingTo(ax, ay))));
    const most = Math.max(1, (slowing ? motion.brake : motion.accel * lined) / 10);
    const part = Math.min(1, most / change);
    hull.vx = Math.round(hull.vx + ax * part);
    hull.vy = Math.round(hull.vy + ay * part);
    burn(state, hull, change >= most / 2 ? 10 : 4);
  } else if (change > 0) {
    // Out of energy. It slows down by itself but cannot steer.
    hull.vx = Math.trunc(hull.vx * 0.97);
    hull.vy = Math.trunc(hull.vy * 0.97);
  } else if (hull.vx || hull.vy) burn(state, hull, 4);
  hull.x = Math.round(hull.x + hull.vx / 10);
  hull.y = Math.round(hull.y + hull.vy / 10);
}
/** `tenths` is how hard the thrusters work. */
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
  burn(state, hull, 2);
  return false;
}

/** Comes to rest without an order. */
function coast(state: State, hull: Hull) {
  if (!hull.vx && !hull.vy) return;
  if (Math.abs(hull.vx) + Math.abs(hull.vy) <= ARRIVE.slow) hull.vx = hull.vy = 0;
  else push(state, hull, 0, 0);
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
const turnPoint = (heading: number, p: Cell): Cell => {
  const cos = cosine(heading),
    sin = sine(heading);
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
};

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

/** A free spot in robot range of the depot, closest to where the ship comes from. */
export function berth(state: State, hull: Hull, from: Cell = hull): Pose {
  const { depot } = state.world;
  const own = planOf(hull).radius;
  const gap = depot.radius + own + 2 * CELL;
  const others = state.hulls.filter((h) => h !== hull);
  const taken = (x: number, y: number) =>
    others.some((h) => {
      const clear = own + planOf(h).radius;
      if (distance(h.x, h.y, x, y) < clear) return true;
      // Leave the spots its own fleet is already flying to.
      const stop = h.owner === hull.owner ? h.route.find((w) => w.kind === 'depot') : undefined;
      return !!stop && distance(stop.x, stop.y, x, y) < clear;
    });
  const lock = freeAirlocks(state, hull)[0];
  const start = from.x === depot.x && from.y === depot.y ? 0 : headingTo(from.x - depot.x, from.y - depot.y);
  let pose: Pose | null = null;
  for (let ring = 0; ring < 3 && !pose; ring++)
    for (let i = 0; i < 48; i++) {
      const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (TURN / 48);
      const away = wrapHeading(start + Math.round(turn));
      const reach = gap + ring * 2 * own;
      const x = Math.round(depot.x + cosine(away) * reach),
        y = Math.round(depot.y + sine(away) * reach);
      if (pose === null || !taken(x, y)) {
        const spot = { x, y, heading: wrapHeading(away + TURN / 2 - (lock?.rot ?? 0) * (TURN / 4)) };
        if (!taken(x, y)) return spot;
        pose ??= spot;
      }
    }
  return pose!;
}
