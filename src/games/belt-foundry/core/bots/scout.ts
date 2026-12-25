import { RAW, distance, type Command } from '../../shared';
import { STELLIUM, searchTimes, unseen } from './fog';
import type { Orders } from './foreman';
import type { Mind } from './mind';
import { flight, reach, type Survey } from './survey';

/** Credits a second a search is worth once missing ore holds everything up. About as much as fair digging. */
const URGENT = 8;

/** Ore on resting rocks it knows of. */
export function charted({ view }: Survey): number[] {
  const known = RAW.map(() => 0);
  for (const deposit of Object.values(view.deposits))
    if (deposit.leaves === null) RAW.forEach((good, g) => (known[g] += deposit.stock[good] ?? 0));
  return known;
}

/**
 * Ore that holds everything up and that no rock it knows of has, by kind. A
 * search takes a while, so a kind it has never found counts some time before the
 * end of the project depends on it.
 */
export function dearth(s: Survey, mind: Mind, { needs, soon }: Orders): number[] {
  const known = charted(s);
  const times = searchTimes(s.view, s.means.sight, s.motion.speed / 1000);
  return RAW.map((_, g) => {
    const now = Math.max(0, soon.short[g] - known[g]);
    return now || known[g] || mind.finish >= 2 * times[g] ? now : needs.short[g];
  });
}

/**
 * What looking for more ore is worth now, in credits a second. Digging what it
 * knows comes first, because a good find often turns up on the way.
 */
export const searchValue = (s: Survey, mind: Mind, orders: Orders) =>
  dearth(s, mind, orders).some((n) => n > 0) ? URGENT : 0;

/** Flies to where it can lift the most fog for the time that takes. */
export function scout(s: Survey, mind: Mind, orders: Orders): Command[] {
  const known = charted(s);
  const missing = RAW.flatMap((_, g) => (orders.needs.short[g] > known[g] ? [g] : []));
  if (!missing.length) return [];
  const { radius } = s.view.map;
  const dark = unseen(
    s.view,
    missing.every((g) => g === STELLIUM),
  );
  const { sight } = s.means;
  let best: { x: number; y: number } | null = null,
    most = 0;
  const step = 40,
    edge = radius / 1000 - 15;
  for (let y = -edge; y <= edge; y += step)
    for (let x = -edge; x <= edge; x += step) {
      if (distance(0, 0, x, y) > edge) continue;
      let lifted = 0;
      for (const tile of dark) {
        const dx = tile.x - x,
          dy = tile.y - y;
        if (dx * dx + dy * dy <= sight * sight) lifted++;
      }
      if (!lifted) continue;
      const score = lifted / (flight(s, reach(s.ship, { x: x * 1000, y: y * 1000 })) + 12);
      if (score <= most) continue;
      most = score;
      best = { x: Math.round(x * 1000), y: Math.round(y * 1000) };
    }
  if (!best) return [];
  mind.errand = { kind: 'scout', ...best, since: s.tick };
  return [{ type: 'move', moves: [{ ship: s.id, ...best, heading: null }], queue: false }];
}
