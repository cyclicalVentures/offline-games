import { boundsOf, cellsOf, doorsOf, STEPS, type Placed, type Cell } from '../shared';
import { box, ink, line, mint, type Pen } from './atlas';

type Edge = { start: Cell; end: Cell; side: number; part: Placed };
export type Point = [number, number];
const index = (x: number, y: number) => y * 1024 + x;
const key = ({ x, y }: Cell) => index(x, y);
const point = (p: Cell, step: Cell, d: number): Point => [p.x + step.x * d, p.y + step.y * d];

/** Walk exposed sides clockwise in deck coordinates. A right turn at a shared
 * vertex keeps diagonal contacts separate. Wells have opposite winding.
 * The slight cut on inside bends is part of the trim, never a walkable cell. */
export function contours(modules: readonly Placed[]) {
  const cells = new Map<number, Placed>();
  for (const m of modules) for (const p of cellsOf(m)) cells.set(key(p), m);
  const edges = new Map<number, Edge>();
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
  const loops: Point[][] = [];
  for (const first of edges.values()) {
    const ring: Edge[] = [];
    let edge: Edge | undefined = first;
    while (edge) {
      const side: number = edge.side;
      ring.push(edge);
      edges.delete(key(edge.start) * 4 + side);
      const next: number = key(edge.end) * 4;
      edge =
        edges.get(next + ((side + 1) % 4)) ?? edges.get(next + side) ?? edges.get(next + ((side + 3) % 4));
    }
    const path: Point[] = [];
    for (const [i, e] of ring.entries()) {
      const prev = ring[(i + ring.length - 1) % ring.length];
      if (e.side === prev.side) continue;
      const convex = (prev.side + 1) % 4 === e.side;
      let cut = convex ? 0.165 : 0.11;
      if (convex && e.part.type === 'wedge') {
        // Use the outside corner on fitted wedges. On isolated plates keep
        // the angle of the draft, with its triangular face pointing NE.
        const { x, y, rot } = e.part;
        const supported = (side: number) => cells.has(index(x - STEPS[side].x, y - STEPS[side].y));
        if ((supported(e.side) && supported(prev.side)) || e.side === rot) cut = 0.74;
      }
      path.push(
        point(e.start, STEPS[(prev.side + 1) % 4], -cut),
        point(e.start, STEPS[(e.side + 1) % 4], cut),
      );
    }
    loops.push(path);
  }
  return loops;
}

function geometry(pieces: Placed[]) {
  const rim = new Path2D(),
    facets = new Path2D(),
    joints = new Path2D(),
    pads = new Path2D();
  for (const loop of contours(pieces)) {
    rim.moveTo(...loop[0]);
    for (const [i, [x, y]] of loop.entries()) {
      const [x2, y2] = loop[(i + 1) % loop.length];
      rim.lineTo(x2, y2);
      const dx = x2 - x,
        dy = y2 - y;
      const length = Math.hypot(dx, dy);
      if (dx > 0 || dy < 0) {
        facets.moveTo(x, y);
        facets.lineTo(x2, y2);
      }
      // Long runs have a continuous spine and regularly spaced lockplates.
      if (length < 0.56) continue;
      const tx = dx / length,
        ty = dy / length;
      for (let j = 0.5; j < length; j += 1.06) {
        const a = x + tx * j,
          b = y + ty * j;
        joints.moveTo(a - ty * 0.085, b + tx * 0.085);
        joints.lineTo(a + ty * 0.085, b - tx * 0.085);
      }
      if (length > 1.25) {
        const across = Math.min(0.44, length * 0.16);
        const a = x2 - dx * 0.5,
          b = y2 - dy * 0.5;
        pads.moveTo(a - across * tx, b - across * ty);
        pads.lineTo(a + across * tx, b + across * ty);
      }
    }
    rim.closePath();
  }
  return { rim, facets, joints, pads, links: doorsOf(pieces), bounds: boundsOf(pieces) };
}
export type HullSkin = ReturnType<typeof geometry>;
const cache = new Map<string, HullSkin>();
export function skinFor(pieces: Placed[]) {
  // Live views replace part objects. The geometry depends only on layout,
  // including orientation, not the changing contents of individual rooms.
  const id = pieces.map((m) => [m.type, m.x, m.y, m.rot].join(',')).join(';');
  let skin = cache.get(id);
  if (!skin) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(id, (skin = geometry(pieces)));
  }
  return skin;
}
function edge(c: Pen, p: Path2D, width: number, color: string) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke(p);
}
export function underbody(c: Pen, skin: HullSkin, s: number, color: string) {
  c.save();
  c.scale(s, s);
  c.lineJoin = 'round';
  const p = skin.rim;
  c.save();
  c.translate(0, 0.11);
  edge(c, p, 0.35, '#041021');
  edge(c, p, 0.24, '#233950');
  c.restore();
  edge(c, p, 0.32, ink);
  edge(c, p, 0.24, color);
  c.fillStyle = '#4f677c';
  c.fill(p);
  c.clip(p);
  c.scale(1 / s, 1 / s);
}
export function rim(c: Pen, skin: HullSkin, s: number) {
  c.restore();
  if (s < 6) return;
  c.save();
  c.scale(s, s);
  c.lineJoin = 'round';
  edge(c, skin.rim, 0.187, ink);
  edge(c, skin.rim, 0.139, '#728c9f');
  edge(c, skin.facets, 0.128, '#e4eeea');
  if (s >= 14) {
    edge(c, skin.rim, 0.039, '#afc3ca');
    edge(c, skin.joints, 0.028, '#203a52');
    edge(c, skin.pads, 0.134, '#213748');
    edge(c, skin.pads, 0.087, '#ffb34d');
    edge(c, skin.pads, 0.029, '#ffe6a2');
  }
  c.restore();
}

