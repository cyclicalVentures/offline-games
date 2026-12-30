import {
  CELL, DRAG, SPIN_DRAG, TICK_RATE, TOP_SPIN, TURN, clamp, cosine, dragAt, sine, turnBetween,
  type Cell, type Handling,
} from '../shared';
import type { Hull, Part, PoseSeed } from './state';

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

interface Command extends Burn {
  high: number;
}

interface Knot extends Command {
  x: number;
  y: number;
  moment: number;
  width: number;
  weight: number;
}

const RAD = 2 * 3.141592653589793 / TURN;
const STAGES = 6;
const FINE_STAGES = 12;
const PASSES = 48;
const MAX_TIME = 15;

let previousGrid = false;

/** Journal replay through 28.57 must use the original six equal intervals. */
export function withPose57<T>(play: () => T): T {
  const saved = previousGrid;
  previousGrid = true;
  try {
    return play();
  } finally {
    previousGrid = saved;
  }
}

/** Projection onto a circular sector. Throttle may fall instantly. */
function project(q: Command, u: number, v: number) {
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
 * Minimum time-integrated squared effort subject to terminal velocity and pose.
 * With yaw linearised about a cubic and dt = T/N, weight each column by
 * interval width / dt in both the impulse and centred moment (m = 1 - 2*t/T).
 * The same weight in the effort cancels in the per-actuator projection.
 * For each axis sum(a) = -(v0 + drag*displacement)/dt and, neglecting the
 * variation of drag, sum(m*a) = (2*displacement/T - v0)/dt. These six
 * coordinates couple all actuators and all knots, including counter-thrust.
 *
 * Fixed accelerated dual gradient steps. q = project(A' lambda), followed
 * by lambda += step * (target - A q) and extrapolation. A short horizon
 * may be infeasible. Score its residual instead of assuming convergence.
 */
function fit(plan: Knot[], step: number, ix: number, iy: number, it: number, mx: number, my: number, mt: number,
    dual: number[], passes: number) {
  let [ex, ey, et, px, py, pt] = dual;
  // With target b and matrix A, the dual at scale a is bounded below by
  // a lambda.b - a² |A'lambda|²/2. Maximize that lower bound on [0,1].
  // Infeasible short horizons can produce arbitrarily large multipliers.
  // A shifted multiplier pointing against today's demand starts at zero.
  const gain = ex * ix + ey * iy + et * it + px * mx + py * my + pt * mt;
  if (gain > 0) {
    let norm = 0;
    for (const { axis, moment, x, y, weight } of plan) {
      const vx = ex + moment * px, vy = ey + moment * py, w = et + moment * pt;
      const u = x * vx + y * vy + axis.t * w, v = -y * vx + x * vy + axis.cross * w;
      norm += weight * (u * u + v * v);
    }
    const scale = Math.min(1, gain / norm);
    ex *= scale; ey *= scale; et *= scale;
    px *= scale; py *= scale; pt *= scale;
  } else ex = ey = et = px = py = pt = 0;
  let lastX = 0, lastY = 0, lastT = 0, lastPX = 0, lastPY = 0, lastPT = 0;
  let residual = 0;
  for (let pass = 0; pass < passes; pass++) {
    let ax = ix, ay = iy, at = it, bx = mx, by = my, bt = mt;
    for (const q of plan) {
      const { moment: m, axis } = q;
      const x = ex + m * px, y = ey + m * py, t = et + m * pt;
      project(q, q.x * x + q.y * y + axis.t * t, -q.y * x + q.x * y + axis.cross * t);
      const fx = q.weight * (q.x * q.u - q.y * q.v), fy = q.weight * (q.y * q.u + q.x * q.v);
      const ft = q.weight * (axis.t * q.u + axis.cross * q.v);
      ax -= fx; ay -= fy; at -= ft;
      bx -= m * fx; by -= m * fy; bt -= m * ft;
    }
    if (pass === passes - 1) {
      dual[0] = ex; dual[1] = ey; dual[2] = et;
      dual[3] = px; dual[4] = py; dual[5] = pt;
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
  let last: Cell = hull;
  let effort = 0;
  for (let j = 0; j < plan.length; j += bank.length) {
    const dt = plan[j].width;
    let fx = 0, fy = 0, turn = 0;
    for (let i = 0; i < bank.length; i++) {
      const q = plan[j + i], a = bank[i];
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
 * For longer transfers optimize the next window and the relaxed remainder.
 * Execute only the first command and re-solve from measured state next tick. */
export function solvePose(h: Hull, handling: Handling, aim: Cell, after: number, bank: Axis[],
    goal: Cell, clear: Clear, seed: PoseSeed, old?: PoseSeed, localOnly = false): Burn[] | undefined {
  const arm = Math.sqrt(handling.inertia / handling.mass);
  const dx = aim.x / CELL, dy = aim.y / CELL;
  const angle = turnBetween(h.heading, after), turn = angle * RAD * arm;
  const vx = h.vx / CELL, vy = h.vy / CELL, omega = h.spin * RAD * arm;
  const drag = dragAt(Math.sqrt(h.vx * h.vx + h.vy * h.vy));
  const range = Math.sqrt(dx * dx + dy * dy);
  const main = Math.max(handling.ahead, handling.astern) / CELL;
  const speed = Math.sqrt(vx * vx + vy * vy);
  const closing = range ? (dx * vx + dy * vy) / range : 0;
  // Estimate the transfer time from the two constant-acceleration arcs
  // d = (peak² - closing²)/(2*main) + peak²/(2*brake). Allow for the
  // weaker bank and drag at half speed during braking. This schedules
  // the horizon only. It never selects a direction, flip or actuator.
  const brake = Math.min(handling.ahead, handling.astern) / CELL + 0.5 * speed * dragAt(speed * CELL / 2);
  const horizon = Math.max(Math.sqrt((1 / main + 1 / brake) * (2 * range + closing * closing / main))
    - closing / main, speed / brake);
  // Use a condensed tail while it spans at least the prediction window.
  // Inside that interval solve for the full remaining trajectory to rest.
  if (!localOnly && horizon > 2 * WINDOW)
    return transfer(h, bank, arm, dx, dy, angle, horizon - WINDOW, goal, handling, clear, seed, old);

  // Ideal accelerate/brake time, ignoring transverse motion and ramp.
  const reference = Math.max(Math.sqrt(4 * range / main + 2 * (closing / main) ** 2) - closing / main,
    Math.sqrt(4 * Math.abs(angle) / handling.turn), speed / main);
  // Weighted centred moments sum to zero and their weighted sum of
  // squares is at most the stage count, independent of yaw.
  let bound = 0;
  for (const a of bank) bound += a.x * a.x + a.y * a.y + a.t * a.t + a.cross * a.cross;
  if (!bound) return;
  // Refine only when every available jet could sustain full thrust through
  // the longest trial. Short control intervals otherwise let a projected
  // burst exhaust the store before a bot delivers the next packet.
  const longest = clamp(reference * (0.95 + 0.25 * 3), STAGES / TICK_RATE, MAX_TIME);
  const refine = !localOnly && !previousGrid && bank.every(a => !a.part || a.seconds >= longest);
  let best = Infinity;
  let choice: Burn[] | undefined;
  for (let trial = 0; trial < 4; trial++) {
    const time = clamp(reference * (0.95 + 0.25 * trial), STAGES / TICK_RATE, MAX_TIME);
    // Trial times increase and every other term in the score is nonnegative.
    if (time >= best) break;
    // Shorter input blocks at both ends, longer blocks in the middle.
    // Keep the original horizon, with at least one game tick per control.
    const count = refine ? Math.min(FINE_STAGES, Math.floor(time * TICK_RATE + 1e-9)) : STAGES;
    const dt = time / count;
    const edge = Math.floor(count / 4);
    const fine = Math.max(1 / TICK_RATE, dt / 2);
    const middle = (time - 2 * edge * fine) / (count - 2 * edge);
    const plan: Knot[] = [];
    let start = 0;
    for (let j = 0; j < count; j++) {
      const width = !refine ? dt : j < edge || j >= count - edge ? fine : middle;
      const mid = (start + width / 2) / time;
      // Preserve floating point operation order on the old grid.
      const u = !j ? 0 : refine ? mid : (j + 0.5) / count;
      const moment = refine ? 1 - 2 * mid : 1 - (2 * j + 1) / count;
      const yaw = h.heading + angle * u * u * (3 - 2 * u) + h.spin * time * u * (1 - u) * (1 - u);
      const co = cosine(yaw), si = sine(yaw);
      for (const axis of bank) {
        const x = axis.x * co - axis.y * si, y = axis.y * co + axis.x * si;
        const high = Math.min(1, axis.high + (refine ? start : j * dt) * axis.ramp, axis.seconds / width);
        plan.push({ axis, u: 0, v: 0, high, x, y, moment, width, weight: width / dt });
      }
      start += width;
    }
    const dual = [0, 0, 0, 0, 0, 0];
    // Shift the previous affine adjoint e + p(1 - 2t/T) by exactly one
    // game tick and express it in this trial's new moment basis. There is
    // no discrete stage to pop. Rebuild all projections at the current pose.
    if (old && old.time > 0 && old.values.length === 6) {
      const slope = time / old.time;
      const origin = 1 - (time + 2 / TICK_RATE) / old.time;
      for (let i = 0; i < 3; i++) {
        dual[i] = old.values[i] + origin * old.values[i + 3];
        dual[i + 3] = slope * old.values[i + 3];
      }
    }
    const residual = fit(plan, 1 / (count * bound),
      -(vx + drag * dx) / dt, -(vy + drag * dy) / dt, -(omega + turn / SPIN_DRAG) / dt,
      (2 * dx / time - vx) / dt, (2 * dy / time - vy) / dt, (2 * turn / time - omega) / dt, dual, localOnly ? 24 : PASSES);
    const cost = time + 3 * dt * residual + rollout(plan, bank, h, goal, handling, clear, dx, dy, angle, arm, time);
    if (cost < best) {
      seed.time = time;
      seed.values = dual;
      choice = plan.slice(0, bank.length);
      best = cost;
    }
    if (time === MAX_TIME) break;
  }
  return choice;
}

// Longer transfers. The horizon and iteration count bound the work even
// when hundreds of cells remain. No elapsed wall time enters the solve.
const WINDOW = 4;
const STEPS = 8;
const DT = WINDOW / STEPS;
const ITERATIONS = 36;
const REFINEMENTS = 12;
const INTERVAL = TICK_RATE * DT;
const EFFORT = 0.01 * DT;

/** The shifted first block contains dt - 0.1 seconds of a and 0.1 of b.
 * Preserve their integrated input as the starting guess on the new grid. */
export function shifted(a: number, b: number, dt: number): number {
  const fraction = 1 / TICK_RATE / dt;
  return a * (1 - fraction) + b * fraction;
}

interface Sample extends Command {
  seconds: number;
}

/** Direct shooting in the rotating frame. Minimize the cost of the remaining
 * trip after eight half-second inputs. For a double integrator with distance
 * d left, speed v and time T to rest, minimum integrated squared acceleration
 * is (|v|² + 3 |2d/T - v|²) / T. Use this relaxed value as the terminal cost,
 * scaled by T/2, and add a small quadratic control effort. Include yaw and
 * angular speed in the same norm via the radius of gyration. The prefix uses
 * actual actuator axes, drag and spin saturation. The tail is a cost estimate,
 * not a claim that the remaining transfer is feasible in exactly T seconds.
 */
function transfer(h: Hull, bank: Axis[], arm: number, dx: number, dy: number, angle: number,
    tail: number, goal: Cell, handling: Handling, clear: Clear, seed: PoseSeed, old?: PoseSeed): Burn[] | undefined {
  const count = bank.length;
  let norm = 0;
  for (const a of bank) norm += a.x * a.x + a.y * a.y + a.t * a.t + a.cross * a.cross;
  if (!norm) return;
  const empty = () => Array.from({ length: count * STEPS }, (_, k): Sample =>
    ({ axis: bank[k % count], u: 0, v: 0, high: 1, seconds: 0 }));
  let plan = empty(), trial = empty();
  const gradient = new Float64Array(plan.length * 2);
  const tape = Array.from({ length: STEPS }, () =>
    ({ cos: 0, sin: 0, ax: 0, ay: 0, wx: 0, wy: 0, damping: 0, dw: 0 }));
  const offsetX = h.pivot.x - handling.centre.x * CELL, offsetY = h.pivot.y - handling.centre.y * CELL;
  const maxSpin = TOP_SPIN * arm * RAD;
  const weight = 2 / tail;

  // One forward sweep per trial. Only accepted trials replace the gradient.
  // Check the final predicted pivot path before issuing any burn.
  function evaluate(path: Sample[], best: number, check = false) {
    let x = dx, y = dy, t = angle * RAD * arm;
    let vx = h.vx / CELL, vy = h.vy / CELL, w = h.spin * arm * RAD;
    let last: Cell = h, work = 0;
    for (let j = 0; j < STEPS; j++) {
      let fx = 0, fy = 0, ft = 0;
      for (let i = 0; i < count; i++) {
        const { axis: a, u, v } = path[j * count + i];
        fx += a.x * u - a.y * v;
        fy += a.y * u + a.x * v;
        ft += a.t * u + a.cross * v;
        work += u * u + v * v;
      }
      const dw = 1 - DT / SPIN_DRAG;
      const next = clamp((w + DT * ft) * dw, -maxSpin, maxSpin);
      const previous = t;
      t -= DT * (w + next) / 2;
      w = next;
      const yaw = h.heading + angle - (previous + t) / (2 * arm * RAD);
      const cos = cosine(yaw), sin = sine(yaw);
      const ax = fx * cos - fy * sin, ay = fy * cos + fx * sin;
      const wx = vx + DT * ax, wy = vy + DT * ay;
      const damping = 1 - DT * dragAt(CELL * Math.sqrt(wx * wx + wy * wy));
      x -= DT * (vx + wx * damping) / 2;
      y -= DT * (vy + wy * damping) / 2;
      vx = wx * damping;
      vy = wy * damping;
      if (check) {
        const heading = h.heading + angle - t / (arm * RAD);
        const co = cosine(heading), si = sine(heading);
        const pivot = { x: goal.x - x * CELL + offsetX * co - offsetY * si,
          y: goal.y - y * CELL + offsetY * co + offsetX * si };
        if (!clear(last, pivot)) return Infinity;
        last = pivot;
      } else {
        const b = tape[j];
        b.cos = cos; b.sin = sin; b.ax = ax; b.ay = ay;
        b.wx = wx; b.wy = wy; b.damping = damping;
        b.dw = Math.abs(next) < maxSpin ? dw : 0;
      }
    }
    const ex = weight * x - vx, ey = weight * y - vy, et = weight * t - w;
    const cost = 0.5 * (vx * vx + vy * vy + w * w + 3 * (ex * ex + ey * ey + et * et) + EFFORT * work);
    if (cost < best && !check) {
      // Differentiate backwards through linear damping, the midpoint
      // rotation and spin. Changing torque now changes every later thrust
      // direction. The wheel participates even without a final yaw error.
      const gx = 3 * weight * ex, gy = 3 * weight * ey;
      let gt = 3 * weight * et, gvx = vx - 3 * ex, gvy = vy - 3 * ey, gw = w - 3 * et;
      for (let j = STEPS - 1; j >= 0; j--) {
        const b = tape[j];
        let ux = gvx - DT * gx / 2, uy = gvy - DT * gy / 2;
        const speed = Math.sqrt(b.wx * b.wx + b.wy * b.wy);
        const dd = speed ? DT * DRAG.each * CELL * (ux * b.wx + uy * b.wy) / speed : 0;
        ux = ux * b.damping - b.wx * dd;
        uy = uy * b.damping - b.wy * dd;
        const mx = DT * (ux * b.cos + uy * b.sin), my = DT * (uy * b.cos - ux * b.sin);
        const yaw = DT * (-ux * b.ay + uy * b.ax) / arm;
        const end = gt - yaw / 2;
        const torque = (gw - DT * end / 2) * b.dw;
        for (let i = 0; i < count; i++) {
          const k = j * count + i;
          const { axis: a, u, v } = path[k];
          gradient[k * 2] = a.x * mx + a.y * my + DT * a.t * torque + EFFORT * u;
          gradient[k * 2 + 1] = -a.y * mx + a.x * my + DT * a.cross * torque + EFFORT * v;
        }
        gw = torque - DT * end / 2;
        gt -= yaw;
        gvx = ux - DT * gx / 2;
        gvy = uy - DT * gy / 2;
      }
    }
    return cost;
  }

  // Coast is the fresh incumbent. The time-shifted previous input consumes
  // one trial and must beat it under today's dynamics. Every trial goes
  // through current slew, energy and cone limits in chronological order.
  // Stagger a full update once per block. A rejected seed keeps the full
  // budget. Every tick still replans and screens the selected path.
  let scale = 1 / (4 * norm * STEPS * DT * DT);
  let best = evaluate(plan, Infinity);
  let budget = ITERATIONS;
  for (let pass = 0; pass < budget; pass++) {
    const shift = !pass && old?.time === 0 && old.values.length === 2 * plan.length ? old.values : null;
    for (let k = 0; k < plan.length; k++) {
      const q = trial[k], a = q.axis, last = trial[k - count];
      const energy = last ? last.seconds : a.seconds;
      const cap = last ? Math.sqrt(last.u * last.u + last.v * last.v) + a.ramp * DT : a.high;
      q.high = a.part ? Math.min(1, energy / DT, cap) : 1;
      if (shift) {
        const next = (k + count) * 2;
        project(q, shifted(shift[2 * k], shift[next] ?? 0, DT),
          shifted(shift[2 * k + 1], shift[next + 1] ?? 0, DT));
      } else project(q, plan[k].u - scale * gradient[2 * k], plan[k].v - scale * gradient[2 * k + 1]);
      q.seconds = Math.max(0, energy - DT * Math.sqrt(q.u * q.u + q.v * q.v));
    }
    const next = evaluate(trial, best);
    if (next < best) {
      if (shift && (h.id + seed.tick) % INTERVAL) budget = REFINEMENTS;
      const swap = plan;
      plan = trial;
      trial = swap;
      best = next;
      scale *= 1.45;
    } else scale *= 0.45;
  }
  if (!Number.isFinite(evaluate(plan, best, true))) return;
  for (const q of plan) seed.values.push(q.u, q.v);
  return plan.slice(0, count);
}
