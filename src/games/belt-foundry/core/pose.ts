import {
  CELL, SPIN_DRAG, TICK_RATE, TOP_SPIN, TURN, clamp, cosine, dragAt, sine, turnBetween,
  type Cell, type Handling,
} from '../shared';
import type { Hull, Part } from './state';

/** Full forward and perpendicular force columns in hull axes. Torque is
 * angular acceleration times radius of gyration, in the same units. */
export interface Axis {
  part: Part | null; // null is the powered, bidirectional wheel bank
  x: number;
  y: number;
  t: number;
  cross: number;
  slope: number; // tangent of nozzle limit
  high: number; // paid, ramp-limited throttle this tick
  ramp: number; // maximum throttle increase per second
  seconds: number; // stored energy in seconds of full thrust
}

export interface Burn {
  axis: Axis;
  u: number; // along the nozzle axis, signed for wheels
  v: number; // perpendicular, shares the same thrust budget
}

interface Knot extends Burn {
  x: number;
  y: number;
  high: number;
  moment: number;
}

const RAD = 2 * 3.141592653589793 / TURN;
const STAGES = 6;
const PASSES = 24;
const MAX_TIME = 15;

/** Projection onto a circular sector. Throttle may fall instantly. */
function project(q: Knot, u: number, v: number) {
  if (!q.axis.part) {
    q.u = clamp(u, -q.high, q.high);
    return;
  }
  const k = q.axis.slope;
  if (Math.abs(v) > u * k) {
    u = Math.max(0, (u + Math.abs(v) * k) / (1 + k * k));
    v = v < 0 ? -u * k : u * k;
  }
  const norm = u * u + v * v;
  const scale = norm > q.high * q.high ? q.high / Math.sqrt(norm) : 1;
  q.u = u * scale;
  q.v = v * scale;
}

/**
 * Minimum squared actuator effort subject to terminal velocity and pose.
 * With yaw linearised about a cubic and dt = T/N, each column contributes
 * a to the impulse and m*a to the centred first moment (m = 1 - 2*t/T).
 * For each axis sum(a) = -(v0 + drag*displacement)/dt and, neglecting the
 * variation of drag, sum(m*a) = (2*displacement/T - v0)/dt. These six
 * coordinates couple all actuators and all knots, including counter-thrust.
 *
 * Fixed accelerated dual gradient steps. q = project(A' lambda), followed
 * by lambda += step * (target - A q) and extrapolation. A short horizon
 * may be infeasible. Score its residual instead of assuming convergence.
 */
function fit(plan: Knot[], step: number, ix: number, iy: number, it: number, mx: number, my: number, mt: number) {
  let ex = 0, ey = 0, et = 0, px = 0, py = 0, pt = 0;
  let lastX = 0, lastY = 0, lastT = 0, lastPX = 0, lastPY = 0, lastPT = 0;
  let residual = 0;
  for (let pass = 0; pass < PASSES; pass++) {
    let ax = ix, ay = iy, at = it, bx = mx, by = my, bt = mt;
    for (const q of plan) {
      const { moment: m, axis } = q;
      const x = ex + m * px, y = ey + m * py, t = et + m * pt;
      project(q, q.x * x + q.y * y + axis.t * t, -q.y * x + q.x * y + axis.cross * t);
      const fx = q.x * q.u - q.y * q.v, fy = q.y * q.u + q.x * q.v;
      const ft = axis.t * q.u + axis.cross * q.v;
      ax -= fx; ay -= fy; at -= ft;
      bx -= m * fx; by -= m * fy; bt -= m * ft;
    }
    const a = pass / (pass + 3);
    const x = ex + step * ax, y = ey + step * ay, t = et + step * at;
    const u = px + step * bx, v = py + step * by, w = pt + step * bt;
    ex = x + a * (x - lastX);
    ey = y + a * (y - lastY);
    et = t + a * (t - lastT);
    px = u + a * (u - lastPX);
    py = v + a * (v - lastPY);
    pt = w + a * (w - lastPT);
    lastX = x; lastY = y; lastT = t;
    lastPX = u; lastPY = v; lastPT = w;
    residual = ax * ax + ay * ay + at * at + bx * bx + by * by + bt * bt;
  }
  return Math.sqrt(residual);
}

/** Check each predicted centre-of-mass segment, including rotation of the pivot. */
export type Clear = (from: Cell, to: Cell) => boolean;

/** Nonlinear rollout. Re-evaluate yaw, drag, spin limit, throttle slew and
 * remaining charge. Never assume a future power delivery. The horizon is a
 * coarse prediction. Only the real first tick is paid, quantised and fired. */
