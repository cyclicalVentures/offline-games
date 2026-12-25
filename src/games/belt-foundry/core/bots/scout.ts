import { RAW, distance, type Command } from '../../shared';
import { STELLIUM, searchTimes, unseen } from './fog';
import type { Orders } from './foreman';
import { waits, type Mind } from './mind';
import { expected } from './rocks';
import { flight, reach, toRock, type Survey } from './survey';

/** Credits a second a search is worth once missing ore holds everything up. About as much as fair digging. */
const URGENT = 8;

/** Ore it can count on: what should still be on the resting rocks it knows of when it gets there. */
export function charted(s: Survey, mind: Mind): number[] {
  const known = RAW.map(() => 0);
  for (const [id, deposit] of Object.entries(s.view.deposits)) {
    if (deposit.leaves !== null || waits(mind, 'rock' + id, s.tick)) continue;
    const lies = expected(s.view, mind, deposit, toRock(s, deposit));
    known.forEach((n, g) => (known[g] = n + lies[g]));
  }
  return known;
}

/**
 * Ore that holds everything up and that no rock it knows of has, by kind. A
 * search takes a while, so a kind it has never found counts some time before the
 * end of the project depends on it.
 */
export function dearth(s: Survey, mind: Mind, { needs, soon }: Orders): number[] {
  const known = charted(s, mind);
  const times = searchTimes(s.view, s.means.sight, s.motion.speed / 1000);
  return RAW.map((_, g) => {
    const now = Math.max(0, Math.round(soon.short[g] - s.depot[g] - known[g]));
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
  const known = charted(s, mind);
  const missing = RAW.flatMap((_, g) => (Math.round(orders.needs.short[g] - known[g]) > 0 ? [g] : []));
  if (!missing.length) return [];
  const { radius } = s.view.map;
  const dark = unseen(
    s.view,
    missing.every((g) => g === STELLIUM),
  );
  // A radar without energy sees nothing, so this goes by what the ship can see right now.
  const { sight } = s;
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
