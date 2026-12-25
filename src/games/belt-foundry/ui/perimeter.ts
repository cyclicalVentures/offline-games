import { STEPS, type Cell } from '../shared';
type Edge<T> = { start: Cell; end: Cell; side: number; part: T };
export const index = (x: number, y: number) => y * 1024 + x;
export const key = ({ x, y }: Cell) => index(x, y);

/** Clockwise boundaries of a cell field. Take a right turn first at a shared
 * vertex, keeping diagonal contacts separate. Enclosed wells wind backwards. */
export function boundaries<T>(cells: ReadonlyMap<number, T>) {
  const edges = new Map<number, Edge<T>>();
  for (const [id, part] of cells) {
    const y = Math.round(id / 1024),
      x = id - 1024 * y;
    for (const [side, n] of STEPS.entries()) {
      if (cells.has(index(x + n.x, y + n.y))) continue;
      const t = STEPS[(side + 1) % 4];
      const start = { x: x + (1 + n.x - t.x) / 2, y: y + (1 + n.y - t.y) / 2 };
      edges.set(key(start) * 4 + side, { start, end: { x: start.x + t.x, y: start.y + t.y }, side, part });
    }
  }
  const loops: Edge<T>[][] = [];
  for (const first of edges.values()) {
    const ring: Edge<T>[] = [];
    let edge: Edge<T> | undefined = first;
    while (edge) {
      const side: number = edge.side;
      ring.push(edge);
      edges.delete(key(edge.start) * 4 + side);
      const next: number = key(edge.end) * 4;
      edge =
        edges.get(next + ((side + 1) % 4)) ?? edges.get(next + side) ?? edges.get(next + ((side + 3) % 4));
    }
    loops.push(ring);
  }
  return loops;
}