function rollout(plan: Knot[], bank: Axis[], hull: Hull, goal: Cell, handling: Handling, clear: Clear,
    x: number, y: number, angle: number, arm: number, time: number) {
  let vx = hull.vx / CELL, vy = hull.vy / CELL, spin = hull.spin, yaw = hull.heading;
  const energy = bank.map(a => a.seconds), high = bank.map(a => a.high);
  const dx = hull.pivot.x - handling.centre.x * CELL, dy = hull.pivot.y - handling.centre.y * CELL;
  const dt = time / STAGES;
  let last: Cell = hull;
  let effort = 0;
  for (let j = 0; j < STAGES; j++) {
    let fx = 0, fy = 0, turn = 0;
    for (let i = 0; i < bank.length; i++) {
      const q = plan[j * bank.length + i], a = bank[i];
      if (!a.part) {
        turn += q.u * a.t;
        continue;
      }
      const size = Math.sqrt(q.u * q.u + q.v * q.v);
      const actual = Math.min(size, high[i], energy[i] / dt);
      high[i] = Math.min(1, actual + dt * a.ramp);
      if (!size) continue;
      energy[i] = Math.max(0, energy[i] - actual * dt);
      effort += actual * dt;
      const k = actual / size;
      fx += k * (a.x * q.u - a.y * q.v);
      fy += k * (a.y * q.u + a.x * q.v);
      turn += k * (a.t * q.u + a.cross * q.v);
    }
    const next = clamp((spin + dt * turn / arm / RAD) / (1 + dt / SPIN_DRAG), -TOP_SPIN, TOP_SPIN);
    const delta = (spin + next) * dt / 2;
    const c = cosine(yaw + delta / 2), s = sine(yaw + delta / 2);
    angle -= delta;
    yaw += delta;
    spin = next;
    const damp = 1 / (1 + dt * dragAt(CELL * Math.sqrt(vx * vx + vy * vy)));
    const wx = (vx + dt * (fx * c - fy * s)) * damp, wy = (vy + dt * (fy * c + fx * s)) * damp;
    x -= dt * (vx + wx) / 2;
    y -= dt * (vy + wy) / 2;
    vx = wx;
    vy = wy;
    const co = cosine(yaw), si = sine(yaw);
    const pivot = { x: goal.x - x * CELL + dx * co - dy * si, y: goal.y - y * CELL + dy * co + dx * si };
    if (!clear(last, pivot)) return Infinity;
    last = pivot;
  }
  const velocity = vx * vx + vy * vy + (spin * arm * RAD) ** 2;
  const pose = x * x + y * y + (angle * arm * RAD) ** 2;
  return 0.025 * effort + 2 * Math.sqrt(velocity + 4 * pose / (time * time));
}

/** Receding horizon in cells and seconds. Compare four durations by time,
 * terminal impulse/moment residual, predicted pose/velocity and jet usage.
 * Execute only the first command and re-solve from measured state next tick. */
export function solvePose(h: Hull, handling: Handling, aim: Cell, after: number, bank: Axis[],
    goal: Cell, clear: Clear): Burn[] | undefined {
  const arm = Math.sqrt(handling.inertia / handling.mass);
  const dx = aim.x / CELL, dy = aim.y / CELL;
  const angle = turnBetween(h.heading, after), turn = angle * RAD * arm;
  const vx = h.vx / CELL, vy = h.vy / CELL, omega = h.spin * RAD * arm;
  const drag = dragAt(Math.sqrt(h.vx * h.vx + h.vy * h.vy));
  const range = Math.sqrt(dx * dx + dy * dy);
  const main = Math.max(handling.ahead, handling.astern) / CELL;
  const speed = Math.sqrt(vx * vx + vy * vy);
  const closing = range ? (dx * vx + dy * vy) / range : 0;
  // Ideal accelerate/brake time, ignoring transverse motion and ramp.
  const reference = Math.max(Math.sqrt(4 * range / main + 2 * (closing / main) ** 2) - closing / main,
    Math.sqrt(4 * Math.abs(angle) / handling.turn), speed / main);
  // Per-knot spectral bound independent of yaw. The centred moments sum
  // to zero and their sum of squares is smaller than the stage count.
  let bound = 0;
  for (const a of bank) bound += a.x * a.x + a.y * a.y + a.t * a.t + a.cross * a.cross;
  if (!bound) return;
  let best = Infinity;
  let choice: Burn[] | undefined;
  for (let trial = 0; trial < 4; trial++) {
    const time = clamp(reference * (0.95 + 0.25 * trial), STAGES / TICK_RATE, MAX_TIME);
    const dt = time / STAGES;
    const plan: Knot[] = [];
    for (let j = 0; j < STAGES; j++) {
      const u = j ? (j + 0.5) / STAGES : 0;
      const yaw = h.heading + angle * u * u * (3 - 2 * u) + h.spin * time * u * (1 - u) * (1 - u);
      const co = cosine(yaw), si = sine(yaw);
      for (const axis of bank) {
        const x = axis.x * co - axis.y * si, y = axis.y * co + axis.x * si;
        const high = Math.min(1, axis.high + j * dt * axis.ramp, axis.seconds / dt);
        plan.push({ axis, u: 0, v: 0, high, x, y, moment: 1 - (2 * j + 1) / STAGES });
      }
    }
    const residual = fit(plan, 1 / (STAGES * bound),
      -(vx + drag * dx) / dt, -(vy + drag * dy) / dt, -(omega + turn / SPIN_DRAG) / dt,
      (2 * dx / time - vx) / dt, (2 * dy / time - vy) / dt, (2 * turn / time - omega) / dt);
    const cost = time + 3 * dt * residual + rollout(plan, bank, h, goal, handling, clear, dx, dy, angle, arm, time);
    if (cost < best) {
      choice = plan.slice(0, bank.length);
      best = cost;
    }
    if (time === MAX_TIME) break;
  }
  return choice;
}
