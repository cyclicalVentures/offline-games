import { DRAG, SPIN_DRAG, TOP_SPIN, dragAt, topSpeed, type Handling } from './layout';
import { TURN } from './units';

/**
 * How ships get from one place to another. The autopilot, the times that the game shows and the plans of the rivals all go
 * by the same sums, so that nobody counts on something that a ship cannot do.
 */

/** Ships plan to stop with this share of their braking power, so they do not overshoot. */
export const BRAKING = 0.75;
/** A turn uses this much of its push to get going and to end, and never goes quite as fast as a ship can turn. */
export const TURNING = { push: 0.8, top: 0.9 };

export interface Stretch {
  /** World units. */
  far: number;
  seconds: number;
}
/** What it takes to get from one speed down to another with this much push against the way. Drag helps. */
export function slowDown(from: number, to: number, push: number): Stretch {
  if (from <= to) return { far: 0, seconds: 0 };
  // Simpson's rule over four parts of the speed is right to a few parts in a thousand.
  let seconds = 0,
    far = 0;
  for (let i = 0; i <= 4; i++) {
    const v = to + ((from - to) * i) / 4;
    const share = (i === 0 || i === 4 ? 1 : i % 2 ? 4 : 2) / Math.max(1, push + v * dragAt(v));
    seconds += share;
    far += share * v;
  }
  const part = (from - to) / 12;
  return { far: far * part, seconds: seconds * part };
}
/** What it takes to get from one speed up to another, which has to be less than the push can hold. */
function speedUp(to: number, push: number): Stretch {
  let seconds = 0,
    far = 0;
  for (let i = 0; i <= 8; i++) {
    const v = (to * i) / 8;
    const share = (i === 0 || i === 8 ? 1 : i % 2 ? 4 : 2) / Math.max(1, push - v * dragAt(v));
    seconds += share;
    far += share * v;
  }
  return { far: (far * to) / 24, seconds: (seconds * to) / 24 };
}
/** The highest speed from which it gets down to another one within this far. */
export function speedFor(far: number, to: number, push: number): number {
  if (far <= 0) return to;
  // Without drag it would be a little less, so it starts there and closes in from below.
  let v = Math.sqrt(to * to + 2 * push * far);
  for (let i = 0; i < 4; i++) v += ((far - slowDown(v, to, push).far) * (push + v * dragAt(v))) / Math.max(1, v);
  return Math.max(to, v);
}
/** Seconds to turn by an angle and stop there. */
export function turnTime(angle: number, turn: number): number {
  if (angle <= 0) return 0;
  if (turn <= 0) return Infinity;
  const push = turn * TURNING.push,
    // A ship with a weak push never gets to turn fast, because turning is slowed down as well.
    most = Math.min(TOP_SPIN, turn * SPIN_DRAG) * TURNING.top;
  return push * angle <= most * most ? 2 * Math.sqrt(angle / push) : angle / most + most / push;
}

/**
 * e to the power of -x, and the natural logarithm. The ones of the language differ in their last digits from one browser to the
 * next, and then the phones of a match would no longer agree.
 */
