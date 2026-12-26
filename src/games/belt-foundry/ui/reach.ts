import { ALL_ROUND, MODULES, boxOf, frontOf, reachOf, toRadians, type Placed } from '../shared';
import { STRIP } from './coverage';
import { cellsIn } from './wedge';
import { brass, coral, deckFont, frost, ink, mint, lettering, print, type Pen } from './atlas';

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
/** Its name plate over the ring around the module, or below it where that is off the screen. The pen stands in the middle of the module. */
function tell(c: Pen, text: string, near: number, color: string, turn: number) {
  c.rotate(-turn);
  c.font = deckFont(lettering.label, false);
  const { d, f } = c.getTransform();
  const y = f / d < near + 70 ? near + 13 : -near - 13;
  const w = c.measureText(text).width + 12;
  c.fillStyle = ink + 'd9';
  c.fillRect(-w / 2, y - 10, w, 20);
  print(c, 0, y, text, color, lettering.label);
}
/** Everything a gun can hit, or the edge where a shield stops shots, straight from the rules. */
export function drawReach(c: Pen, m: Placed, s: number, turn = 0) {
  const reach = reachOf(m);
  if (!reach) return;
  const { from, radius, heading, arc } = reach;
  const all = arc >= ALL_ROUND;
  const [a, b] = all ? [0, tau] : [toRadians(heading - arc), toRadians(heading + arc)];
  const box = boxOf(m);
  const far = radius * s,
    near = Math.min(far, Math.max(30, (Math.max(box.w, box.h) / 2 + 1.1) * s)),
    wide = `${Math.round(((b - a) * 360) / tau)}°`;
  c.save();
  c.translate(from.x * s, from.y * s);
  if (MODULES[m.type].shield) {
    drawFront(c, far, near, a, b, s);
    tell(c, `Stops shots at its front edge · ${wide}`, near, frost, turn);
  } else {
    drawSweep(c, far, near, a, b, all);
    tell(c, all ? `${radius} cells` : `${wide} · ${radius} cells`, near, brass, turn);
  }
  c.restore();
}
/**
 * A shield is only the curve in front of it: no lines at the sides, because nothing is stopped there. The
 * faint strip lies on the safe side, and the dots lead from the module to the middle of its edge.
 */
function drawFront(c: Pen, far: number, near: number, a: number, b: number, s: number) {
  c.lineCap = 'round';
  const deep = Math.min(far, STRIP * s);
  c.beginPath();
  c.arc(0, 0, far, a, b);
  c.arc(0, 0, far - deep, b, a, true);
  c.closePath();
  c.fillStyle = frost + '1c';
  c.fill();
  for (const [width, paint] of [
    [7, ink],
    [3.5, frost],
  ] as const) {
    c.lineWidth = width;
    c.strokeStyle = paint;
    c.beginPath();
    c.arc(0, 0, far, a, b);
    c.stroke();
  }
  const middle = (a + b) / 2;
  const [x, y] = [Math.cos(middle), Math.sin(middle)];
  if (far - deep <= near) return;
  c.setLineDash([1, 7]);
  c.lineWidth = 2.5;
  c.strokeStyle = frost + 'b0';
  c.beginPath();
  c.moveTo(x * near, y * near);
  c.lineTo(x * (far - 6), y * (far - 6));
  c.stroke();
  c.setLineDash([]);
}
/**
 * The wide area of a gun ends at its real range. The ring close to the module shows how far it turns,
 * because the range is mostly off the screen.
 */
function drawSweep(c: Pen, far: number, near: number, a: number, b: number, all: boolean) {
  c.beginPath();
  if (!all) c.moveTo(0, 0);
  c.arc(0, 0, far, a, b);
  if (!all) c.closePath();
  c.fillStyle = brass + '16';
  c.fill();
  c.strokeStyle = brass;
  c.lineWidth = 1.5;
  c.setLineDash([9, 6]);
  c.stroke();
  c.setLineDash([]);
  if (far <= near * 1.15) return;
  for (const [width, paint] of [
    [8, ink],
    [4, brass],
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
