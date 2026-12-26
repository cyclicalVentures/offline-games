import { clamp, type Cell } from '../shared';
import { brass, disc, frost, line, poly, type Pen } from './atlas';

/**
 * How shots look. Everything here follows from the tick and the number of the shot, so the same moment
 * always gives the same picture: nothing plays twice after a pause or after coming back, and two phones
 * show the same. It only draws. What is hit, when and how hard is decided by the host long before.
 */
const tau = Math.PI * 2;
/** A number from 0 to 1 that belongs to a shot, always the same one. */
export const roll = (id: number, k: number) => {
  const x = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** Below this many points a cell there is no room for sparks and smoke, only for lines and light. */
const FAR = 7;

/**
 * How a beam swells, from 0 to 1, by the ticks since it began. The heavy one breathes slowly and deeply
 * with a small tremor, the light one flutters. The damage behind it does not pulse.
 */
export function pulse(age: number, heavy: boolean): number {
  const slow = 0.5 - 0.5 * Math.cos((age * tau) / (heavy ? 9 : 5));
  const tremor = 0.5 + 0.5 * Math.sin(age * (heavy ? 5.1 : 7.3));
  return clamp(0.82 * slow ** 0.8 + 0.18 * tremor, 0, 1);
}
/** Full width of the glow, the ray and its white core in points, for a cell of `px` points. */
export function rayWidths(px: number, age: number, heavy: boolean) {
  const cell = clamp(px, 3, 46),
    k = pulse(age, heavy);
  const ray = (heavy ? 0.2 : 0.085) * cell * (0.62 + 0.76 * k) + (heavy ? 1.4 : 0.9);
  return { glow: ray * (heavy ? 3 : 2.7), ray, core: Math.max(0.8, ray * (0.3 + 0.18 * k)), bright: 0.6 + 0.4 * k };
}
/** A beam that shines: `age` ticks after it began, `left` from 1 to 0 while it goes out. */
export function drawRay(c: Pen, a: Cell, b: Cell, px: number, { id, age, heavy, left }: { id: number; age: number; heavy: boolean; left: number }) {
  const { glow, ray, core, bright } = rayWidths(px, age, heavy);
  const [halo, body] = heavy ? ['#6f7dff', '#8fc4ff'] : ['#2fc7ff', '#62e4ff'];
  c.save();
  c.lineCap = 'round';
  c.globalAlpha = left * bright * 0.3;
  line(c, halo, glow, a.x, a.y, b.x, b.y);
  c.globalAlpha = left * bright;
  line(c, body, ray, a.x, a.y, b.x, b.y);
  c.globalAlpha = left;
  line(c, '#f4ffff', core, a.x, a.y, b.x, b.y);
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  if (heavy && px >= FAR && long > 1) {
    // Lumps of light run down the heavy ray.
    c.globalAlpha = left * 0.8;
    const every = 5 * px;
    for (let at = (((age * 0.9 + roll(id, 1) * 5) * px) % every) - px; at < long; at += every) {
      const [from, to] = [Math.max(0, at), Math.min(long, at + 1.3 * px)];
      if (to <= from) continue;
      const on = (d: number) => [a.x + ((b.x - a.x) * d) / long, a.y + ((b.y - a.y) * d) / long];
      line(c, '#e9f3ff', ray * 0.85, ...on(from), ...on(to));
    }
  }
  // The mouth of the gun glows with it.
  c.globalAlpha = left * bright;
  disc(c, a.x, a.y, ray * 0.9 + 1, body);
  c.restore();
}
/** Where a beam burns: a glow that breathes with it and sparks that jump back, new ones three times a second. */
export function drawBurn(c: Pen, at: Cell, px: number, { id, age, heavy, left, back, cool }: { id: number; age: number; heavy: boolean; left: number; back: number; cool: boolean }) {
  const { ray, bright } = rayWidths(px, age, heavy);
  const [halo, light] = cool ? ['#59bfff', '#dff8ff'] : ['#ff9d4d', '#fff3c4'];
  c.save();
  c.globalAlpha = left * 0.42 * bright;
  disc(c, at.x, at.y, ray * (heavy ? 2.5 : 2.2) + 2, halo);
  c.globalAlpha = left;
  disc(c, at.x, at.y, ray * 0.85 + 0.8, light);
  if (px >= FAR) {
    const n = heavy ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const turn = age / 3.2 + i / n,
        life = turn % 1,
        k = i + Math.floor(turn) * 17;
      const angle = back + (roll(id, k) - 0.5) * 2.5;
      const far = (0.25 + life * (0.5 + 0.75 * roll(id, k + 5))) * clamp(px, 8, 46) * (heavy ? 1.15 : 0.8);
      const tail = far * 0.62;
      c.globalAlpha = left * (1 - life);
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      line(c, i % 2 ? light : cool ? frost : brass, heavy ? 2.1 : 1.5, at.x + x * tail, at.y + y * tail, at.x + x * far, at.y + y * far);
    }
  }
  c.restore();
}

