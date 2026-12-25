import { RAW, distance, type Command } from '../../shared';
import { STELLIUM, unseen } from './fog';
import type { Orders } from './foreman';
import type { Mind } from './mind';
import { flight, reach, type Survey } from './survey';

/** Ore it needs that no rock it knows of holds. */
export function uncharted(s: Survey, { needs }: Orders): number[] {
  const known = RAW.map(() => 0);
  for (const deposit of Object.values(s.view.deposits))
    if (deposit.leaves === null) RAW.forEach((good, g) => (known[g] += deposit.stock[good] ?? 0));
  return RAW.flatMap((_, g) => (needs.short[g] > known[g] ? [g] : []));
}

/** Flies to where it can lift the most fog for the time that takes. */
export function scout(s: Survey, mind: Mind, orders: Orders): Command[] {
  if (s.ship.route.length) return [];
  const missing = uncharted(s, orders);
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
