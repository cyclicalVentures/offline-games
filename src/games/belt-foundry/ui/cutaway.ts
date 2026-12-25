import {
  CELL,
  MODULES,
  boxOf,
  cellsOf,
  RECIPES,
  type Good,
  type OwnModuleView,
  type Placed,
  type RivalModuleView,
  type Stock,
} from '../shared';
import {
  box,
  disc,
  line,
  poly,
  packet,
  stamp,
  print,
  stockKinds,
  ink,
  mint,
  coral,
  brass,
  frost,
  trim,
  type Pen,
} from './atlas';
import type { Camera } from './gestures';

export function surface(el: HTMLCanvasElement, cam: Camera) {
  const w = (cam.width = el.clientWidth),
    h = (cam.height = el.clientHeight);
  const ratio = Math.min(2, devicePixelRatio || 1);
  if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
    el.width = Math.round(w * ratio);
    el.height = Math.round(h * ratio);
  }
  const c = el.getContext('2d')!;
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  return c;
}

export function outline(c: Pen, m: Placed, s: number, color: string, planned = false) {
  const { x, y, w, h } = boxOf(m);
  c.save();
  c.lineWidth = Math.min(3, s * 0.09);
  c.strokeStyle = color;
  if (planned) c.setLineDash([5, 3]);
  c.strokeRect(x * s + 1, y * s + 1, w * s - 2, h * s - 2);
  c.restore();
}

export function shell(c: Pen, pieces: Placed[], s: number, color: string) {
  // The hull skin follows the actual boundary, including concave corners and gaps.
  for (const m of pieces) {
    const b = boxOf(m),
      x = m.x * s,
      y = m.y * s,
      w = b.w * s,
      h = b.h * s;
    box(c, x - s * 0.1, y - s * 0.1, w + s * 0.2, h + s * 0.26, ink, s * 0.12);
  }
  for (const m of pieces) {
    const b = boxOf(m);
    box(c, m.x * s - s * 0.055, m.y * s - s * 0.055, b.w * s + s * 0.11, b.h * s + s * 0.12, color, s * 0.07);
  }
}

export function room(c: Pen, m: Placed, s: number, live?: RivalModuleView, selected = false) {
  const d = MODULES[m.type],
    b = boxOf(m),
    w = b.w * s,
    h = b.h * s;
  const planned = live && !live.built;
  c.save();
  c.translate(m.x * s, m.y * s);
  if (s < 6) {
    box(
      c,
      0,
      0,
      w,
      h,
      planned
        ? '#374761'
        : d.hold
          ? brass
          : d.reactor
            ? '#fb883c'
            : d.weapon
              ? coral
              : d.thrust
                ? '#5192b3'
                : d.factory
                  ? mint
                  : trim,
    );
    c.restore();
    return;
  }
  box(c, 0, 0, w, h, ink);
  if (planned) c.globalAlpha *= 0.38;
  box(c, s * 0.023, s * 0.023, w - s * 0.046, h - s * 0.046, '#96afbe', s * 0.065);
  box(c, s * 0.04, s * 0.085, w - s * 0.08, h - s * 0.11, '#30435a', s * 0.055);
  box(c, s * 0.065, s * 0.09, w - s * 0.13, h - s * 0.17, selected ? '#4c6d77' : '#516678', s * 0.045);
  c.save();
  c.translate(w / 2, h / 2);
  c.rotate((m.rot * Math.PI) / 2);
  const width = (d.w - 0.12) * s,
    height = (d.h - 0.14) * s;
  c.drawImage(stamp(m.type), -width / 2, -height / 2, width, height);
  if (d.open && s >= 20) {
    for (let i = -1; i <= 1; i++)
      line(
        c,
        brass,
        s * 0.046,
        width / 2,
        s * (i * 0.155 - 0.04),
        width / 2 + s * 0.062,
        s * (i * 0.155 + 0.04),
      );
  }
  c.restore();
  if (live && live.built && live.health < 100) {
    c.save();
    c.scale(w / 100, h / 100);
    if (live.health < 55) box(c, 0, 0, 100, 100, '#4e1b2388');
    for (const color of ['#ffba68', ink]) {
      const width = color === ink ? 3 : 5;
      line(c, color, width, 8, 0, 37, 30, 30, 40, 60, 45, 43, 60, 64, 82);
      line(c, color, width, 43, 60, 27, 67, 20, 87);
      if (live.health < 65) line(c, color, width, 96, 20, 79, 31, 89, 43, 63, 66, 95, 88);
      if (live.health < 30) line(c, color, width, 6, 76, 32, 81, 56, 73, 87, 99);
    }
    c.restore();
  }
  c.restore();
  if (planned) outline(c, m, s, brass, true);
  if (selected) outline(c, m, s, brass);
}

