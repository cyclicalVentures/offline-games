import { clamp, type Cell } from '../shared';
import { disc, ink, line, poly, type Pen } from './atlas';
import { roll } from './gunfire';

/**
 * The quasar in the middle of the belt, how far it is dangerous, and the bolts it throws out. As with shots, a tick and a
 * number always give the same picture. It only draws. Size, range, and what a bolt does belong to the rules.
 *
 * Shapes say what it is, so it also reads without color: a white core in a wheel of bent streaks, a ring with teeth that
 * point inwards, and bolts that are jagged. Beams and tracers are straight, shells are short and blunt, shields are arcs.
 */
const tau = Math.PI * 2;
/** For words beside it. */
export const rose = '#ffb4e4';
/** From this radius of the danger ring on, in points, there is room for words in it and for bolts as they are. */
export const WORDS = 70;
const hot = '#ff6bc8',
  deep = '#8a3df0',
  white = '#fff8ff';
/** Edge of the kept pictures in pixels, and the part of the disc that the core takes. */
const SIZE = 640,
  CORE = 0.18;

const layer = (draw: (c: Pen) => void) => {
  const el = document.createElement('canvas');
  el.width = el.height = SIZE;
  const c = el.getContext('2d')!;
  c.translate(SIZE / 2, SIZE / 2);
  c.scale(SIZE / 200, SIZE / 200);
  c.lineCap = 'round';
  draw(c);
  return el;
};
/** Light of the disc from the core outwards, 100 units to its edge. */
const heat = (c: Pen, ...stops: [number, string][]) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 100);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
};
/** Streaks that wind in towards the core, wide in the middle and thin at both ends. */
function streaks(c: Pen, paint: string | CanvasGradient, from: number, to: number, count: number, seed: number, wide: number) {
  c.fillStyle = paint;
  for (let i = 0; i < count; i++) {
    const turn = ((i + 0.7 * roll(seed, i)) * tau) / count,
      start = from + (to - from) * 0.45 * roll(seed, i + 40),
      end = to - (to - from) * 0.3 * roll(seed, i + 80);
    const sides: [number, number][][] = [[], []];
    for (let k = 0; k <= 24; k++) {
      const r = start * (end / start) ** (k / 24),
        a = turn - 1.7 * Math.log(r / from),
        half = (wide / 2) * (0.12 + Math.sin((Math.PI * k) / 24)) * (0.35 + r / 110) * (0.6 + 0.7 * roll(seed, i + 120));
      sides.forEach((side, n) => side.push([(r + (n ? half : -half)) * Math.cos(a), (r + (n ? half : -half)) * Math.sin(a)]));
    }
    c.beginPath();
    for (const at of [...sides[0], ...sides[1].reverse()]) c.lineTo(...at);
    c.fill();
  }
}
let kept: Record<'glow' | 'outer' | 'inner' | 'core', HTMLCanvasElement> | undefined;
const pictures = () =>
  (kept ??= {
    glow: layer((c) => {
      c.fillStyle = heat(c, [0, '#ffffff'], [0.2, '#ffe9c2e0'], [0.36, '#ff9a5cb0'], [0.6, '#d93fa078'], [0.84, '#5b2bb84a'], [1, '#3a1c8a00']);
      c.fillRect(-100, -100, 200, 200);
    }),
    outer: layer((c) => {
      streaks(c, heat(c, [0.3, '#ffb27a'], [0.55, '#ff62ae'], [0.8, '#9a55ff'], [1, '#6a3be000']), 34, 98, 13, 3, 7.5);
      streaks(c, '#ffd9f0b0', 40, 88, 7, 9, 2.4);
    }),
    inner: layer((c) => streaks(c, heat(c, [0.15, '#ffffff'], [0.35, '#fff0b8'], [0.55, '#ff9f5a'], [0.7, '#ff6bc800']), 17, 64, 11, 5, 8)),
    core: layer((c) => {
      c.fillStyle = heat(c, [0, '#ffffff'], [0.5, '#ffffff'], [0.56, '#fff6dcd8'], [0.74, '#ffe0a870'], [1, '#ffb87000']);
      c.fillRect(-100, -100, 200, 200);
    }),
  });
