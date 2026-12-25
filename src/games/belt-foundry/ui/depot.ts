import { Shop, ivory, pale, navy, slate, ice, gold, orange, turquoise } from './metal';
import type { Pen } from './atlas';

let hub: HTMLCanvasElement | undefined;

// A single fixed plan. Berthing pads face out, the freight spine is inside
// the pressure ring. Nothing here represents one seat's stored goods.
function station() {
  const pic = document.createElement('canvas');
  pic.width = pic.height = 1024;
  const c = pic.getContext('2d')!;
  c.translate(512, 512);
  c.scale(2.56, 2.56);
  const p = new Shop(c);
  p.dot(0, 0, 174, slate, 8);
  p.dot(0, 0, 166, pale, 3);
  p.dot(0, 0, 146, navy, 4);
  p.dot(0, 0, 129, '#26506a', 4);
  p.dot(0, 0, 111, '#112c41', 5);
  for (let i = 0; i < 8; i++)
    p.at(0, 0, (i * Math.PI) / 4, () => {
      p.plate(-18, -131, 36, 104, pale, 6, 3);
      p.rect(-12, -127, 24, 90, slate, 4, 3);
      for (let k = 0; k < 6; k++) p.rect(-10, -110 + k * 6, 20, 3, '#8ea7b2');
      p.conduit('M-19 -75V-105Q-19 -117 -32 -117H-47', i % 2 ? turquoise : orange, 6);
      p.plate(-52, -177, 104, 58, i % 2 ? slate : ivory, 11, 3);
      p.plate(-34, -190, 68, 54, orange, 7, 3);
      p.rect(-23, -192, 46, 53, navy, 4, 3);
      for (const x of [-20, 1]) {
        p.rect(x, -189, 19, 47, pale, 3, 2);
        p.rect(x + 4, -173, 11, 24, '#617889', 2);
        p.rect(x + 5, -166, 9, 4, gold, 1);
      }
      for (const x of [-46, 36]) {
        p.rect(x, -164, 10, 27, navy, 3, 2);
        for (let j = 0; j < 3; j++) p.rect(x + 2, -162 + j * 8, 6, 5, i % 2 ? gold : ice);
      }
      p.stripe(-25, -131, 50, 7);
      p.dot(62, -147, 5, ice, 2);
    });
  p.dot(0, 0, 82, navy, 4);
  p.dot(0, 0, 72, pale, 3);
  for (let i = 0; i < 12; i++)
    p.at(0, 0, (i * Math.PI) / 6, () => {
      p.plate(-13, -79, 26, 29, i % 3 ? ivory : gold, 4, 2);
      p.grille(-9, -72, 18, 12, 4);
    });
  p.dot(0, 0, 52, '#208899', 5);
  p.dot(0, 0, 43, navy, 3);
  p.rect(-28, -28, 56, 56, orange, 5, 4);
  for (const x of [-15, 15]) p.rect(x - 3, -27, 6, 54, ivory, 0, 2);
  p.rect(-9, -9, 18, 18, ice, 4, 3);
  return pic;
}
export function depotArt(c: Pen, x: number, y: number, r: number) {
  c.drawImage((hub ??= station()), x - r, y - r, 2 * r, 2 * r);
}
