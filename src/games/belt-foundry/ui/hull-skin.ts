import { boundsOf, boxOf, cellsOf, doorsOf, MODULES, STEPS, type ModuleDef, type Placed, type Cell } from '../shared';
import { ink, mint, type Pen } from './atlas';
import { areasOf, doorway, GAP, partitions } from './partitions';

import { boundaries, index, key } from './perimeter';
import { cutAt, type Has } from './wedge';
export type Point = [number, number];
const point = (p: Cell, step: Cell, d: number): Point => [p.x + step.x * d, p.y + step.y * d];

/** Walk exposed sides clockwise in deck coordinates. A right turn at a shared
 * vertex keeps diagonal contacts separate. Wells have opposite winding.
 * The slight cut on inside bends is part of the trim, never a walkable cell. */
export function contours(modules: readonly Placed[]) {
  const cells = new Map<number, Placed>();
  for (const m of modules) for (const p of cellsOf(m)) cells.set(key(p), m);
  const has: Has = (x, y) => cells.has(index(x, y));
  const loops: Point[][] = [];
  for (const ring of boundaries(cells)) {
    const path: Point[] = [];
    for (const [i, e] of ring.entries()) {
      const prev = ring[(i + ring.length - 1) % ring.length];
      if (e.side === prev.side) continue;
      const convex = (prev.side + 1) % 4 === e.side;
      const cut = convex ? cutAt(e.part, e.side, has) : 0.11;
      path.push(
        point(e.start, STEPS[(prev.side + 1) % 4], -cut),
        point(e.start, STEPS[(e.side + 1) % 4], cut),
      );
    }
    loops.push(path);
  }
  return loops;
}

/**
 * The open ends of the thrusters, as stretches of the hull's edge. Nothing is
 * drawn across them: the trim stops at both sides of the bell.
 */
interface Nozzle {
  from: Point;
  to: Point;
}
/** How much of the edge is left at each side of the bell, in cells. */
const LIP = 0.13;
export function nozzles(modules: readonly Placed[]): Nozzle[] {
  return modules.flatMap((m) => {
    if (!(MODULES[m.type] as ModuleDef).thrust) return [];
    const { x, y, w, h } = boxOf(m);
    const n = STEPS[m.rot];
    if (n.x) {
      const at = n.x > 0 ? x + w : x;
      return [{ from: [at, y + LIP] as Point, to: [at, y + h - LIP] as Point }];
    }
    const at = n.y > 0 ? y + h : y;
    return [{ from: [x + LIP, at] as Point, to: [x + w - LIP, at] as Point }];
  });
}
/** The parts of a straight stretch that no nozzle opens into, in the same direction. */
export function closed(a: Point, b: Point, open: readonly Nozzle[]): [Point, Point][] {
  const level = a[1] === b[1];
  if (!level && a[0] !== b[0]) return [[a, b]];
  const axis = level ? 0 : 1,
    line = 1 - axis,
    way = Math.sign(b[axis] - a[axis]);
  const holes = open
    .filter((o) => o.from[line] === a[line] && o.to[line] === a[line])
    .map((o) => (way > 0 ? [o.from, o.to] : [o.to, o.from]))
    .filter(([p, q]) => (q[axis] - a[axis]) * way > 0 && (b[axis] - p[axis]) * way > 0)
    .sort((p, q) => (p[0][axis] - q[0][axis]) * way);
  const parts: [Point, Point][] = [];
  let from = a;
  for (const [p, q] of holes) {
    if ((p[axis] - from[axis]) * way > 0) parts.push([from, p]);
    from = q;
  }
  if ((b[axis] - from[axis]) * way > 0) parts.push([from, b]);
  return parts;
}

