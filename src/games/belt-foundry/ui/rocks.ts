import {
  CELL,
  GOODS,
  STEPS,
  isRaw,
  rockGood,
  toRadians,
  type Pose,
  type RivalModuleView,
  type RockView,
  type Good,
} from '../shared';
import { box, disc, hue, ink, line, packet, type Pen } from './atlas';
import { room, tint } from './cutaway';
import type { Point } from './gestures';
import { doors, skinFor } from './hull-skin';
import { boundaries, index } from './perimeter';

type Terrain = Pick<RockView, 'kind' | 'live' | 'ship'> & { cells: readonly string[] };
type Patch = { x: number; y: number; good: Good | null };
const tau = 2 * Math.PI;

// Texture stays attached to the original grid after a bite. Never consume
// simulation randomness, or use remaining ore to seed the visible rock.
function grain(x: number, y: number, n: number) {
  let h = Math.imul(x + 151, 338023) ^ Math.imul(y + 223, 143137) ^ Math.imul(n, 598897);
  h = Math.imul(h ^ (h >>> 15), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function surfaceCells(d: Terrain) {
  const patches = new Map<number, Patch>();
  for (const [y, row] of d.cells.entries()) {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue;
      const code = d.live ? rockGood(row[x]) : null;
      patches.set(index(x, y), { x, y, good: code === null ? null : GOODS[code] });
    }
  }
  return patches;
}

// The same exterior walker as the hull. All wear is inset. Neither the
// outline nor its texture can bridge a channel opened by removing a cell.
function coastline(patches: Map<number, Patch>, wreck: boolean) {
  const path = new Path2D();
  for (const loop of boundaries(patches)) {
    for (const [i, e] of loop.entries()) {
      const { x, y } = e.start;
      const n = STEPS[e.side],
        t = STEPS[(e.side + 1) % 4];
      const prev = loop[(i + loop.length - 1) % loop.length];
      const next = loop[(i + 1) % loop.length];
      const convex = (prev.side + 1) % 4 === e.side;
      const start = convex ? 0.12 + grain(x, y, 4) * 0.16 : 0;
      const end = (e.side + 1) % 4 === next.side ? 0.12 + grain(e.end.x, e.end.y, 4) * 0.16 : 0;
      const at = (u: number, v: number): [number, number] => [x + u * t.x - v * n.x, y + u * t.y - v * n.y];
      if (i === 0) path.moveTo(...at(start, 0));
      else path.lineTo(...at(start, 0));
      if (!wreck) {
        const k = grain(x, y, 6);
        path.lineTo(...at(0.33, k * 0.073));
        path.lineTo(...at(0.48, 0.02 + grain(x, y, 2) * 0.089));
        path.lineTo(...at(0.68, grain(x, y, 3) * 0.055));
      }
      path.lineTo(...at(1 - end, 0));
    }
    path.closePath();
  }
  return path;
}

function stroke(c: Pen, p: Path2D, w: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke(p);
}

// A planar outcrop with a chipped, irregular perimeter. No triangular faces,
// directional side walls or offset cast shadows.
function outcrop(x: number, y: number, rx: number, ry: number, seed: number, sides = 10) {
  const path = new Path2D();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides + seed * 0.73) * tau;
    const r = 0.69 + 0.31 * grain(Math.floor(x * 19), Math.floor(y * 29), i + 39);
    const px = x + Math.cos(a) * rx * r,
      py = y + Math.sin(a) * ry * r;
    if (!i) path.moveTo(px, py);
    else path.lineTo(px, py);
  }
  path.closePath();
  return path;
}

