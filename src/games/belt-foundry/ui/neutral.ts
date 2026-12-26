/**
 * Ships that belong to nobody at the table: the freighters between the two stations and the factory ships parked beside
 * them. They wear the colors of the stations, ivory and grey with orange, and never the mint, blue or coral of a company.
 */
import type { Cell, Good, RivalModuleView, View } from '../shared';
import { box, disc, ink, packet, poly, type Pen } from './atlas';
import { Shop, gold, ice, ivory, navy, orange, pale, slate, turquoise } from './metal';

/** The color of everything neutral on the map: lines, names and small marks. */
export const NEUTRAL = '#f3e9cf';

/** Cells from the engines of a freighter to its nose. */
export const FREIGHTER = 10;

/** A factory ship that belongs to nobody at the table. It is parked near a station and works for the market. */
export interface Works {
  name: string;
  x: number;
  y: number;
  heading: number;
  radius: number;
  makes: Good[];
  /** Its rooms, if everybody may know them. Then it is drawn like every other ship. */
  modules?: Record<number, RivalModuleView>;
  pivot?: Cell;
}
export const factoriesOf = (v: View) => Object.entries((v as { factories?: Record<number, Works> }).factories ?? {}).map(([id, works]) => ({ id: +id, ...works }));

/** Drawn once, nose to the right. */
function picture(w: number, h: number, draw: (p: Shop) => void) {
  let pic: HTMLCanvasElement | undefined;
  return () => {
    if (pic) return pic;
    pic = document.createElement('canvas');
    pic.width = w * 2;
    pic.height = h * 2;
    const c = pic.getContext('2d')!;
    c.scale(2, 2);
    c.translate(w / 2, h / 2);
    draw(new Shop(c));
    return pic;
  };
}
/** A box as the freighters carry them, with ribs across. */
function crate(p: Shop, x: number, y: number, w: number, h: number, color: string) {
  p.plate(x, y, w, h, color, 3, 2);
  for (let i = x + 9; i < x + w - 5; i += 9) p.rect(i, y + 5, 2.4, h - 10, '#10203455', 1);
}

const CARRIER = { w: 300, h: 124 };
// A cab, a spine with six boxes on it, and two engines. Nothing on it looks like a gun or a room.
const carrier = picture(CARRIER.w, CARRIER.h, (p) => {
  for (const y of [-33, 17]) {
    p.path(`M-118 ${y - 3}H-134L-146 ${y - 8}V${y + 24}L-134 ${y + 19}H-118Z`, slate, 3);
    p.rect(-144, y - 1, 5, 18, orange, 1);
  }
  p.plate(-122, -40, 26, 80, pale, 6, 3);
  p.stripe(-117, -36, 14, 9);
  p.stripe(-117, 27, 14, 9);
  p.rect(-100, -9, 170, 18, slate, 3, 3);
  const colors = [orange, ivory, '#7f9db0', ivory, '#7f9db0', orange];
  for (let i = 0; i < 6; i++) crate(p, -92 + 53 * (i % 3), i < 3 ? -52 : 6, 49, 44, colors[i]);
  p.path('M68 -34H96Q132 -30 143 0Q132 30 96 34H68Z', ivory, 4);
  p.path('M104 -21Q124 -17 131 0Q124 17 104 21Z', navy, 3);
  p.path('M109 -15Q121 -11 125 -1H109Z', ice);
  p.rect(74, -29, 9, 58, orange, 2, 2);
  p.dot(94, -22, 4, turquoise, 2);
  p.dot(94, 22, 4, turquoise, 2);
});
/** A freighter `length` pixels long. Far away it is a cab with two boxes. */
export function freighter(c: Pen, x: number, y: number, length: number, angle: number, tick: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  if (length < 26) {
    const u = Math.max(17, length) / 17;
    c.scale(u, u);
    box(c, -9.5, -4.6, 19, 9.2, ink, 2);
    box(c, -8.2, -3.4, 5, 6.8, orange);
    box(c, -2.4, -3.4, 5, 6.8, '#a9c0cc');
    poly(c, NEUTRAL, 3.6, -3.4, 8.6, 0, 3.6, 3.4);
  } else {
    const k = length / CARRIER.w;
    // Two short flames that flicker.
    for (const side of [-1, 1]) poly(c, '#9fe8ff', -143 * k, (side * 25 - 8) * k, (-162 - 9 * Math.sin(tick * 1.7 + side)) * k, side * 25 * k, -143 * k, (side * 25 + 8) * k);
    c.drawImage(carrier(), (-CARRIER.w / 2) * k, (-CARRIER.h / 2) * k, CARRIER.w * k, CARRIER.h * k);
  }
  c.restore();
}

