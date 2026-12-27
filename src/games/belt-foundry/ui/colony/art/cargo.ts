import { packet, ink, type Pen } from '../../atlas';
import { colonyGoods, isSupply } from './goods';
import type { ColonistArt } from './manifest';

type Cargo = NonNullable<ColonistArt['carrying']>;
const sprites = new Map<Cargo, HTMLCanvasElement>();

// The signed atlas only knows industrial goods. Use its renderer for those,
// and exactly the paths supplied to the integrated atlas for the new four.
export function cargo(c: Pen, good: Cargo, x: number, y: number, size: number, turn = 0) {
  let stamp = sprites.get(good);
  if (!stamp) {
    stamp = document.createElement('canvas');
    stamp.width = stamp.height = 72;
    const pen = stamp.getContext('2d')!;
    if (isSupply(good)) {
      pen.scale(3, 3);
      pen.lineJoin = 'round';
      pen.lineWidth = 1.6;
      pen.strokeStyle = ink;
      const [color, path, accent] = colonyGoods[good];
      for (const [paint, d] of [[color, path], accent]) {
        const shape = new Path2D(d);
        pen.fillStyle = paint;
        pen.fill(shape);
        pen.stroke(shape);
      }
    } else packet(pen, good, 36, 36, 70);
    sprites.set(good, stamp);
  }
  c.save();
  c.translate(x, y);
  c.rotate(-turn);
  c.drawImage(stamp, -size / 2, -size / 2, size, size);
  c.restore();
}
