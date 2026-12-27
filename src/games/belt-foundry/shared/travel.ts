import { SPIN_DRAG, TOP_SPIN, dragAt, topSpeed, type Handling } from './layout';
import { TURN } from './units';

/**
 * How ships get from one place to another. The autopilot, the times that the game shows and the plans of the rivals all go
 * by the same sums, so that nobody counts on something that a ship cannot do.
 */

/** Ships plan to stop with this share of their braking power, so they do not overshoot. */
export const BRAKING = 0.75;
/** A turn uses this much of its push to get going and to end, and never goes quite as fast as a ship can turn. */
export const TURNING = { push: 0.55, top: 0.9 };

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

/** What it takes to turn for so many seconds, gliding on, and only then to brake with this push. */
export function flipDown(from: number, to: number, push: number, about: number): Stretch {
  // It loses some speed while it turns.
  const kept = from / (1 + dragAt(from) * about);
  const { far, seconds } = slowDown(Math.max(to, kept), to, push);
  return { far: far + ((from + kept) / 2) * about, seconds: seconds + about };
}
/** The highest speed from which it gets down to another one within this far when it has to turn first. */
export function flipSpeed(far: number, to: number, push: number, about: number): number {
  if (far <= 0) return to;
  let low = to,
    high = speedFor(far, to, push) * (1 + dragAt(to) * about);
  for (let i = 0; i < 7; i++) {
    const v = (low + high) / 2;
    if (flipDown(v, to, push, about).far > far) high = v;
    else low = v;
  }
  return low;
}

/** The way to come to rest that takes less time from a speed: pushing back as it is, or turning right round first. */
export function stopFrom(speed: number, { ahead, astern, turn }: Pick<Handling, 'ahead' | 'astern' | 'turn'>): Stretch & { flip: boolean } {
  const direct = slowDown(speed, 0, astern * BRAKING);
  const about = turnTime(TURN / 2, turn);
  if (about === Infinity) return { ...direct, flip: false };
  // Afterwards it turns back.
  const flip = flipDown(speed, 0, ahead * BRAKING, about);
  flip.seconds += about;
  return flip.seconds < direct.seconds ? { ...flip, flip: true } : { ...direct, flip: false };
}

/** Seconds that it takes to come to lie just as it should. */
const SETTLE = 2;
/** Seconds to fly this many world units and stop there, with the time to speed up and turn. Null when it cannot fly. */
export function flightTime(handling: Pick<Handling, 'ahead' | 'astern' | 'turn'>, far: number): number | null {
  if (far <= 0) return 0;
  const { ahead } = handling;
  if (!ahead) return null;
  const whole = (v: number) => {
    const up = speedUp(v, ahead),
      down = stopFrom(v, handling);
    return { far: up.far + down.far, seconds: up.seconds + down.seconds + SETTLE };
  };
  const cruise = topSpeed(ahead) * 0.94;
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
