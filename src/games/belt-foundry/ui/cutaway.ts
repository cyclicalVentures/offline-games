import {
  doorsOf,
  spotIn,
  SLOT_SPOTS,
  progressAt,
  toRadians,
  MODULES,
  boxOf,
  RECIPES,
  type Good,
  type OwnModuleView,
  type Placed,
  type RivalModuleView,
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

/** Adapt only the world backing store on a slow device. Hit testing and the
 * HUD stay at the same CSS coordinates. Ignore pauses and single long frames. */
export class CanvasResolution {
  limit = 2;
  private previous = 0;
  private elapsed = 0;
  private frames = 0;
  sample(now: number) {
    const gap = now - this.previous;
    this.previous = now;
    if (gap <= 0 || gap > 250) {
      this.frames = this.elapsed = 0;
      return;
    }
    this.elapsed += gap;
    this.frames++;
    if (this.elapsed < (this.limit === 2 ? 1500 : 3500)) return;
    const mean = this.elapsed / this.frames;
    if (mean > 54) this.limit = this.limit === 2 ? 1.25 : 1;
    else if (mean < 22) this.limit = this.limit === 1 ? 1.25 : 2;
    this.frames = this.elapsed = 0;
  }
}

export function surface(el: HTMLCanvasElement, cam: Camera, limit = 2) {
  const w = (cam.width = el.clientWidth),
    h = (cam.height = el.clientHeight);
  const ratio = Math.min(limit, devicePixelRatio || 1);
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

export function room(c: Pen, m: Placed, s: number, live?: RivalModuleView | OwnModuleView, selected = false) {
  const d = MODULES[m.type],
    b = boxOf(m),
    w = b.w * s,
    h = b.h * s;

  c.save();
  c.translate(m.x * s, m.y * s);
  if (s < 6) {
    box(
      c,
      0,
      0,
      w,
      h,
      d.storage
        ? brass
        : d.reactor
          ? '#fb883c'
          : d.weapon
            ? coral
            : d.thrust
              ? '#5192b3'
              : d.fab
                ? mint
                : trim,
    );
    c.restore();
    return;
  }
  box(c, 0, 0, w, h, ink);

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
  if (live?.aim !== undefined) {
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(toRadians(live.aim));
    line(c, ink, s * 0.21, 0, 0, s * 0.77, 0);
    line(c, trim, s * 0.1, 0, 0, s * 0.74, 0);
    c.restore();
  }
  if (live?.burn?.[0]) {
    const [push, side] = live.burn;
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate((m.rot * Math.PI) / 2);
    c.translate(d.w * s * 0.5, 0);
    c.rotate(side * 0.28);
    poly(c, '#2cc9ff99', 0, -s * 0.28, s * push * 0.53, 0, 0, s * 0.28);
    poly(c, '#e1ffff', 0, -s * 0.16, s * push * 0.32, 0, 0, s * 0.16);
    c.restore();
  }
  if (live && live.health < 100) {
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

  if (selected) outline(c, m, s, brass);
}

export function doors(c: Pen, modules: Placed[], s: number) {
  if (s < 12) return;
  for (const door of doorsOf(modules)) {
    c.save();
    c.translate((door.x + 0.5) * s, (door.y + 0.5) * s);
    c.rotate((door.side * Math.PI) / 2);
    c.scale(s, s);
    c.translate(0.5, 0);
    if (door.kind === 'open') {
      box(c, -0.22, -0.43, 0.44, 0.86, '#64788a');
      for (const j of [-0.48, 0.42]) box(c, -0.51, j, 1.02, 0.055, '#91a8b8');
    } else if (door.kind === 'hatch') {
      box(c, -0.15, -0.22, 0.19, 0.44, ink);
      for (const j of [-0.16, -0.04, 0.08]) box(c, -0.11, j, 0.11, 0.07, brass);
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
function bins(c: Pen, m: OwnModuleView, s: number, turn: number) {
  const size = 0.47 * s;
  m.storage?.stacks.forEach((stack, i) => {
    const p = spotIn(m, SLOT_SPOTS[i]);
    c.save();
    c.translate((p.x - m.x) * s, (p.y - m.y) * s);
    box(c, -size / 2, -size / 2, size, size, ink, 2);
    if (stack) {
      const [g, n] = stack;
      c.rotate(-turn);
      if (n > 1) packet(c, g, -size * 0.1, -size * 0.12, size * 0.75);
      packet(c, g, size * 0.06, -size * 0.02, size * 0.78);
      if (size >= 15) print(c, 0, size * 0.29, String(n), 'white', Math.min(size * 0.51, 18));
    }
    c.restore();
  });
}
function binRow(c: Pen, items: Good[], x: number, y: number, size: number) {
  for (const [i, g] of items.entries()) packet(c, g, x + i * size, y, size);
}
export function readout(c: Pen, m: OwnModuleView, s: number, turn: number, tick = 0) {
  if (s < 14) return;
  const b = boxOf(m),
    w = b.w * s,
    h = b.h * s;
  c.save();
  c.translate(m.x * s, m.y * s);
  const d = MODULES[m.type];
  if (m.storage) bins(c, m, s, turn);
  if (d.posts)
    for (const post of d.posts) {
      const p = spotIn(m, post);
      const x = (p.x - m.x) * s,
        y = (p.y - m.y) * s;
      disc(c, x, y, s * 0.2, '#132136bf');
      disc(c, x, y, s * 0.14, '#415462');
      disc(c, x, y, s * 0.09, ink);
    }
  if (m.fab?.good) {
    const f = m.fab,
      g = m.fab.good;
    const inputs = stockKinds(RECIPES[g].inputs),
      k = Math.min(w / (inputs.length + 3), h * 0.38, 32);
    const row = (inputs.length + 2) * k;
    box(c, (w - row) / 2, h * 0.5 - k * 0.65, row, k * 1.3, ink, 3);
    binRow(c, inputs, (w - row + k) / 2, h * 0.5, k);
    const x = (w + row) / 2 - k * 1.35;
    poly(c, mint, x - k * 0.35, h * 0.5 - k * 0.23, x, h * 0.5, x - k * 0.35, h * 0.5 + k * 0.23);
    packet(c, g, (w + row - k) / 2, h * 0.5, k);
    box(c, (w - row) / 2, h * 0.5 + k * 0.61, row, k * 0.14, ink);
    box(c, (w - row) / 2, h * 0.5 + k * 0.61, f.batch ? row * progressAt(f.batch, tick) : 0, k * 0.14, mint);
  }
  if (d.weapon?.steel && m.input?.stock.steel) packet(c, 'steel', w * 0.25, h * 0.72, 0.32 * s);
  if (m.energy) {
    const { stored, capacity } = m.energy;
    const length = Math.min(w * 0.58, 1.15 * s),
      left = (w - length) / 2,
      y = h - s * 0.145;
    box(c, left - 1, y - 1, length + 2, s * 0.09 + 2, ink);
    box(c, left, y, length, s * 0.09, '#382f33');
    box(c, left, y, (length * stored) / Math.max(capacity, 1), s * 0.09, brass);
    for (let i = 1; i < 4; i++) box(c, left + length * i * 0.25, y, 1, s * 0.09, ink);
  }
  c.restore();
}

export function statePin(c: Pen, m: OwnModuleView, s: number, turn: number) {
  if (s < 20 || m.type === 'corridor' || m.type === 'plating' || m.type === 'wedge') return;
  const size = Math.min(19, Math.max(10, s * 0.32)),
    b = m.status.blockers[0];
  c.save();
  c.translate(m.x * s + size * 0.67, m.y * s + size * 0.66);
  c.rotate(-turn);
  if (!b) {
    const active = m.status.state === 'running';
    disc(c, 0, 0, size * 0.37, ink);
    disc(c, 0, 0, size * 0.24, active ? mint : trim);
  } else {
    const color =
      ('supply' in b && b.supply === 'coming') || (b.code === 'noOperator' && b.bot === 'coming')
        ? frost
        : b.code === 'stockTarget' || b.code === 'noTarget'
          ? trim
          : coral;
    disc(c, 0, 0, size * 0.63, color);
    disc(c, 0, 0, size * 0.51, ink);
    if (b.code === 'noEnergy' || b.code === 'noMaterial')
      packet(c, b.code === 'noEnergy' ? 'energy' : b.good, 0, 0, size);
    else {
      const marks = {
        off: '×',
        damaged: '!',
        noOperator: 'B',
        unreachable: '×',
        noRecipe: '?',
        stockTarget: '✓',
        outputFull: '↑',
        noTarget: '–',
        noCommand: '!',
      };
      print(c, 0, 0, marks[b.code], color, size * 0.8);
    }
  }
  c.restore();
}