function stone(c: Pen, patches: Map<number, Patch>, wide: number, high: number) {
  box(c, 0, 0, wide, high, '#696575');
  // Broad strata run across cell boundaries. Short branching stress cracks
  // and impact rings help a pilot follow the rock's rotation.
  for (let y = -2; y < high + 2; y += 2)
    for (let x = -2; x < wide + 2; x += 2) {
      const k = grain(x, y, 1);
      const cx = x + grain(x, y, 4) * 2,
        cy = y + grain(x, y, 9) * 2;
      const bed = outcrop(cx, cy, 1.1 + k * 2.35, 1.1 + k * 0.75, k, 13);
      c.fillStyle = ['#726c7b', '#615e70', '#797382', '#625f71', '#706976'][Math.floor(k * 5)];
      c.fill(bed);
      if (k < 0.35) stroke(c, bed, 0.045, '#aaa0a63d');
    }
  for (const { x, y } of patches.values()) {
    const k = grain(x, y, 3),
      u = x + 0.16 + grain(x, y, 2) * 0.68,
      v = y + 0.15 + grain(x, y, 1) * 0.7;
    if (k < 0.067) {
      const r = 0.34 + 0.47 * grain(x, y, 7);
      const crater = outcrop(u, v, r, r, k, 14);
      c.fillStyle = '#514f61';
      c.fill(crater);
      stroke(c, crater, 0.14, '#99909a');
      stroke(c, crater, 0.087, '#464355');
      disc(c, u, v, r * 0.41, '#625d6f');
      disc(c, u - r * 0.07, v + r * 0.1, r * 0.21, '#514d61');
    } else if (k < 0.183) {
      c.save();
      c.translate(u, v);
      c.rotate((Math.floor(grain(x, y, 6) * 6) * tau) / 6);
      const seam = new Path2D(
        'M-1.12 0L-.67 -.16L-.5 -.09L-.1 -.23L.17 .06L.51 -.05L.81 .12L1.66 -.14 M.17 .06L.05 .42L-.26 .54L-.32 .83',
      );
      stroke(c, seam, 0.099, '#938a9759');
      stroke(c, seam, 0.05, '#48475b');
      c.restore();
    }
    const r = 0.037 + grain(x, y, 20) * 0.079;
    if (k > 0.27) {
      disc(c, u, v, r, '#474658ab');
      disc(c, u + 0.16, v - 0.1, r * 0.48, '#4a485ab8');
    }
    if (k > 0.54) line(c, '#a9a2ae9a', 0.047, u - 0.22, v + 0.16, u - 0.12, v + 0.12);
  }
}

function scrap(c: Pen, { x, y }: Patch) {
  const k = grain(x, y, 12);
  box(c, x + 0.017, y + 0.017, 0.966, 0.966, k < 0.5 ? '#526c80' : '#617d8c', 0.063);
  box(c, x + 0.08, y + 0.085, 0.84, 0.055, '#b1c3c6');
  for (const a of [0.14, 0.86]) disc(c, x + a, y + 0.82, 0.05, ink);
  if (k > 0.6) for (let i = 0; i < 4; i++) box(c, x + 0.26 + 0.13 * i, y + 0.27, 0.078, 0.34, '#1c344a');
  if (k < 0.3)
    line(c, '#263647', 0.07, x + 0.11, y + 0.54, x + 0.36, y + 0.4, x + 0.62, y + 0.55, x + 0.74, y + 0.24);
}

const mineral: Record<string, [string, string]> = {
  iron: ['#893d32', '#ffc287'],
  copper: ['#995029', '#ffea86'],
  silica: ['#447768', '#e5ffa7'],
  ice: ['#207995', '#e5ffff'],
  carbon: ['#262941', '#b5bad6'],
  stellium: ['#754689', '#ffe1ff'],
};

// Each ore tile is a section of a continuous seam, with same-material
// joins only. The surface grains differ in shape as well as color.
function veins(c: Pen, patches: Map<number, Patch>) {
  const beds = new Map<Good, Path2D>();
  for (const { x, y, good } of patches.values()) {
    if (!good || !isRaw(good)) continue;
    let bed = beds.get(good);
    if (!bed) beds.set(good, (bed = new Path2D()));
    bed.addPath(outcrop(x + 0.5, y + 0.5, 0.51, 0.515, grain(x, y, 4), 9));
    // Keep the winding of joins and grains identical.
    for (const step of STEPS.slice(0, 2)) {
      if (patches.get(index(x + step.x, y + step.y))?.good !== good) continue;
      const r = 0.15 + grain(x, y, 13) * 0.14;
      if (step.x) bed.rect(x + 0.5, y + 0.5 - r, 1, 2 * r);
      else bed.rect(x + 0.5 - r, y + 0.5, 2 * r, 1);
    }
  }
  for (const [g, p] of beds) {
    stroke(c, p, 0.163, '#222235');
    c.fillStyle = mineral[g][0];
    c.fill(p);
  }
  for (const { x, y, good: g } of patches.values()) {
    if (!g) continue;
    if (!isRaw(g)) {
      packet(c, g, x + 0.5, y + 0.5, 0.77);
      continue;
    }
    const k = grain(x, y, 6);
    c.save();
    c.translate(x + 0.5, y + 0.5);
    c.rotate(k * tau);
    const [dark, light] = mineral[g];
    const color = g === 'carbon' ? '#686f91' : hue(g);
    if (g === 'ice' || g === 'stellium' || g === 'silica') {
      for (let i = -1; i <= 1; i++) {
        const len = i === 0 ? 0.34 : 0.19;
        line(c, color, 0.134, i * 0.185, -len, i * 0.185, len);
        line(c, light, 0.046, i * 0.185, -len, i * 0.185, 0.05);
      }
    } else {
      const patch = outcrop(-0.034, -0.018, 0.39, 0.36, k, g === 'carbon' ? 6 : 9);
      c.fillStyle = color;
      c.fill(patch);
      line(c, light, 0.068, -0.24, -0.086, -0.12, -0.22, 0.02, -0.19);
      if (g === 'copper') line(c, dark, 0.043, -0.21, 0.1, 0.18, -0.04);
      if (g === 'carbon') line(c, dark, 0.046, -0.13, 0.14, 0.12, 0.14);
      disc(c, 0.21, 0.19, 0.092, light);
      disc(c, 0.225, -0.055, 0.046, dark);
    }
    c.restore();
  }
}