/** One kept picture, `r` points from its middle to its edge, with one turn in so many ticks. */
function put(c: Pen, layer: HTMLCanvasElement, at: Cell, r: number, tick = 0, ticks = 1) {
  c.save();
  c.translate(at.x, at.y);
  if (tick) c.rotate(((tick / ticks) % 1) * tau);
  c.drawImage(layer, -r, -r, 2 * r, 2 * r);
  c.restore();
}
/** The disc never gets smaller than this, so that the middle of the map is always found. */
export const LEAST = 9;
/** `r` is the radius of the glowing disc in points. Bolts are drawn on it, and the core after them, so that they come out of it. */
export function drawDisc(c: Pen, at: Cell, r: number, tick: number) {
  const { glow, outer, inner } = pictures(),
    size = Math.max(r, LEAST);
  put(c, glow, at, size);
  put(c, outer, at, size, tick, 260);
  put(c, inner, at, size, tick, 90);
}
export function drawCore(c: Pen, at: Cell, r: number, tick: number) {
  const beat = Math.sin(tick * 0.7) * Math.sin(tick * 0.23);
  put(c, pictures().core, at, Math.max(r, LEAST) * CORE * (2 + 0.12 * beat));
}

/** Points between two teeth of the ring, along it. */
const TOOTH = 30;
/**
 * How far bolts reach. The teeth point to the side that is dangerous. `wide` and `high` are the size of the screen: close
 * up the ring is far longer than it, and only what can be seen is drawn.
 */
export function drawDanger(c: Pen, at: Cell, r: number, wide: number, high: number) {
  const x = wide / 2 - at.x,
    y = high / 2 - at.y;
  const far = Math.hypot(x, y),
    half = Math.hypot(wide, high) / 2;
  if (far > r + half) return;
  const within = r > far + half;
  c.save();
  if (within) {
    c.fillStyle = hot + '12';
    c.fillRect(0, 0, wide, high);
    c.restore();
    return;
  }
  c.beginPath();
  c.arc(at.x, at.y, r, 0, tau);
  c.fillStyle = hot + '12';
  c.fill();
  // The part of the ring that can be on the screen.
  const count = Math.max(10, Math.round((r * tau) / TOOTH)),
    each = tau / count;
  const middle = Math.atan2(y, x),
    span = far > half ? Math.asin(half / far) + each : Math.PI;
  const [from, to] = span >= Math.PI ? [0, count - 1] : [Math.floor((middle - span) / each), Math.ceil((middle + span) / each)];
  const teeth = new Path2D();
  const size = clamp(r / 7, 3.5, 9);
  for (let i = from; i <= to; i++) {
    const a = i * each,
      [u, v] = [Math.cos(a), Math.sin(a)];
    const [px, py] = [at.x + u * r, at.y + v * r];
    teeth.moveTo(px - v * size * 0.62, py + u * size * 0.62);
    teeth.lineTo(px - u * size * 1.25, py - v * size * 1.25);
    teeth.lineTo(px + v * size * 0.62, py - u * size * 0.62);
    teeth.closePath();
  }
  c.beginPath();
  c.arc(at.x, at.y, r, (from - 0.5) * each, (to + 0.5) * each);
  c.lineWidth = 4;
  c.strokeStyle = ink + 'c0';
  c.stroke();
  c.lineWidth = 2;
  c.strokeStyle = hot;
  c.stroke();
  c.fillStyle = hot;
  c.fill(teeth);
  c.restore();
}

/** A jagged way from one point to another. `wild` is how far it strays, as a share of its length. */
function jagged(a: Cell, b: Cell, n: number, wild: number, id: number, k: number) {
  const [x, y] = [b.x - a.x, b.y - a.y];
  const points = [a.x, a.y];
  for (let i = 1; i < n; i++) {
    // From side to side, so that it never comes out straight.
    const off = (i % 2 ? 1 : -1) * (0.55 + 0.45 * roll(id, k + i)) * wild,
      t = (i + 0.3 * (roll(id, k + i + 30) - 0.5)) / n;
    points.push(a.x + x * t - y * off, a.y + y * t + x * off);
  }
  return [...points, b.x, b.y];
}
const flicker = (age: number) => Math.floor(age / 2) * 13;

/**
 * A bolt on its way, seen from any distance. `angle` is where it flies, `age` is in ticks, and `left` is the share of its
 * way that is still ahead: near the end it thins out and falls apart.
 */
