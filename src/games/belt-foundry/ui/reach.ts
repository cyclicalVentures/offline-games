import { ALL_ROUND, boxOf, frontOf, reachOf, toRadians, type Placed } from '../shared';
import { cellsIn } from './wedge';
import { coral, deckFont, ink, mint, lettering, print, type Pen } from './atlas';

const tau = Math.PI * 2;

/**
 * The cells a module needs empty in front of an open side, or behind the nozzle of
 * a thruster. Stripes where they are free, a full tint where something is in the way.
 * `others` is the ship around it.
 */
export function drawClearance(c: Pen, m: Placed, s: number, others: readonly Placed[]) {
  const cells = frontOf(m);
  if (!cells.length) return;
  const has = cellsIn(others.filter((o) => o !== m));
  const shut = cells.some(({ x, y }) => has(x, y));
  const color = shut ? coral : mint;
  const xs = cells.map((p) => p.x),
    ys = cells.map((p) => p.y);
  const x = Math.min(...xs) * s,
    y = Math.min(...ys) * s,
    w = (Math.max(...xs) + 1) * s - x,
    h = (Math.max(...ys) + 1) * s - y;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = color + '2b';
  c.fillRect(x, y, w, h);
  for (const p of cells)
    if (has(p.x, p.y)) {
      c.fillStyle = color + '80';
      c.fillRect(p.x * s, p.y * s, s, s);
    }
  const gap = Math.max(6, s * 0.28);
  c.beginPath();
  for (let i = x - h; i < x + w; i += gap) {
    c.moveTo(i, y + h);
    c.lineTo(i + h, y);
  }
  c.lineWidth = gap * 0.22;
  c.strokeStyle = color + '8c';
  c.stroke();
  c.restore();
  c.save();
  c.setLineDash([5, 3]);
  c.lineWidth = Math.min(2, s * 0.08);
  c.strokeStyle = color;
  c.strokeRect(x + 1, y + 1, w - 2, h - 2);
  c.restore();
}
/**
 * Everything a gun can hit, or a shield covers, straight from the rules. The
 * wide area fades out at its real range. The ring close to the module shows
 * how far it turns, because the range is mostly off the screen.
 */
export function drawReach(c: Pen, m: Placed, s: number, color: string, turn = 0) {
  const reach = reachOf(m);
  if (!reach) return;
  const { from, radius, heading, arc } = reach;
  const all = arc >= ALL_ROUND;
  const [a, b] = all ? [0, tau] : [toRadians(heading - arc), toRadians(heading + arc)];
  const far = radius * s;
  const box = boxOf(m);
  c.save();
  c.translate(from.x * s, from.y * s);
  const shape = (r: number) => {
    c.beginPath();
    if (!all) c.moveTo(0, 0);
    c.arc(0, 0, r, a, b);
    if (!all) c.closePath();
  };
  shape(far);
  c.fillStyle = color + '16';
  c.fill();
  c.strokeStyle = color;
  c.lineWidth = 1.5;
  c.setLineDash([9, 6]);
  c.stroke();
  c.setLineDash([]);
  const near = Math.min(far, Math.max(30, (Math.max(box.w, box.h) / 2 + 1.1) * s));
  if (far > near * 1.15) {
    for (const [width, paint] of [
      [8, ink],
      [4, color],
    ] as const) {
      c.lineWidth = width;
      c.strokeStyle = paint;
      c.beginPath();
      c.arc(0, 0, near, a, b);
      c.stroke();
      // The ends point back at the gun.
      if (!all)
        for (const end of [a, b]) {
          c.beginPath();
          c.moveTo(Math.cos(end) * near * 0.82, Math.sin(end) * near * 0.82);
          c.lineTo(Math.cos(end) * near * 1.18, Math.sin(end) * near * 1.18);
          c.stroke();
        }
    }
  }
  c.rotate(-turn);
  const text = all ? `${radius} cells` : `${Math.round(((b - a) * 360) / tau)}° · ${radius} cells`;
  c.font = deckFont(lettering.label, false);
  // Above the ring, or below it where that is off the screen.
  const { d, f } = c.getTransform();
  const y = f / d < near + 70 ? near + 13 : -near - 13;
  const w = c.measureText(text).width + 12;
  c.fillStyle = ink + 'd9';
  c.fillRect(-w / 2, y - 10, w, 20);
  print(c, 0, y, text, color, lettering.label);
  c.restore();
}
