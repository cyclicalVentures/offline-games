import type { Rock } from './state';

// Through 29.59, only asteroids qualified for a mining assignment.
let oldTargets = false;
export const replaying59 = () => oldTargets;
export function withSalvage59<T>(run: () => T): T {
  const before = oldTargets;
  oldTargets = true;
  try { return run(); } finally { oldTargets = before; }
}

/** The remaining material is in lettered cells. A working airlock
 * reserves the entire wreck for Claim, Rescue or a deliberate Mine. */
export const looseWreck = (rock: Rock) =>
  rock.kind === 'wreck' && !rock.ship && rock.rows.some(row => /[a-z]/.test(row));