type Skin = { image: HTMLCanvasElement; rim: Path2D; w: number; h: number };
const cache = new Map<string, Skin>();
let pixels = 0;
/** Whole rooms of a wreck, dark and dusty. What is only scrap stays as it is. */
function derelict(c: Pen, rooms: NonNullable<Terrain['ship']>['rooms'], step: number) {
  c.save();
  c.scale(1 / step, 1 / step);
  for (const r of rooms) room(c, r, step, { ...r, on: false } as unknown as RivalModuleView);
  doors(c, skinFor(rooms), step);
  for (const r of rooms) tint(c, r, step, '#0f1b2c80', rooms);
  c.restore();
}
function surface(d: Terrain, scale: number) {
  const h = d.cells.length,
    w = Math.max(0, ...d.cells.map((row) => row.length));
  if (!w || !h) return;
  const step = Math.min(
    scale < 7 ? 14 : scale < 21 ? 32 : scale < 42 ? 64 : 100,
    Math.floor(1360 / Math.max(w, h)),
  );
  const rooms = d.live && d.ship?.rooms;
  const inside = rooms ? rooms.map((r) => [r.type, r.x, r.y, r.rot, Math.ceil(r.health / 20)].join()) : [];
  const key = [d.kind, d.live, step, ...d.cells, ...inside].join(':');
  const found = cache.get(key);
  if (found) return found;
  const patches = surfaceCells(d);
  const wreck = d.kind === 'wreck';
  const rim = coastline(patches, wreck);
  const image = document.createElement('canvas');
  image.width = w * step;
  image.height = h * step;
  const c = image.getContext('2d')!;
  c.scale(step, step);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // Exact cell underlay keeps a contact point solid at a chipped corner.
  c.fillStyle = '#192234';
  for (const { x, y } of patches.values()) c.fillRect(x, y, 1, 1);
  c.clip(rim);
  if (wreck) {
    box(c, 0, 0, w, h, '#1e3044');
    for (const patch of patches.values()) scrap(c, patch);
    if (rooms) derelict(c, rooms, step);
  } else stone(c, patches, w, h);
  stroke(c, rim, 0.45, wreck ? '#374c65' : '#514e60');
  stroke(c, rim, 0.29, wreck ? '#99b3ba' : '#968b94');
  stroke(c, rim, 0.17, ink);
  if (d.live) veins(c, patches);
  const skin = { image, rim, w, h };
  pixels += image.width * image.height;
  while (cache.size && (pixels > 5_000_000 || cache.size >= 64)) {
    const oldest = cache.keys().next().value!;
    const old = cache.get(oldest)!.image;
    pixels -= old.width * old.height;
    cache.delete(oldest);
  }
  cache.set(key, skin);
  return skin;
}

export function asteroid(c: Pen, d: Terrain & Pick<RockView, 'pivot'>, p: Point, pose: Pose, s: number, selected = false) {
  const skin = surface(d, s);
  if (!skin) return;
  c.save();
  c.translate(p.x, p.y);
  c.rotate(toRadians(pose.heading));
  c.translate((-d.pivot.x * s) / CELL, (-d.pivot.y * s) / CELL);
  if (!d.live) c.globalAlpha = 0.5;
  c.drawImage(skin.image, 0, 0, skin.w * s, skin.h * s);
  if (selected && s >= 3) {
    c.scale(s, s);
    stroke(c, skin.rim, 2.5 / s, ink);
    stroke(c, skin.rim, 1.35 / s, '#ffc455');
  }
  c.restore();
}
