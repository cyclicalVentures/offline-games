import type { View } from '../../../shared';

/**
 * Chance for a rival that tries things out. It is the same on every phone and after every save, for it is worked out from what the
 * rival can see anyway: its seat, the moment, and where the exchanges are. Nothing of it is taken from the chance of the match itself.
 */
export interface Chance {
  /** A number from 0 up to but not including 1. */
  roll: () => number;
  /** One of these, or null when there are none. */
  one: <T>(list: readonly T[]) => T | null;
  /** One of these, each as likely as its weight says, or null when none has any. */
  weighed: <T extends string>(weights: Readonly<Partial<Record<T, number>>>) => T | null;
}
export function chance(seed: number): Chance {
  let a = seed | 0;
  const roll = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    roll,
    one: (list) => (list.length ? list[Math.floor(roll() * list.length)] : null),
    weighed: (weights) => {
      const list = (Object.entries(weights) as [keyof typeof weights, number][]).filter(([, w]) => w > 0);
      let rest = roll() * list.reduce((sum, [, w]) => sum + w, 0);
      for (const [name, w] of list) if ((rest -= w) < 0) return name;
      return list.at(-1)?.[0] ?? null;
    },
  };
}
/** Different for every seat, every moment and every map. */
export function seedOf({ seat, tick, map }: Pick<View, 'seat' | 'tick' | 'map'>): number {
  let seed = Math.imul(tick + 1, 0x9e3779b1) ^ Math.imul(seat + 1, 0x85ebca6b);
  for (const { x, y } of map.stations) seed = Math.imul(seed ^ Math.round(x) ^ Math.imul(Math.round(y), 0xc2b2ae35), 0x27d4eb2f);
  return seed | 0;
}
