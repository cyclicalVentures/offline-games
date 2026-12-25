import { damage } from './motion';
import {
  spotIn,
  SLOT_SPOTS,
  progressAt,
  toRadians,
  MODULES,
  boxOf,
  RECIPES,
  type Good,
  type View,
  type Stack,
  type OwnModuleView,
  type Placed,
  type RivalModuleView,
} from '../shared';
import {
  box,
  disc,
  poly,
  packet,
  stamp,
  print,
  lettering,
  stockKinds,
  ink,
  mint,
  hue,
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
  // Only one inset seam per bulkhead. Corridors share the same floor.
  const hall = m.type === 'corridor';
  if (hall) box(c, 0, 0, w, h, '#78929f');
  if (!hall) {
    box(c, 0, 0, w, h, '#132639');
    box(c, 0.04 * s, 0.04 * s, w - 0.08 * s, h - 0.08 * s, selected ? '#527d89' : '#415868', s * 0.09);
    box(c, 0.07 * s, 0.07 * s, w - 0.14 * s, h - 0.14 * s, '#648091', s * 0.06);
  }
  c.save();
  c.translate(w / 2, h / 2);
  c.rotate((m.rot * Math.PI) / 2);
  const width = d.w * s,
    height = d.h * s;
  const turn = live?.aim;
  const resolution = s * Math.min(2, devicePixelRatio || 1);
  if (turn !== undefined && d.weapon) {
    // Aim is hull-relative. Keep the mount, operator and feed in place.
    // Retract the barrel on a broadside so it never covers a neighboring deck.
    const angle = toRadians(turn) - (m.rot * Math.PI) / 2;
    c.beginPath();
    c.rect(-width / 2, -height / 2, width, height);
    c.clip();
    if (m.type === 'cannon' || m.type === 'beam') {
      c.drawImage(stamp(m.type, resolution, 'mount'), -width / 2, -height / 2, width, height);
      c.rotate(angle);
      const reach = 0.94 * Math.abs(Math.sin(angle)) + 0.29 * Math.abs(Math.cos(angle));
      const barrel = width * Math.min(1, 0.49 / reach);
      c.drawImage(stamp(m.type, resolution, 'turret'), -barrel / 2, -height / 2, barrel, height);
    } else {
      c.rotate(angle);
      c.drawImage(stamp(m.type, resolution), -width / 2, -height / 2, width, height);
    }
  } else if (hall && (s < 23 || (m.x + m.y) % 2)) {
    // Keep quieter floor treads between the occasional service gratings.
    if (s >= 23) {
      for (const y of [-0.07, 0.07]) box(c, -s * 0.11, y * s, 0.22 * s, 0.035 * s, '#607e90');
    }
  } else c.drawImage(stamp(m.type, resolution), -width / 2, -height / 2, width, height);
  c.restore();
  if (live && live.health < 100) damage(c, live.health, w, h);
  c.restore();
}

type BayPulse = { tick: number; received: boolean };
// The host walk can end at an adjacent full stack. Mark the bay that
// actually changed, including a deposit split over multiple partial stacks.
// Nothing is marked on initial view, reconnect or an interrupted promise.
export class BayChanges {
  private tick = -1;
  private previous = new Map<number, { stacks: (Stack | null)[]; pulses: (BayPulse | undefined)[] }>();
  sample(view: View) {
    if (this.tick === view.tick) return;
    const continuous = this.tick >= 0 && view.tick > this.tick && view.tick - this.tick <= 6;
    const seen: typeof this.previous = new Map();
    for (const ship of Object.values(view.ships))
      if (ship.own) {
        for (const [id, m] of Object.entries(ship.modules)) {
          if (!m.storage) continue;
          const last = continuous ? this.previous.get(+id) : undefined;
          const stacks = m.storage.stacks;
          const pulses = stacks.map((stack, i) => {
            if (!last) return;
            const old = last.stacks[i];
            if (old?.[0] !== stack?.[0] || old?.[1] !== stack?.[1])
              return { tick: view.tick, received: !!stack && (old?.[0] !== stack[0] || stack[1] > old[1]) };
            return last.pulses[i];
          });
          seen.set(+id, { stacks, pulses });
        }
      }
    this.previous = seen;
    this.tick = view.tick;
  }
  get(id: number) {
    return this.previous.get(id)?.pulses;
  }
}

