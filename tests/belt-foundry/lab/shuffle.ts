import { boundsOf, inspect, type Placed, type Rot, type ShipView } from '../../../src/games/belt-foundry/shared';
import { foresee } from '../../../src/games/belt-foundry/core/rivals/foresee';
import { def } from './ships';

/**
 * Other arrangements of exactly the same parts, all of them legal for the game's own builder.
 * With a judge it keeps what is better, and without one it wanders about, which gives arrangements nobody thought about.
 */
const BILLS = { bom: { warpCore: {}, manifold: {}, warpGnc: {} } };
export function shuffle(start: readonly Placed[], roll: () => number, rounds: number, judge: ((modules: readonly Placed[]) => number) | null, box = { w: 16, h: 16 }): Placed[] {
  let now = start.map((m) => ({ ...m }));
  // It may always be as large as it was, or nothing would ever change.
  const old = boundsOf(now);
  const room = { w: Math.max(box.w, old.w), h: Math.max(box.h, old.h) };
  let score = judge ? judge(now) : 0;
  let best = now,
    most = score;
  for (let i = 0; i < rounds; i++) {
    const next = now.map((m) => ({ ...m }));
    const a = next[Math.floor(roll() * next.length)];
    const what = roll();
    if (what < 0.5) {
      const b = next[Math.floor(roll() * next.length)];
      if (a.type === b.type) continue;
      // Two of the same size change places. Two others put their corners there and hope for the best.
      [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
    } else if (what < 0.9) {
      const b = next[Math.floor(roll() * next.length)];
      const { w, h } = def(b.type);
      const side = Math.floor(roll() * 4);
      a.x = side === 0 ? b.x + w : side === 1 ? b.x - def(a.type).w : b.x + Math.floor(roll() * w);
      a.y = side === 2 ? b.y + h : side === 3 ? b.y - def(a.type).h : b.y + Math.floor(roll() * h);
      if (a.type === 'airlock') a.rot = Math.floor(roll() * 4) as Rot;
    } else {
      a.x += Math.floor(roll() * 3) - 1;
      a.y += Math.floor(roll() * 3) - 1;
    }
    const size = boundsOf(next);
    if (size.w > room.w || size.h > room.h || !inspect(next, BILLS).operational) continue;
    if (!judge) {
      now = best = next;
      continue;
    }
    const value = judge(next);
    // A little worse is fine early on, so that it does not get stuck.
    if (value < score - 0.05 * (1 - i / rounds) * roll()) continue;
    now = next;
    score = value;
    if (value > most) (best = next), (most = value);
  }
  return best;
}
/** A ship as somebody would see it from outside, all whole, at a place. */
export const seen = (modules: readonly Placed[], x = 0): ShipView =>
  ({ x, y: 0, heading: 0, pivot: { x: 0, y: 0 }, modules: Object.fromEntries(modules.map((m, i) => [i + 1, { ...m, health: 100 }])) }) as unknown as ShipView;

/** Steps on the way from a reactor and from a storage room to each gun and shield, as the bots walk. */
export function ways(modules: readonly Placed[]): number {
  const { doors } = inspect(modules, BILLS);
  const next = modules.map((): number[] => []);
  for (const { a, b } of doors) next[a].push(b), next[b].push(a);
  const from = (test: (m: Placed) => unknown) => {
    const far = modules.map((m) => (test(m) ? 0 : Infinity));
    const queue = modules.flatMap((m, i) => (test(m) ? [i] : []));
    for (let i = 0; i < queue.length; i++)
      for (const j of next[queue[i]]) {
        // A machine is no way through.
        if (far[j] !== Infinity || (def(modules[queue[i]].type).floor !== 'room' && far[queue[i]] !== 0)) continue;
        far[j] = far[queue[i]] + 1;
        queue.push(j);
      }
    return far;
  };
  const energy = from((m) => m.type === 'reactor'),
    steel = from((m) => m.type === 'storage');
  return modules.reduce((n, m, i) => n + (def(m.type).shield ? energy[i] * 3 : def(m.type).weapon ? energy[i] + (def(m.type).weapon!.steel ? steel[i] : 0) : 0), 0);
}
/** How good an arrangement looks on paper: the forecast against some opponents, and short ways to guns and shields. */
export const onPaper = (foes: readonly Placed[][]) => {
  const views = foes.map((f) => seen(f, 40_000));
  return (modules: readonly Placed[]) => {
    const me = seen(modules);
    return views.reduce((n, foe) => n + foresee([me], [foe]).score, 0) / views.length - ways(modules) * 0.004;
  };
};
