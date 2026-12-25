import { RAW, distance, type View } from '../../shared';

export const STELLIUM = RAW.length - 1;
/** Stellium lies in the outer belt, as every player can read. Other ore turns up anywhere. */
const OUTER = 0.55;

/** Middles of the fog tiles it has not seen, in cells, with the ones that count for a search. */
export function unseen(view: View, outer: boolean): { x: number; y: number }[] {
  const { fog, radius } = view.map;
  const tiles: { x: number; y: number }[] = [];
  fog.seen.forEach((row, j) => {
    for (let i = row.indexOf('0'); i >= 0; i = row.indexOf('0', i + 1)) {
      const x = -radius + (i + 0.5) * fog.tile,
        y = -radius + (j + 0.5) * fog.tile;
      const far = distance(0, 0, x, y);
      if (far <= radius && (!outer || far >= radius * OUTER)) tiles.push({ x: x / 1000, y: y / 1000 });
    }
  });
  return tiles;
}

/** Seconds until something new drifts in, when there is nothing left to find. */
const WAIT = 400;
/** Seconds it should take to find a new rock of each kind, sweeping the dark part of the belt. */
export function searchTimes(view: View, sight: number, speed: number): number[] {
  const tile = view.map.fog.tile / 1000,
    radius = view.map.radius / 1000;
  const time = (outer: boolean, rocks: number) => {
    const area = unseen(view, outer).length * tile * tile;
    const all = 3.14 * radius * radius * (outer ? 1 - OUTER * OUTER : 1);
    // As many as should lie in the dark. With less than one, there may be nothing at all.
    const hidden = Math.min(1, area / all) * rocks;
    return Math.min(WAIT, 20 + area / (2 * sight * speed) / (hidden + 1) + Math.max(0, 1 - hidden) * WAIT);
  };
  // Every map has three fields of each ordinary ore and at least four lone rocks of Stellium.
  const any = time(false, 3),
    rare = time(true, 4);
  return RAW.map((_, g) => (g === STELLIUM ? rare : any));
}