// Open connections erase wall seams. Hatches are service points, with no
// traversable deck behind the yellow bars. Only real doors get mint jambs.
export function doors(c: Pen, skin: HullSkin, s: number) {
  if (s < 10) return;
  for (const d of skin.links) {
    c.save();
    c.translate((d.x + 0.5) * s, (d.y + 0.5) * s);
    c.rotate((d.side * Math.PI) / 2);
    c.scale(s, s);
    c.translate(0.5, 0);
    if (d.kind === 'open') {
      box(c, -0.17, -0.44, 0.34, 0.88, '#78929f');
      for (const y of [-0.45, 0.41]) box(c, -0.41, y, 0.82, 0.04, '#abc3c9');
    } else if (d.kind === 'hatch') {
      box(c, -0.145, -0.25, 0.23, 0.5, ink, 0.03);
      for (const y of [-0.2, -0.05, 0.1]) box(c, -0.09, y, 0.12, 0.097, '#ffb940');
    } else {
      box(c, -0.164, -0.254, 0.328, 0.508, '#7c9ca9');
      for (const y of [-0.34, 0.224]) {
        box(c, -0.163, y, 0.326, 0.116, ink, 0.025);
        box(c, -0.116, y + 0.021, 0.232, 0.065, mint, 0.016);
      }
      for (const x of [-0.088, 0.088]) line(c, '#a6c4ca', 0.027, x, -0.22, x, 0.22);
      for (const y of [-0.175, -0.04, 0.095]) box(c, -0.022, y, 0.044, 0.077, '#deecdb');
    }
    c.restore();
  }
}

// One deck per scene, bounded to 8 MB. Quantize only the backing raster,
// never camera transforms, bot positions or hit testing. Animated parts,
// readouts, carried packets and workers are composited above this layer.
export class DeckLayer {
  private cached?: { skin: HullSkin; density: number; image: HTMLCanvasElement };
  draw(c: Pen, skin: HullSkin, s: number, paint: (pen: Pen) => void) {
    const { x, y, w, h } = skin.bounds;
    const density = 16 * Math.ceil(s / 8);
    const width = (w + 1) * density,
      height = (h + 1) * density;
    if (s < 23 || width * height > 2_000_000 || Math.max(width, height) > 4096) {
      paint(c);
      return;
    }
    if (this.cached?.skin !== skin || this.cached.density !== density) {
      const image = this.cached?.image ?? document.createElement('canvas');
      image.width = width;
      image.height = height;
      const pen = image.getContext('2d')!;
      pen.translate((0.5 - x) * density, (0.5 - y) * density);
      pen.scale(density / s, density / s);
      paint(pen);
      this.cached = { skin, density, image };
    }
    c.drawImage(this.cached.image, (x - 0.5) * s, (y - 0.5) * s, (w + 1) * s, (h + 1) * s);
  }
}