function bins(
  c: Pen,
  m: OwnModuleView,
  s: number,
  turn: number,
  tick: number,
  pulses?: (BayPulse | undefined)[],
) {
  const size = 0.43 * s;
  m.storage?.stacks.forEach((stack, i) => {
    const slot = SLOT_SPOTS[i],
      p = spotIn(m, slot);
    const change = pulses?.[i];
    const elapsed = change ? tick - change.tick : Infinity;
    const highlight = elapsed >= 0 && elapsed < 11 && change ? (change.received ? mint : brass) : null;
    if (highlight) {
      c.save();
      c.strokeStyle = highlight;
      c.lineWidth = Math.max(1, s * 0.05);
      c.globalAlpha = Math.min(1, (11 - elapsed) / 4);
      c.strokeRect((p.x - m.x - 0.235) * s, (p.y - m.y - 0.235) * s, 0.47 * s, 0.47 * s);
      c.restore();
    }
    if (!stack) return;
    const [g, n] = stack;
    c.save();
    c.translate((p.x - m.x) * s, (p.y - m.y) * s);
    c.rotate(-turn);
    // Leave empty sockets visible. Stacked packets have a second colored lip.
    box(c, -size * 0.51, -size * 0.51, size * 1.02, size * 1.02, ink, size * 0.13);
    if (n > 1) {
      box(c, -size * 0.42, size * 0.28, size * 0.84, size * 0.12, hue(g), size * 0.05);
      packet(c, g, -size * 0.07, 0, size * 0.78);
    }
    packet(c, g, n > 1 ? size * 0.07 : 0, -size * 0.074, size * 0.86);
    c.restore();
    if (s >= 28) {
      // Separate rails on the aisle side keep the counts upright even when
      // the hull turns, including when consecutive slots are vertical.
      const rail = spotIn(m, { x: slot.x, y: slot.y < 1 ? 0.69 : 1.31 });
      const font =
        s >= 55
          ? lettering.emphasis
          : s >= 44
            ? lettering.label
            : s >= 36
              ? lettering.grid
              : lettering.compact;
      const width = font * (n > 9 ? 1.42 : 0.94);
      c.save();
      c.translate((rail.x - m.x) * s, (rail.y - m.y) * s);
      c.rotate(-turn);
      box(c, -width / 2, -font * 0.53, width, font * 1.06, ink, font * 0.18);
      print(c, 0, 0, String(n), highlight ?? '#fff', font);
      c.restore();
    }
  });
}
function binRow(c: Pen, m: OwnModuleView, items: Good[], x: number, y: number, size: number) {
  for (const [i, g] of items.entries()) {
    packet(c, g, x + i * size, y, size);
    const loaded = m.input?.stock[g] ?? 0;
    const incoming = m.input?.incoming[g] ?? 0;
    box(
      c,
      x + (i - 0.32) * size,
      y + 0.45 * size,
      0.64 * size,
      size * 0.1,
      loaded ? mint : incoming ? frost : '#6c7285',
    );
  }
}
export function readout(
  c: Pen,
  m: OwnModuleView,
  s: number,
  turn: number,
  tick = 0,
  pulses?: (BayPulse | undefined)[],
) {
  if (s < 14) {
    if (s >= 6)
      m.storage?.stacks.forEach((slot, i) => {
        if (!slot) return;
        const p = spotIn(m, SLOT_SPOTS[i]);
        box(c, (p.x - 0.165) * s, (p.y - 0.165) * s, s * 0.33, s * 0.33, hue(slot[0]));
      });
    return;
  }
  const b = boxOf(m),
    d = MODULES[m.type];
  const w = d.w * s,
    h = d.h * s;
  c.save();
  c.translate(m.x * s, m.y * s);
  if (m.storage) bins(c, m, s, turn, tick, pulses);
  if (d.posts)
    for (const post of d.posts) {
      const p = spotIn(m, post);
      const x = (p.x - m.x) * s,
        y = (p.y - m.y) * s;
      disc(c, x, y, s * 0.205, ink);
      disc(c, x, y, s * 0.16, '#628498');
      disc(c, x, y, s * 0.09, ink);
    }
  // Sockets above used spotIn. Recipe, ammo and charge are mounted on
  // the machinery itself and follow its own quarter turn.
  c.translate((b.w * s) / 2, (b.h * s) / 2);
  c.rotate((m.rot * Math.PI) / 2);
  c.translate(-w / 2, -h / 2);
  if (m.fab?.good) {
    const f = m.fab,
      g = m.fab.good;
    const inputs = stockKinds(RECIPES[g].inputs),
      k = Math.min(w / (inputs.length + 3), h * 0.196, 24);
    const row = (inputs.length + 2) * k;
    box(c, (w - row) / 2, h * 0.5 - k * 0.65, row, k * 1.3, ink, 3);
    binRow(c, m, inputs, (w - row + k) / 2, h * 0.5, k);
    const x = (w + row) / 2 - k * 1.35;
    poly(c, mint, x - k * 0.35, h * 0.5 - k * 0.23, x, h * 0.5, x - k * 0.35, h * 0.5 + k * 0.23);
    packet(c, g, (w + row - k) / 2, h * 0.5, k);
    if (m.output?.[g]) box(c, (w + row) / 2 - k * 0.86, h * 0.5 + k * 0.45, 0.7 * k, 0.1 * k, mint);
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
  if (m.storage || m.type === 'quarters') {
    // The top-left corner of these rooms is a real stack or bunk.
    const p = spotIn(m, { x: 0.43, y: 1 });
    c.translate(p.x * s, p.y * s);
  } else c.translate(m.x * s + size * 0.67, m.y * s + size * 0.66);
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
        rockInWay: '×',
        shipInWay: '×',
        noCommand: '!',
      };
      print(
        c,
        0,
        0,
        marks[b.code],
        color,
        size < 14 ? lettering.compact : size < 17 ? lettering.grid : lettering.label,
      );
    }
  }
  c.restore();
}