/** The thickness of a wall close up, in cells. */
const WALL = 0.2;
/** Walls, doors and hatches of a whole ship, each as one path. Everything about a door runs along its wall. */
function inside(pieces: Placed[]) {
  const walls = new Path2D(),
    corners = new Path2D(),
    sills = new Path2D(),
    tracks = new Path2D(),
    thresholds = new Path2D(),
    darkThresholds = new Path2D(),
    hatches = new Path2D(),
    slots = new Path2D(),
    unlit = new Path2D();
  const doors = doorsOf(pieces);
  const areas = areasOf(pieces, doors);
  const lit = new Set(areas.flatMap((a) => (a.main ? a.modules : [])));
  // Nobody lives there and nobody gets there, so the lights are off. Bots with
  // bunks of their own keep them on, even when they are cut off from the rest.
  const dead = new Set(
    areas
      .filter((a) => !a.main && !a.modules.some((i) => pieces[i].type === 'quarters'))
      .flatMap((a) => a.modules.filter((i) => !lit.has(i))),
  );
  for (const i of dead) for (const { x, y } of cellsOf(pieces[i])) unlit.rect(x, y, 1, 1);
  for (const { x1, y1, x2, y2 } of partitions(pieces, doors)) {
    walls.moveTo(x1, y1);
    walls.lineTo(x2, y2);
    // A dot with square ends fills the corner where two walls meet. Ends at doors stay clear.
    for (const [x, y] of [
      [x1, y1],
      [x2, y2],
    ])
      if (Number.isInteger(x) && Number.isInteger(y)) {
        corners.moveTo(x - 0.001, y);
        corners.lineTo(x + 0.001, y);
      }
  }
  for (const door of doors) {
    if (door.kind === 'open') continue;
    const at = doorway(door),
      way = STEPS[door.side];
    // A stretch of the wall line around the middle of the door, `off` to the side it leads to.
    const line = (path: Path2D, off: number, half: number) => {
      const x = at.x + way.x * off,
        y = at.y + way.y * off;
      path.moveTo(x - way.y * half, y - way.x * half);
      path.lineTo(x + way.y * half, y + way.x * half);
    };
    if (door.kind === 'hatch') {
      line(hatches, -0.045, 0.27);
      line(slots, -0.055, 0.2);
      continue;
    }
    line(sills, 0, GAP);
    for (const off of [-WALL / 2, WALL / 2]) line(tracks, off, GAP);
    line(dead.has(door.a) ? darkThresholds : thresholds, 0, GAP - 0.07);
  }
  return { walls, corners, sills, tracks, thresholds, darkThresholds, hatches, slots, unlit, areas };
}

const between = (n: number, a: number, b: number) => n >= Math.min(a, b) - 1e-9 && n <= Math.max(a, b) + 1e-9;
function geometry(pieces: Placed[]) {
  const rim = new Path2D(),
    trim = new Path2D(),
    facets = new Path2D(),
    joints = new Path2D(),
    pads = new Path2D();
  const open = nozzles(pieces);
  for (const loop of contours(pieces)) {
    rim.moveTo(...loop[0]);
    const runs = loop.flatMap((p, i) => closed(p, loop[(i + 1) % loop.length], open));
    // Begins behind a nozzle, so that no join is missing where the line starts.
    const first = Math.max(0, runs.findIndex(([p], i) => p.some((n, k) => n !== runs[(i + runs.length - 1) % runs.length][1][k])));
    let last: Point | undefined;
    for (const [p, q] of [...runs.slice(first), ...runs.slice(0, first)]) {
      if (!last || last[0] !== p[0] || last[1] !== p[1]) trim.moveTo(...p);
      trim.lineTo(...q);
      last = q;
    }
    if (last && last[0] === runs[first][0][0] && last[1] === runs[first][0][1]) trim.closePath();
    for (const [i, [x, y]] of loop.entries()) {
      const [x2, y2] = loop[(i + 1) % loop.length];
      rim.lineTo(x2, y2);
      const dx = x2 - x,
        dy = y2 - y;
      const length = Math.hypot(dx, dy);
      const kept = closed([x, y], [x2, y2], open);
      const bare = (a: number, b: number) => !kept.some(([p, q]) => between(a, p[0], q[0]) && between(b, p[1], q[1]));
      if (dx > 0 || dy < 0)
        for (const [p, q] of kept) {
          facets.moveTo(...p);
          facets.lineTo(...q);
        }
      // Long runs have a continuous spine and regularly spaced lockplates.
      if (length < 0.56) continue;
      const tx = dx / length,
        ty = dy / length;
      for (let j = 0.5; j < length; j += 1.06) {
        const a = x + tx * j,
          b = y + ty * j;
        if (bare(a, b)) continue;
        joints.moveTo(a - ty * 0.085, b + tx * 0.085);
        joints.lineTo(a + ty * 0.085, b - tx * 0.085);
      }
      if (length > 1.25) {
        const across = Math.min(0.44, length * 0.16);
        const a = x2 - dx * 0.5,
          b = y2 - dy * 0.5;
        if (bare(a - across * tx, b - across * ty) || bare(a, b) || bare(a + across * tx, b + across * ty)) continue;
        pads.moveTo(a - across * tx, b - across * ty);
        pads.lineTo(a + across * tx, b + across * ty);
      }
    }
    rim.closePath();
  }
  return { pieces, rim, trim, facets, joints, pads, ...inside(pieces), bounds: boundsOf(pieces) };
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
  edge(c, skin.trim, 0.35, '#041021');
  edge(c, skin.trim, 0.24, '#233950');
  c.restore();
  edge(c, skin.trim, 0.32, ink);
  edge(c, skin.trim, 0.24, color);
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
  edge(c, skin.trim, 0.187, ink);
  edge(c, skin.trim, 0.139, '#728c9f');
  edge(c, skin.facets, 0.128, '#e4eeea');
  if (s >= 14) {
    edge(c, skin.trim, 0.039, '#afc3ca');
    edge(c, skin.joints, 0.028, '#203a52');
    edge(c, skin.pads, 0.134, '#213748');
    edge(c, skin.pads, 0.087, '#ffb34d');
    edge(c, skin.pads, 0.029, '#ffe6a2');
  }
  c.restore();
}