export function doors(c: Pen, modules: Placed[], s: number) {
  if (s < 12) return;
  const cells = new Map<number, Placed>();
  const key = (x: number, y: number) => x + y * 1024;
  for (const m of modules) for (const p of cellsOf(m)) cells.set(key(p.x, p.y), m);
  for (const m of modules) {
    for (const p of cellsOf(m))
      for (const vertical of [false, true]) {
        const n = cells.get(key(p.x + Number(!vertical), p.y + Number(vertical)));
        if (!n || n === m || !MODULES[m.type].walk || !MODULES[n.type].walk) continue;
        c.save();
        c.translate((p.x + (vertical ? 0.5 : 1)) * s, (p.y + (vertical ? 1 : 0.5)) * s);
        if (vertical) c.rotate(Math.PI / 2);
        c.scale(s, s);
        if (m.type === 'corridor' && n.type === 'corridor') {
          box(c, -0.2, -0.43, 0.4, 0.86, '#64788a');
          for (const j of [-0.48, 0.42]) box(c, -0.51, j, 1.02, 0.055, '#91a8b8');
        } else {
          box(c, -0.145, -0.215, 0.29, 0.43, '#6f8996');
          for (const j of [-0.315, 0.215]) {
            box(c, -0.15, j, 0.3, 0.1, ink);
            box(c, -0.11, j + 0.02, 0.22, 0.06, mint);
          }
          for (const j of [-0.15, -0.04, 0.07]) box(c, -0.025, j, 0.05, 0.07, trim);
        }
        c.restore();
      }
  }
}
function bins(c: Pen, stock: Stock, w: number, h: number, turn: number) {
  const items = stockKinds(stock);
  const cols = Math.max(2, Math.ceil(Math.sqrt((Math.max(4, items.length) * w) / h)));
  const rows = Math.max(2, Math.ceil(items.length / cols));
  const a = (w * 0.78) / cols,
    b = (h * 0.77) / rows,
    size = Math.min(a, b);
  for (const [i, g] of items.entries()) {
    const x = w * 0.11 + a * (0.5 + (i % cols)),
      y = h * 0.115 + b * (0.5 + Math.floor(i / cols));
    c.save();
    c.translate(x, y);
    c.rotate(-turn);
    box(c, -size * 0.49, -size * 0.48, size * 0.98, size * 0.96, '#0a1929ed', size * 0.07);
    const n = stock[g]!;
    if (n > 1) packet(c, g, -size * 0.1, -size * 0.14, size * 0.68);
    packet(c, g, size * 0.06, -size * 0.05, size * 0.79);
    if (size >= 15) print(c, 0, size * 0.31, String(n), 'white', Math.min(size * 0.46, 16));
    c.restore();
  }
}
function binRow(c: Pen, items: Good[], x: number, y: number, size: number) {
  for (const [i, g] of items.entries()) packet(c, g, x + i * size, y, size);
}
export function readout(c: Pen, m: OwnModuleView, s: number, turn: number) {
  if (s < 14) return;
  const b = boxOf(m),
    w = b.w * s,
    h = b.h * s;
  c.save();
  c.translate(m.x * s, m.y * s);
  const d = MODULES[m.type];
  if (m.built && d.hold) bins(c, m.input ?? {}, w, h, turn);
  if (m.built && m.factory?.good) {
    const f = m.factory,
      g = m.factory.good;
    const inputs = stockKinds(RECIPES[g].inputs),
      k = Math.min(w / (inputs.length + 3), h * 0.38, 32);
    const row = (inputs.length + 2) * k;
    box(c, (w - row) / 2, h * 0.5 - k * 0.65, row, k * 1.3, ink, 3);
    binRow(c, inputs, (w - row + k) / 2, h * 0.5, k);
    const x = (w + row) / 2 - k * 1.35;
    poly(c, mint, x - k * 0.35, h * 0.5 - k * 0.23, x, h * 0.5, x - k * 0.35, h * 0.5 + k * 0.23);
    packet(c, g, (w + row - k) / 2, h * 0.5, k);
    box(c, (w - row) / 2, h * 0.5 + k * 0.61, row, k * 0.14, ink);
    box(c, (w - row) / 2, h * 0.5 + k * 0.61, (row * f.progress) / 100, k * 0.14, mint);
  }
  if (d.weapon?.steel && m.input?.steel) packet(c, 'steel', w * 0.25, h * 0.72, 0.32 * s);
  if (m.energy && m.built) {
    const { stored, capacity } = m.energy;
    const length = Math.min(w * 0.58, 1.15 * s),
      left = (w - length) / 2,
      y = h - s * 0.145;
    box(c, left - 1, y - 1, length + 2, s * 0.09 + 2, ink);
    box(c, left, y, length, s * 0.09, '#382f33');
    box(c, left, y, (length * stored) / Math.max(capacity, 1), s * 0.09, brass);
    for (let i = 1; i < 4; i++) box(c, left + length * i * 0.25, y, 1, s * 0.09, ink);
  }
  if (m.built && d.thrust && m.status === 'working') {
    c.save();
    c.translate(w * 0.5, h * 0.5);
    c.rotate((m.rot * Math.PI) / 2);
    const edge = d.w * s * 0.5;
    poly(c, '#2cc9ff99', edge, -s * 0.28, edge + s * 1.24, 0, edge, s * 0.28);
    poly(c, '#e1ffff', edge, -s * 0.16, edge + s * 0.7, 0, edge, s * 0.16);
    c.restore();
  }
  c.restore();
}
export function statePin(c: Pen, m: OwnModuleView, s: number, turn: number) {
  if (s < 20 || m.type === 'corridor' || m.type === 'armor') return;
  const size = Math.min(18, Math.max(10, s * 0.32));
  c.save();
  c.translate(m.x * s + size * 0.62, m.y * s + size * 0.6);
  c.rotate(-turn);
  const ok = m.status === 'working',
    idle = m.status === 'idle';
  const color = ok ? mint : idle ? trim : !m.built ? frost : coral;
  disc(c, 0, 0, size * (idle ? 0.28 : 0.57), ink);
  if (ok) poly(c, color, -size * 0.14, -size * 0.27, size * 0.32, 0, -size * 0.14, size * 0.27);
  else if (idle) disc(c, 0, 0, size * 0.17, color);
  else if (m.status === 'noEnergy') packet(c, 'energy', 0, 0, size * 0.93);
  else print(c, 0, 0, m.built ? '!' : '+', color, size * 0.88);
  c.restore();
}
export function hullPoint(p: { x: number; y: number }, s: number) {
  return { x: (p.x * s) / CELL, y: (p.y * s) / CELL };
}
