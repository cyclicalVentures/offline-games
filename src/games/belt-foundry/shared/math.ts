import { TURN, wrapHeading } from './units';

// Math.sin, atan2 and exp may differ in the last digit between browser engines.
// These use only operations that IEEE 754 rounds exactly, so a saved match
// replays to the same state in Safari, Chrome and Node.

const PI = 3.141592653589793;
const QUARTER = TURN / 4;

function sineQuarter(units: number) {
  const x = (units * PI) / (TURN / 2);
  const s = x * x;
  let term = x,
    sum = x;
  for (let n = 1; n < 9; n++) {
    term = (-term * s) / (2 * n * (2 * n + 1));
    sum += term;
  }
  return sum;
}
export function sine(heading: number): number {
  const h = wrapHeading(heading);
  if (h < QUARTER) return sineQuarter(h);
  if (h < 2 * QUARTER) return sineQuarter(2 * QUARTER - h);
  if (h < 3 * QUARTER) return -sineQuarter(h - 2 * QUARTER);
  return -sineQuarter(4 * QUARTER - h);
}
export const cosine = (heading: number) => sine(heading + QUARTER);

/** The heading that points along (dx, dy). Zero for a zero vector. */
export function headingTo(dx: number, dy: number): number {
  const ax = Math.abs(dx),
    ay = Math.abs(dy);
  if (!ax && !ay) return 0;
  // A rough polynomial, then two corrections with the sine above.
  const r = Math.min(ax, ay) / Math.max(ax, ay);
  let angle = (r * (0.9724 - 0.1919 * r * r) * (TURN / 2)) / PI;
  if (ay > ax) angle = QUARTER - angle;
  const length = Math.sqrt(ax * ax + ay * ay);
  for (let i = 0; i < 2; i++)
    angle += (((ay * cosine(angle) - ax * sine(angle)) / length) * (TURN / 2)) / PI;
  if (dx < 0) angle = TURN / 2 - angle;
  if (dy < 0) angle = TURN - angle;
  return wrapHeading(Math.round(angle));
}

export function exponential(x: number): number {
  const small = x / 256;
  let result = 1 + small * (1 + (small / 2) * (1 + (small / 3) * (1 + (small / 4) * (1 + small / 5))));
  for (let i = 0; i < 8; i++) result *= result;
  return result;
}

export const distance = (ax: number, ay: number, bx: number, by: number) =>
  Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
