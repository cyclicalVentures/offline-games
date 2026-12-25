import { CELL, GOODS, rockGood, toRadians, type Pose, type RockView } from '../shared';
import { box, packet, poly, ink, type Pen } from './atlas';
import type { Point } from './gestures';

const cache = new WeakMap<string[], HTMLCanvasElement>();
const stone = ['#574f61', '#695f6b', '#786c74', '#5b5766', '#615763', '#534e5b'];
/** Cache each real rock grid. The view replaces its rows when a drill takes a bite. */
function relief(d: RockView) {
  const img = document.createElement('canvas');
  const step = 24;
  img.width = step * Math.max(...d.cells.map((r) => r.length));
  img.height = step * d.cells.length;
  const c = img.getContext('2d')!;
  const solid = (x: number, y: number) => d.cells[y]?.[x] && d.cells[y][x] !== '.';
  for (const [y, row] of d.cells.entries())
    for (let x = 0; x < row.length; x++) {
      if (!solid(x, y)) continue;
      c.save();
      c.translate(x * step, y * step);
      const seed = Math.abs((x + 31) * (y + 15) * 193 + (x ^ y) * 733);
      const ax = 7 + (seed % 9),
        ay = 6 + (seed % 13);
      const up = solid(x, y - 1),
        down = solid(x, y + 1),
        left = solid(x - 1, y),
        right = solid(x + 1, y);
      const tl = !left && !up ? 6 : 0,
        tr = !right && !up ? 5 : 0,
        bl = !left && !down ? 7 : 0,
        br = !right && !down ? 5 : 0;
      poly(
        c,
        d.kind === 'wreck' ? '#567388' : stone[seed % stone.length],
        0,
        tl,
        tl,
        0,
        24 - tr,
        0,
        24,
        tr,
        24,
        24 - br,
        24 - br,
        24,
        bl,
        24,
        0,
        24 - bl,
      );
      poly(c, up ? '#fcddd328' : '#ffecce85', 0, tl, tl, 0, 24 - tr, 0, 24, tr, ax, ay);
      poly(c, left ? '#fff7ed10' : '#ffcbb44a', 0, tl, ax, ay, 0, 24 - bl);
      poly(c, down ? '#140f252a' : '#141631be', 0, 24 - bl, ax, ay, 24, 24 - br, 24 - br, 24, bl, 24);
      if (!right) poly(c, '#221c36bc', 24, tr, 24, 24 - br, ax, ay);
      if (d.kind === 'wreck') box(c, 2, 3, 20, 4, ink);
      const code = rockGood(row[x]);
      if (code !== null && d.live) {
        packet(c, GOODS[code], 12, 12, 23);
      }
      c.restore();
    }
  cache.set(d.cells, img);
  return img;
}

export function asteroid(c: Pen, d: RockView, p: Point, pose: Pose, s: number) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(toRadians(pose.heading));
  const img = cache.get(d.cells) ?? relief(d);
  if (!d.live) c.globalAlpha = 0.5;
  c.drawImage(
    img,
    (-d.pivot.x * s) / CELL,
    (-d.pivot.y * s) / CELL,
    (s * img.width) / 24,
    (s * img.height) / 24,
  );
  c.restore();
}
