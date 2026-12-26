import { STEPS, cellsOf, type Cell, type Placed } from '../shared';
import type { Pen } from './atlas';
import { index } from './perimeter';

/** How far the trim cuts an outside corner of the hull, in cells: a plain one, and the slope of a wedge. */
const BEVEL = 0.165,
  SLOPE = 0.74;
/** Whether something of the same ship is on a cell. */
export type Has = (x: number, y: number) => boolean;
export function cellsIn(modules: readonly Placed[]): Has {
  const taken = new Set(modules.flatMap((m) => cellsOf(m).map((c) => index(c.x, c.y))));
  return (x, y) => taken.has(index(x, y));
}

/**
 * How much is cut off the outside corner between a side and the one before it.
 * A wedge that is fitted into a corner slopes there. One that stands alone keeps
 * the angle of the draft, with its triangular face pointing up and to the right.
 */
export function cutAt({ type, x, y, rot }: Placed, side: number, has: Has) {
  if (type !== 'wedge') return BEVEL;
  const held = (s: number) => has(x - STEPS[s].x, y - STEPS[s].y);
  return (held(side) && held((side + 3) % 4)) || side === rot ? SLOPE : BEVEL;
}
const along = (p: Cell, step: Cell, d: number): Cell => ({ x: p.x + step.x * d, y: p.y + step.y * d });

/** The real outline of a wedge, clockwise, in cells: exactly what the trim of the hull leaves of it. */
export function wedgeShape(m: Placed, has: Has): Cell[] {
  const free = (side: number) => !has(m.x + STEPS[side].x, m.y + STEPS[side].y);
  return STEPS.flatMap((n, side) => {
    const before = (side + 3) % 4,
      t = STEPS[(side + 1) % 4];
    const corner = { x: m.x + (1 + n.x - t.x) / 2, y: m.y + (1 + n.y - t.y) / 2 };
    if (!free(side) || !free(before)) return [corner];
    const cut = cutAt(m, side, has);
    return [along(corner, n, -cut), along(corner, t, cut)];
  });
}
/** The same, `by` farther in on every side. */
function inset(shape: readonly Cell[], by: number): Cell[] {
  const lines = shape.map((p, i) => {
    const q = shape[(i + 1) % shape.length];
    const far = Math.hypot(q.x - p.x, q.y - p.y);
    // Clockwise with y down, so the inside is on the right.
    const nx = -(q.y - p.y) / far,
      ny = (q.x - p.x) / far;
    return { x: p.x + nx * by, y: p.y + ny * by, dx: (q.x - p.x) / far, dy: (q.y - p.y) / far };
  });
  return lines.map((b, i) => {
    const a = lines[(i + lines.length - 1) % lines.length];
    const det = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(det) < 1e-9) return { x: b.x, y: b.y };
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det;
    return { x: a.x + a.dx * t, y: a.y + a.dy * t };
  });
}
/** Puts the outline of a wedge into the pen, `by` pixels farther in. `s` is a cell in pixels. */
export function traceWedge(c: Pen, m: Placed, s: number, has: Has, by = 0) {
  c.beginPath();
  for (const [i, { x, y }] of inset(wedgeShape(m, has), by / s).entries()) c[i ? 'lineTo' : 'moveTo'](x * s, y * s);
  c.closePath();
}
