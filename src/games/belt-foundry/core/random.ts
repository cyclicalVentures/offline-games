/** Independent seeded streams, saved with the match. Drawing from one never moves another. */
export type Streams = Record<string, number>;

export function streamSeed(seed: number, name: string): number {
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 12)) >>> 0;
}

/** A number from 0 up to, not including, 1. */
export function roll(streams: Streams, name: string): number {
  const a = (streams[name] = (streams[name] + 0x6d2b79f5) >>> 0);
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const below = (streams: Streams, name: string, n: number) => Math.floor(roll(streams, name) * n);
export const between = (streams: Streams, name: string, low: number, high: number) =>
  low + roll(streams, name) * (high - low);

export function shuffle<T>(streams: Streams, name: string, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = below(streams, name, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