export function drawBolt(c: Pen, at: Cell, angle: number, px: number, { id, age, left }: { id: number; age: number; left: number }) {
  const cell = clamp(px, 5, 46),
    fade = clamp(left / 0.18, 0, 1);
  // It grows out of the core during its first ticks. From far away it is shorter, so that twelve still have room.
  const long = Math.max(clamp(8 + 3 * px, 10, 17), cell * 1.9) * clamp(0.35 + age / 5, 0, 1) * (0.55 + 0.45 * fade);
  const [u, v] = [Math.cos(angle), Math.sin(angle)];
  const tail = { x: at.x - u * long, y: at.y - v * long },
    k = flicker(age) + id;
  const way = jagged(tail, at, px < 2 ? 4 : 5, px < 2 ? 0.2 : 0.17, id, k);
  const w = clamp(cell * 0.1, px < 2 ? 1 : 1.3, 4);
  c.save();
  c.lineJoin = 'miter';
  c.lineCap = 'butt';
  c.globalAlpha = 0.35 + 0.65 * fade;
  // The dark edge keeps it apart from bright decks.
  line(c, ink, w * 2 + 3.6, ...way);
  line(c, hot, w * 2 + 0.6, ...way);
  if (px >= 9 && fade > 0.5) {
    // Two short branches to the sides.
    for (const side of [1, -1]) {
      const i = side > 0 ? 4 : 6,
        root = { x: way[i], y: way[i + 1] };
      const turn = angle + Math.PI + side * (0.7 + 0.5 * roll(id, k + side + 7)),
        far = long * 0.36;
      const end = { x: root.x + Math.cos(turn) * far, y: root.y + Math.sin(turn) * far };
      const branch = jagged(root, end, 3, 0.2, id, k + 50 + side);
      line(c, ink, w + 2.4, ...branch);
      line(c, hot, w + 0.4, ...branch);
    }
  }
  line(c, white, w, ...way);
  // A head with four points, two long ones across the way.
  const r = clamp(cell * 0.27, clamp(1.6 + 0.6 * px, 2.2, 3.4), 11) * (0.75 + 0.25 * roll(id, k + 90)) * (0.4 + 0.6 * fade);
  star(c, at, angle, r + 1.6, ink);
  star(c, at, angle, r + 0.4, hot);
  star(c, at, angle, r * 0.68, white);
  if (fade < 1)
    for (let i = 0; i < 3; i++) {
      const turn = angle + (roll(id, i + 11) - 0.5) * 2.4,
        far = r * (1.2 + 2.2 * (1 - fade) * (0.6 + roll(id, i + 14)));
      disc(c, at.x + Math.cos(turn) * far, at.y + Math.sin(turn) * far, 0.7 + w * 0.3, white);
    }
  c.restore();
}
function star(c: Pen, at: Cell, angle: number, r: number, color: string) {
  c.save();
  c.translate(at.x, at.y);
  c.rotate(angle);
  const n = r * 0.3;
  poly(c, color, r * 1.15, 0, n, n, 0, r * 1.3, -n, n, -r * 0.8, 0, -n, -n, 0, -r * 1.3, n, -n);
  c.restore();
}
/** How many ticks a strike is seen. */
export const STRIKE = 8;
/**
 * Where a bolt ends. `back` points to where it came from. On a hull it runs over the deck to all sides, along a shield it
 * runs off to both sides, and rock throws it back.
 */
export function drawStrike(c: Pen, at: Cell, px: number, { id, age, back, on }: { id: number; age: number; back: number; on: 'hull' | 'shield' | 'rock' }) {
  if (age < 0 || age >= STRIKE) return;
  const life = age / STRIKE,
    cell = clamp(px, 8, 46);
  const arms =
    on === 'shield'
      ? [Math.PI / 2 + 0.12, -Math.PI / 2 - 0.12, Math.PI / 2 - 0.3, -Math.PI / 2 + 0.3]
      : on === 'rock'
        ? [-0.9, -0.1, 0.8]
        : [0, 1, 2, 3, 4, 5].map((i) => (i + 0.6 * roll(id, i)) * (tau / 6));
  const w = clamp(cell * 0.085, 1.1, 3.4) * (1 - 0.5 * life);
  c.save();
  c.lineJoin = 'miter';
  c.lineCap = 'butt';
  c.globalAlpha = 1 - life ** 2;
  arms.forEach((turn, i) => {
    const angle = back + turn,
      far = cell * (on === 'rock' ? 0.6 : 1.25) * (0.45 + 0.75 * Math.sqrt(life)) * (0.7 + 0.5 * roll(id, i + 20));
    const way = jagged(at, { x: at.x + Math.cos(angle) * far, y: at.y + Math.sin(angle) * far }, 4, 0.2, id, flicker(age) + i * 7);
    line(c, ink, w * 2 + 2.4, ...way);
    line(c, hot, w * 2, ...way);
    line(c, white, w * 0.9, ...way);
  });
  if (age < 4) {
    c.globalAlpha = 1 - age / 4;
    star(c, at, back, cell * 0.5, deep);
    star(c, at, back, cell * 0.36, white);
  }
  c.restore();
}