const WORKS = { w: 520, h: 330 };
// A wide hull with a furnace, a hall with presses, a row of chimneys and a yard full of boxes.
const works = picture(WORKS.w, WORKS.h, (p) => {
  for (const y of [-92, 44]) {
    p.path(`M-206 ${y}H-232L-250 ${y - 9}V${y + 57}L-232 ${y + 48}H-206Z`, slate, 4);
    p.rect(-247, y + 4, 6, 40, orange, 1);
  }
  p.path('M-214 -118L-186 -146H150L236 -72V72L150 146H-186L-214 118Z', slate, 7);
  p.path('M-200 -112L-179 -132H144L221 -66V66L144 132H-179L-200 112Z', p.ramp(-132, 264, '#f7efd9', '#dcd8c6', '#a9b2b4'), 3);
  // The yard behind.
  p.rect(-186, -112, 96, 224, '#4b6271', 6, 3);
  const colors = [orange, '#7f9db0', ivory, ivory, orange, '#7f9db0', '#7f9db0', ivory];
  for (let i = 0; i < 8; i++) crate(p, -180 + 46 * (i % 2), -105 + 53 * (i >> 1), 40, 47, colors[i]);
  // The furnace.
  p.dot(-14, -38, 66, navy, 4);
  p.dot(-14, -38, 58, pale, 3);
  for (let i = 0; i < 12; i++) p.at(-14, -38, (i * Math.PI) / 6, () => p.rect(-5, -56, 10, 14, i % 3 ? slate : gold, 2, 2));
  p.dot(-14, -38, 38, '#6b2a1c', 4);
  p.dot(-14, -38, 30, '#ff8a2b');
  p.dot(-14, -38, 19, '#ffd45c');
  p.dot(-18, -43, 8, '#fff6cc');
  p.conduit('M44 -38H76Q88 -38 88 -26V20', orange, 9);
  // The hall with two presses and a belt.
  p.plate(-78, 40, 206, 78, '#5d7787', 8, 4);
  p.rect(-68, 72, 186, 16, navy, 3);
  for (let i = -60; i < 112; i += 17) p.rect(i, 75, 9, 10, '#8aa3b0', 1);
  for (const x of [-46, 14, 74]) {
    p.plate(x, 50, 34, 58, ivory, 4, 3);
    p.rect(x + 6, 64, 22, 30, orange, 3, 3);
    p.rect(x + 12, 70, 10, 18, navy, 2);
  }
  // Chimneys.
  for (const x of [68, 104, 140]) {
    p.dot(x, -92, 17, navy, 3);
    p.dot(x, -92, 13, pale, 2);
    p.dot(x, -92, 7, '#26343f');
  }
  p.grille(66, -62, 92, 22, 9);
  // The bridge.
  p.path('M150 -44H178Q208 -30 214 0Q208 30 178 44H150Z', pale, 4);
  p.path('M176 -28Q196 -19 201 0Q196 19 176 28Z', navy, 3);
  p.path('M181 -20Q192 -13 195 -1H181Z', ice);
  p.stripe(-196, -126, 330, 9);
  p.stripe(-196, 117, 330, 9);
});
/** What it makes, on an ivory plate. */
function board(c: Pen, x: number, y: number, makes: readonly Good[], size: number) {
  const shown = makes.slice(0, 3),
    step = size * 1.12,
    w = step * shown.length + size * 0.3,
    h = size * 1.4;
  box(c, x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, ink, 6);
  box(c, x - w / 2, y - h / 2, w, h, NEUTRAL, 4.5);
  box(c, x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4, '#132a3f', 3);
  shown.forEach((g, i) => packet(c, g, x + (i - (shown.length - 1) / 2) * step, y, size));
}
/** A factory ship `length` pixels long. Far away it is a small ivory hull. */
export function factory(c: Pen, x: number, y: number, length: number, angle: number, tick: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  if (length < 30) {
    poly(c, ink, -14, -9, 7, -9, 14.5, 0, 7, 9, -14, 9);
    poly(c, NEUTRAL, -12, -7, 6.2, -7, 12, 0, 6.2, 7, -12, 7);
    box(c, -10, -5, 6, 10, orange);
    disc(c, 1, 0, 3.6, ink);
  } else {
    const k = length / WORKS.w;
    c.drawImage(works(), (-WORKS.w / 2) * k, (-WORKS.h / 2) * k, WORKS.w * k, WORKS.h * k);
    // The furnace breathes: it is at work.
    c.globalAlpha = 0.25 + 0.2 * Math.sin(tick * 0.25);
    disc(c, -14 * k, -38 * k, 32 * k, '#fff0a0');
    c.globalAlpha = 1;
  }
  c.restore();
}
/** The sign over a factory ship `length` pixels long. */
export function shopSign(c: Pen, x: number, y: number, length: number, angle: number, makes: readonly Good[]) {
  const size = Math.max(11, Math.min(26, length * 0.1));
  const reach = length < 30 ? 9 : (WORKS.h / WORKS.w) * length * 0.5;
  board(c, x, y - Math.max(reach, Math.abs(Math.sin(angle)) * length * 0.5) - size, makes, size);
}