/** Fire out of a barrel, for three ticks. `angle` is where it points. */
export function drawMuzzle(c: Pen, at: Cell, angle: number, px: number, { id, age, heavy }: { id: number; age: number; heavy: boolean }) {
  const life = age / (heavy ? 4 : 3);
  if (age < 0 || life >= 1) return;
  const size = clamp(px, 5, 46) * (heavy ? 1.75 : 1) * (0.62 + 0.38 * roll(id, 2));
  c.save();
  c.translate(at.x, at.y);
  c.rotate(angle);
  c.globalAlpha = (1 - life) * 0.9;
  const long = size * (0.95 + 0.7 * life),
    wide = size * 0.36 * (1 - 0.4 * life);
  poly(c, '#ff7a36', 0, -wide * 0.5, long * 0.5, -wide, long, 0, long * 0.5, wide, 0, wide * 0.5);
  poly(c, '#ffd65c', 0, -wide * 0.35, long * 0.4, -wide * 0.6, long * 0.72, 0, long * 0.4, wide * 0.6, 0, wide * 0.35);
  if (heavy) for (const s of [-1, 1]) poly(c, '#ff9a45', 0, 0, long * 0.16, s * long * 0.6, long * 0.32, 0);
  disc(c, long * 0.12, 0, wide * 0.6, '#fffbe2');
  c.restore();
  if (px < FAR) return;
  // A breath of smoke stays at the barrel.
  puff(c, { x: at.x + Math.cos(angle) * size * (0.5 + life * 0.5), y: at.y + Math.sin(angle) * size * (0.5 + life * 0.5) }, size * (0.16 + 0.22 * life), 0.3 * (1 - life));
}
/** A shell on its way, with a short glowing trail. `from` is the end of the trail. */
export function drawShell(c: Pen, from: Cell, at: Cell, px: number, heavy: boolean) {
  const size = clamp(px, 6, 40) * (heavy ? 0.24 : 0.135) + (heavy ? 1.6 : 1);
  const angle = Math.atan2(at.y - from.y, at.x - from.x);
  c.save();
  c.lineCap = 'round';
  c.globalAlpha = 0.34;
  line(c, '#ff7f3f', size * 1.5, from.x, from.y, at.x, at.y);
  c.globalAlpha = 0.85;
  line(c, '#ffc766', size * 0.62, (from.x + at.x) / 2, (from.y + at.y) / 2, at.x, at.y);
  c.globalAlpha = 1;
  c.translate(at.x, at.y);
  c.rotate(angle);
  poly(c, heavy ? '#e8eef2' : '#fff0b8', -size * 1.15, -size * 0.55, size * 0.35, -size * 0.55, size * 1.25, 0, size * 0.35, size * 0.55, -size * 1.15, size * 0.55);
  if (heavy) poly(c, '#ff8d3d', -size * 1.15, -size * 0.55, -size * 0.5, -size * 0.55, -size * 0.5, size * 0.55, -size * 1.15, size * 0.55);
  c.restore();
}
export type Meets = 'hull' | 'shield' | 'rock' | 'air';
/** How many ticks a shell is seen where it ended. The host keeps it for ten. */
export const BLAST = 10;
/** The end of a shell: a flash, sparks back towards the gun, and a puff of smoke where something was really harmed. */
export function drawBlast(c: Pen, at: Cell, px: number, { id, age, heavy, back, on }: { id: number; age: number; heavy: boolean; back: number; on: Meets }) {
  if (age < 0 || age >= BLAST) return;
  const cell = clamp(px, 4, 46) * (heavy ? 1.7 : 1);
  const cool = on === 'shield' || on === 'air';
  c.save();
  if (px >= FAR && (on === 'hull' || on === 'rock')) {
    // Smoke first, so that the flash and the sparks lie on top. It drifts off and is gone within a second.
    const n = heavy ? 6 : 3,
      life = age / BLAST;
    for (let i = 0; i < n; i++) {
      const angle = back + (roll(id, i + 20) - 0.5) * 2.8;
      const far = cell * (0.12 + (0.35 + 0.45 * roll(id, i + 30)) * Math.sqrt(life));
      const size = cell * (0.17 + 0.3 * Math.sqrt(life)) * (0.7 + 0.5 * roll(id, i + 40));
      puff(c, { x: at.x + Math.cos(angle) * far, y: at.y + Math.sin(angle) * far }, size, 0.72 * (1 - life) ** 1.2, on === 'rock' ? '#b39d8b' : i % 2 ? '#a9b4bd' : '#7f8b95');
    }
  }
  const flash = 1 - age / (heavy ? 3.4 : 2.4);
  if (flash > 0) {
    c.globalAlpha = 0.45 * flash;
    disc(c, at.x, at.y, cell * (0.55 + 0.4 * (1 - flash)), cool ? '#69c8ff' : '#ff8238');
    c.globalAlpha = flash;
    disc(c, at.x, at.y, cell * 0.3 * (0.6 + 0.4 * flash), cool ? '#ecfbff' : '#fff6cd');
  }
  if (heavy && age < 5) {
    c.globalAlpha = 0.6 * (1 - age / 5);
    c.beginPath();
    c.arc(at.x, at.y, cell * (0.3 + 0.17 * age), 0, tau);
    c.lineWidth = Math.max(1, cell * 0.07 * (1 - age / 5));
    c.strokeStyle = cool ? '#bfeaff' : '#ffcf83';
    c.stroke();
  }
  if (px >= FAR / 2 && age < 6) {
    const n = heavy ? 13 : 7;
    for (let i = 0; i < n; i++) {
      const life = age / (3.4 + 2.5 * roll(id, i + 50));
      if (life >= 1) continue;
      const angle = back + (roll(id, i + 60) - 0.5) * (on === 'air' ? tau : 3.6);
      const far = cell * (0.2 + (0.7 + 0.8 * roll(id, i + 70)) * (1 - (1 - life) ** 2));
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      const tail = far - cell * 0.24 * (1 - life);
      c.globalAlpha = 1 - life;
      line(c, cool ? (i % 2 ? '#e6fbff' : frost) : i % 3 ? brass : '#fff3bd', heavy ? 2.2 : 1.6, at.x + x * tail, at.y + y * tail, at.x + x * far, at.y + y * far);
    }
  }
  c.restore();
}
/** One soft ball of smoke. */
function puff(c: Pen, at: Cell, size: number, alpha: number, color = '#8d9aa3') {
  if (alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha * 0.55;
  disc(c, at.x, at.y, size, color);
  c.globalAlpha = alpha * 0.6;
  disc(c, at.x - size * 0.18, at.y - size * 0.18, size * 0.62, color);
  c.restore();
}
/**
 * The edge of a shield where it holds. The whole arc it covers lights up a little, and most where it was met.
 * `from` and `to` are the ends of the arc, `met` is where the shot came in, all as angles on the screen.
 */
export function drawHold(c: Pen, at: Cell, radius: number, from: number, to: number, met: number, strength: number) {
  if (strength <= 0) return;
  c.save();
  c.lineCap = 'round';
  c.beginPath();
  c.arc(at.x, at.y, radius, from, to);
  c.globalAlpha = 0.3 * strength;
  c.lineWidth = 2;
  c.strokeStyle = frost;
  c.stroke();
  for (const [wide, thick, alpha] of [
    [0.5, 5, 0.3],
    [0.28, 3.4, 0.6],
    [0.12, 2.6, 1],
  ]) {
    c.beginPath();
    c.arc(at.x, at.y, radius, Math.max(from, met - wide), Math.min(to, met + wide));
    c.globalAlpha = alpha * strength;
    c.lineWidth = thick;
    c.strokeStyle = wide < 0.2 ? '#f0fcff' : frost;
    c.stroke();
  }
  c.restore();
}

/** Ticks from one puff of a damaged room to the next, and how long one lasts. */
const EVERY = 44,
  LASTS = 17;
/** Rooms of one ship that smoke at most. */
export const SMOKING = 5;
/** Now and then a damaged room lets out a little smoke, more often the worse it is. `size` is the width of a cell. */
export function drawSmoulder(c: Pen, at: Cell, size: number, { id, tick, health }: { id: number; tick: number; health: number }) {
  if (size < 10) return;
  const every = EVERY * (0.7 + health / 100);
  const age = (tick + roll(id, 3) * every) % every;
  if (age >= LASTS) return;
  const turn = Math.floor((tick + roll(id, 3) * every) / every),
    life = age / LASTS;
  // Dark against the deck, with a lighter head that is also seen against space.
  const alpha = Math.sin(Math.PI * Math.min(1, life + 0.12));
  for (let i = 0; i < 3; i++) {
    const angle = roll(id, turn * 7 + i) * tau,
      far = size * (0.08 + 0.55 * life) * (0.6 + 0.3 * i);
    puff(c, { x: at.x + Math.cos(angle) * far, y: at.y + Math.sin(angle) * far }, size * (0.16 + 0.27 * life), (i ? 0.62 : 0.75) * alpha, i ? '#2d353d' : '#7d8891');
  }
}
