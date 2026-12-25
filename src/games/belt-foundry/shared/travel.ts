import { DRAG, type Handling } from './layout';

/** Ships plan to stop with this share of their braking power, so they do not overshoot. */
export const BRAKING = 0.75;

/** Seconds to fly this many world units and stop there, with the time to speed up and turn. */
export function flightTime({ ahead, speed, turn }: Handling, far: number): number | null {
  if (far <= 0) return 0;
  if (!ahead || !speed) return null;
  // Half a turn to brake, because most ships push hardest straight ahead.
  const flip = turn ? 2 * Math.sqrt(32768 / turn) : 4;
  const cruise = speed * 0.92;
  const ramp = DRAG * 0.75 + cruise / (ahead * BRAKING) / 2;
  return cruise * ramp < far ? far / cruise + ramp : 2 * Math.sqrt((far * ramp) / cruise) + flip / 4;
}