/** How wide a wall is drawn, in cells. Far away it stays a fine line and never swallows the room. */
export const wallWidth = (s: number) => Math.min(0.24, Math.max(WALL, 1.4 / s)) * Math.min(1, s / 7);

/**
 * The walls between modules and the ways through them. A wall is the same dark
 * line everywhere, with a light lip on either side, so that it stands out from
 * dark machines as well as from the floor. Only real doors leave a gap.
 */
export function doors(c: Pen, skin: HullSkin, s: number) {
  if (s < 3) return;
  const width = wallWidth(s);
  const fill = (p: Path2D, color: string) => {
    c.fillStyle = color;
    c.fill(p);
  };
  c.save();
  c.scale(s, s);
  if (s >= 6) fill(skin.unlit, '#0a1728a8');
  const wall = (wide: number, color: string) => {
    c.lineCap = 'butt';
    edge(c, skin.walls, wide, color);
    c.lineCap = 'square';
    edge(c, skin.corners, wide, color);
  };
  if (s >= 16) wall(width + 0.11, '#b4cad2');
  wall(width, ink);
  if (s >= 8) {
    c.lineCap = 'butt';
    const bar = Math.max(0.075, 1.3 / s);
    edge(c, skin.sills, width, '#5d7684');
    if (s >= 16) edge(c, skin.tracks, 0.045, ink);
    edge(c, skin.thresholds, bar, mint);
    edge(c, skin.darkThresholds, bar, '#7f8f99');
    edge(c, skin.hatches, Math.max(0.2, width), ink);
    edge(c, skin.slots, bar, '#ffb940');
  }
  c.restore();
}

// One deck per scene, bounded to 8 MB. Quantize only the backing raster,
// never camera transforms, bot positions or hit testing. Animated parts,
// readouts, carried packets and workers are composited above this layer.
export class DeckLayer {
  private cached?: { skin: HullSkin; density: number; detailed: boolean; image: HTMLCanvasElement };
  draw(c: Pen, skin: HullSkin, s: number, paint: (pen: Pen) => void, cabins = false) {
    const { x, y, w, h } = skin.bounds;
    // Passenger decks can span hundreds of rooms at overview zoom. Fit the
    // static layer into the same budget, retaining near-retina resolution.
    const detailed = s >= 23; // corridor grates appear at this zoom
    const pixels = 2_000_000;
    const ideal = 16 * Math.ceil(s / 8);
    const density = cabins ? Math.min(ideal, Math.floor(Math.sqrt(pixels / ((w + 1) * (h + 1))))) : ideal;
    const width = (w + 1) * density,
      height = (h + 1) * density;
    if (s < (cabins ? 16 : 23) || density < 1.8 * s || width * height > pixels || Math.max(width, height) > 4096) {
      paint(c);
      return;
    }
    if (this.cached?.skin !== skin || this.cached.density !== density || this.cached.detailed !== detailed) {
      const image = this.cached?.image ?? document.createElement('canvas');
      image.width = width;
      image.height = height;
      const pen = image.getContext('2d')!;
      pen.translate((0.5 - x) * density, (0.5 - y) * density);
      pen.scale(density / s, density / s);
      paint(pen);
      this.cached = { skin, density, detailed, image };
    }
    c.drawImage(this.cached.image, (x - 0.5) * s, (y - 0.5) * s, (w + 1) * s, (h + 1) * s);
  }
}
