import type { Motion } from './layout';

/** Ships plan to stop with this share of their braking power, so they never overshoot. */
export const BRAKING = 0.8;

/**
 * How fast a ship gets closer to something that moves, if it steers for the
 * point where the two will meet. `dx`, `dy` lead there from the ship and `vx`,
 * `vy` are its speed. Zero when a ship with this top speed can never catch it.
 */
export function closingSpeed(top: number, dx: number, dy: number, vx: number, vy: number): number {
  const far = Math.sqrt(dx * dx + dy * dy);
  if (!far) return top;
  const away = (vx * dx + vy * dy) / far;
  const rest = away * away + top * top - vx * vx - vy * vy;
  return rest > 0 ? Math.max(0, Math.sqrt(rest) - away) : 0;
}

/**
 * Seconds to fly to something and stop beside it, with the time to speed up and
 * brake. Null when a ship that handles like this can never catch it.
 */
export function flightTime(motion: Motion, dx: number, dy: number, vx = 0, vy = 0): number | null {
  const far = Math.sqrt(dx * dx + dy * dy);
  if (!far) return 0;
  const { speed, accel, brake } = motion;
  const pace = accel && brake ? closingSpeed(speed, dx, dy, vx, vy) : 0;
  if (!pace) return null;
  const cruise = far / pace;
  // Getting up to speed and stopping again takes this much longer than passing through.
  const ramp = (speed / accel + speed / (brake * BRAKING)) / 2;
  return cruise >= ramp ? cruise + ramp : 2 * Math.sqrt(cruise * ramp);
}