function fading(x: number): number {
  if (x > 40) return 0;
  const y = x / 16;
  let e = (12 - 6 * y + y * y) / (12 + 6 * y + y * y);
  for (let i = 0; i < 4; i++) e *= e;
  return e;
}
function logarithm(x: number): number {
  let twos = 0;
  while (x < 0.7) {
    x *= 2;
    twos--;
  }
  while (x > 1.4) {
    x /= 2;
    twos++;
  }
  const s = (x - 1) / (x + 1),
    q = s * s;
  return twos * 0.6931471805599453 + 2 * s * (1 + q * (1 / 3 + q * (1 / 5 + q * (1 / 7 + q / 9))));
}
/** Drag takes a fixed share of the speed in a second, and more of it the faster a ship is: it doubles at this speed. */
const dragRatio = () => DRAG.still / DRAG.each;
/** How far a ship gets in so many seconds without a push, and the speed that it keeps. */
export function glide(speed: number, seconds: number): { far: number; kept: number } {
  if (speed <= 0 || seconds <= 0) return { far: 0, kept: Math.max(0, speed) };
  const left = fading(DRAG.still * seconds),
    more = 1 + (speed / dragRatio()) * (1 - left);
  return { far: logarithm(more) / DRAG.each, kept: (speed * left) / more };
}
/** The speed that is left after gliding this far. Below 0 it never gets there. */
export const speedAfter = (far: number, speed: number) => (speed + dragRatio()) * fading(far * DRAG.each) - dragRatio();
/** Seconds to glide this far. Infinity when it never gets there. */
export function glideTime(far: number, speed: number): number {
  if (far <= 0) return 0;
  const left = 1 - ((1 / fading(far * DRAG.each) - 1) * dragRatio()) / speed;
  return left > 0 ? -logarithm(left) / DRAG.still : Infinity;
}
/** What it takes to turn for so many seconds, gliding on, and only then to brake with this push. */
export function flipDown(from: number, to: number, push: number, about: number): Stretch {
  const on = glide(from, about);
  const { far, seconds } = slowDown(Math.max(to, on.kept), to, push);
  return { far: far + on.far, seconds: seconds + about };
}
/** The highest speed from which it gets down to another one within this far when it has to turn first. */
export function flipSpeed(far: number, to: number, push: number, about: number): number {
  if (far <= 0) return to;
  let low = to,
    high = speedFor(far, to, push);
  for (let i = 0; i < 9; i++) {
    const v = (low + high) / 2;
    if (flipDown(v, to, push, about).far > far) high = v;
    else low = v;
  }
  return low;
}

/** What a trip needs to know of a ship. Whoever leaves out the pushes to the sides has none. */
export type Mover = Pick<Handling, 'ahead' | 'astern' | 'turn'> & Partial<Pick<Handling, 'left' | 'right'>>;
/** The hardest that it can push any one way, which is how it flies, and what pushes the other way meanwhile. */
function engines({ ahead, astern, left = 0, right = 0 }: Mover): { main: number; back: number } {
  const main = Math.max(ahead, astern, left, right);
  return { main, back: main === ahead ? astern : main === astern ? ahead : main === left ? right : left };
}
/**
 * The way to come to rest that takes less time from a speed: pushing back as it lies, if it has a thruster for that, or turning
 * right round first and using its strongest push. Null when nothing but drag slows it down.
 */
export function stopFrom(speed: number, mover: Mover): (Stretch & { flip: boolean }) | null {
  const { main, back } = engines(mover);
  const direct = back > 0 ? { ...slowDown(speed, 0, back * BRAKING), flip: false } : null;
  const about = turnTime(TURN / 2, mover.turn);
  if (!main || about === Infinity) return direct;
  // Afterwards it turns back.
  const flip = { ...flipDown(speed, 0, main * BRAKING, about), flip: true };
  flip.seconds += about;
  return !direct || flip.seconds < direct.seconds ? flip : direct;
}

/** Seconds that it takes to come to lie just as it should. */
const SETTLE = 2;
/** Seconds to fly this many world units and stop there, with the time to speed up and turn. Null when it cannot fly. */
export function flightTime(mover: Mover, far: number): number | null {
  if (far <= 0) return 0;
  const { main } = engines(mover);
  // One that can neither brake nor turn never gets anywhere to stay.
  if (!main || !stopFrom(1, mover)) return null;
  const whole = (v: number) => {
    const up = speedUp(v, main),
      down = stopFrom(v, mover)!;
    return { far: up.far + down.far, seconds: up.seconds + down.seconds + SETTLE };
  };
  const cruise = topSpeed(main) * 0.94;
  const most = whole(cruise);
  if (most.far <= far) return most.seconds + (far - most.far) / cruise;
  // Too short a way to get that fast.
  let low = 0,
    high = cruise;
  for (let i = 0; i < 10; i++) {
    const v = (low + high) / 2;
    if (whole(v).far > far) high = v;
    else low = v;
  }
  const { far: flown, seconds } = whole(low || high);
  return seconds + Math.max(0, far - flown) / Math.max(1, low || high);
}
