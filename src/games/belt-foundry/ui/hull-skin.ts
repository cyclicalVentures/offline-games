import { boundsOf, cellsOf, doorsOf, STEPS, type Placed, type Cell } from '../shared';
import { ink, mint, type Pen } from './atlas';
import { areasOf, doorway, GAP, partitions } from './partitions';

import { boundaries, index, key } from './perimeter';
export type Point = [number, number];
const point = (p: Cell, step: Cell, d: number): Point => [p.x + step.x * d, p.y + step.y * d];

/** Walk exposed sides clockwise in deck coordinates. A right turn at a shared
 * vertex keeps diagonal contacts separate. Wells have opposite winding.
 * The slight cut on inside bends is part of the trim, never a walkable cell. */
export function contours(modules: readonly Placed[]) {
  const cells = new Map<number, Placed>();
  for (const m of modules) for (const p of cellsOf(m)) cells.set(key(p), m);
  const loops: Point[][] = [];
  for (const ring of boundaries(cells)) {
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
  return { pieces, rim, facets, joints, pads, ...inside(pieces), bounds: boundsOf(pieces) };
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
