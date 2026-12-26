import { cellsIn, traceWedge } from './wedge';
import { drawCells } from './cells';
import { damage, NEAR } from './motion';
import { drawStacks } from './stacks';
import {
  spotIn,
  progressAt,
  toRadians,
  MODULES,
  boxOf,
  RECIPES,
  type Good,
  type MadeGood,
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
import { BASE, FLOOR, HALL } from './metal';
import { lookOf, TRAY, type Workshop } from './workshops';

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

/** `among` is the whole ship. A wedge follows its slope, and which corner slopes depends on what is beside it. */
export function outline(c: Pen, m: Placed, s: number, color: string, planned = false, among: readonly Placed[] = []) {
  const { x, y, w, h } = boxOf(m);
  c.save();
  c.lineWidth = Math.min(3, s * 0.09);
  c.strokeStyle = color;
  if (planned) c.setLineDash([5, 3]);
  if (m.type === 'wedge') {
    c.lineJoin = 'round';
    traceWedge(c, m, s, cellsIn(among), 1);
    c.stroke();
  } else c.strokeRect(x * s + 1, y * s + 1, w * s - 2, h * s - 2);
  c.restore();
}
/** A tint over a whole module, in the same shape. */
export function tint(c: Pen, m: Placed, s: number, color: string, among: readonly Placed[] = []) {
  const { x, y, w, h } = boxOf(m);
  if (m.type !== 'wedge') return box(c, x * s, y * s, w * s, h * s, color);
  traceWedge(c, m, s, cellsIn(among));
  c.fillStyle = color;
  c.fill();
}

/** Only its owner sees what is in a room that keeps goods or energy. To everybody else they all look the same. */
export const hidden = (type: Placed['type'], live?: RivalModuleView | OwnModuleView) =>
  !!live && !('status' in live) && !!(MODULES[type].storage || MODULES[type].battery);

/** `moving`: `actuate` comes next and draws what turns, and then the damage, over this. */
export function room(
  c: Pen,
  m: Placed,
  s: number,
  live?: RivalModuleView | OwnModuleView,
  selected = false,
  moving = false,
) {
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
        : d.battery
          ? '#ffe27a'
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
  // The walls go on top once the whole ship is drawn, see `doors`.
  const hall = m.type === 'corridor';
  // A little over the edge, so that no line shows between two pieces of one floor.
  const lap = s * 0.02;
  box(c, -lap, -lap, w + 2 * lap, h + 2 * lap, !d.floor ? BASE : selected ? '#96b9bf' : hall ? HALL : FLOOR);
  c.save();
  c.translate(w / 2, h / 2);
  c.rotate((m.rot * Math.PI) / 2);
  const width = d.w * s,
    height = d.h * s;
  const turn = live?.aim;
  const split = moving && !!lookOf(m.type);
  const resolution = s * Math.min(2, devicePixelRatio || 1);
  if (turn !== undefined && d.weapon) {
    // Aim is hull-relative. Keep the mount, operator and feed in place.
    // Retract the barrel on a broadside so it never covers a neighboring deck.
    const angle = toRadians(turn) - (m.rot * Math.PI) / 2;
    c.beginPath();
    c.rect(-width / 2, -height / 2, width, height);
    c.clip();
    if (d.weapon.kind !== 'interceptor') {
      c.drawImage(stamp(m.type, resolution, 'mount'), -width / 2, -height / 2, width, height);
      c.rotate(angle);
      const tip = d.w / 2 - 0.06,
        half = d.h > 1 ? 0.6 : 0.29;
      const reach = tip * Math.abs(Math.sin(angle)) + half * Math.abs(Math.cos(angle));
      const barrel = width * Math.min(1, (d.h / 2 - 0.01) / reach);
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
  } else c.drawImage(stamp(m.type, resolution, hidden(m.type, live) ? 'sealed' : split && s >= NEAR ? 'still' : 'complete'), -width / 2, -height / 2, width, height);
  c.restore();
  // Goods lie on top of the floor of a storage room, and the damage on top of the goods.
  if (live && live.health < 100 && !split && !('storage' in live && live.storage)) damage(c, live.health, w, h);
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
/** What a fabricator makes, on its tray, and close up what goes in, in its bins. Always upright. */
function work(c: Pen, m: OwnModuleView, good: MadeGood, look: Workshop, s: number, turn: number, tick: number) {
  const at = (spot: { x: number; y: number }, angle: number, draw: () => void) => {
    const p = spotIn(m, spot);
    c.save();
    c.translate((p.x - m.x) * s, (p.y - m.y) * s);
    c.rotate(angle);
    draw();
    c.restore();
  };
  const batch = m.fab!.batch;
  // The rim of the tray fills up with the batch.
  if (batch)
    at(look.product, (m.rot * Math.PI) / 2, () => {
      const a = (TRAY / 100 - 0.02) * s,
        done = progressAt(batch, tick) * 8 * a;
      c.beginPath();
      c.moveTo(0, -a);
      for (const [x, y] of [
        [a, -a],
        [a, a],
        [-a, a],
        [-a, -a],
        [0, -a],
      ])
        c.lineTo(x, y);
      c.lineWidth = Math.max(1.5, s * 0.055);
      c.setLineDash([done, 8 * a]);
      c.strokeStyle = mint;
      c.stroke();
    });
  at(look.product, -turn, () => {
    const size = Math.max(11, s * 0.5);
    packet(c, good, 0, 0, size);
    // Finished and not fetched yet.
    if (m.output?.[good]) box(c, -size * 0.36, size * 0.42, size * 0.72, Math.max(1.5, size * 0.12), mint);
  });
  if (s < 28) return;
  for (const [i, g] of stockKinds(RECIPES[good].inputs).entries()) {
    const bin = look.bins[i];
    if (bin) at(bin, -turn, () => binRow(c, m, [g], 0, -0.02 * s, 0.33 * s));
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
  if (m.storage)
    drawStacks(c, m, s, turn, (slot) => {
      const change = pulses?.[slot];
      const elapsed = change ? tick - change.tick : -1;
      if (!change || elapsed < 0 || elapsed >= 11) return null;
      return { color: change.received ? mint : brass, alpha: Math.min(1, (11 - elapsed) / 4) };
    });
  if (s < 14) return;
  const b = boxOf(m),
    d = MODULES[m.type];
  const w = d.w * s,
    h = d.h * s;
  c.save();
  c.translate(m.x * s, m.y * s);
  if (d.posts)
    for (const post of d.posts) {
      const p = spotIn(m, post);
      const x = (p.x - m.x) * s,
        y = (p.y - m.y) * s;
      disc(c, x, y, s * 0.205, ink);
      disc(c, x, y, s * 0.16, '#628498');
      disc(c, x, y, s * 0.09, ink);
    }
  const look = lookOf(m.type);
  if (m.fab?.good && look?.product && s >= 16) work(c, m, m.fab.good, look as Workshop, s, turn, tick);
  // Sockets above used spotIn. Recipe, ammo and charge are mounted on
  // the machinery itself and follow its own quarter turn.
  c.translate((b.w * s) / 2, (b.h * s) / 2);
  c.rotate((m.rot * Math.PI) / 2);
  c.translate(-w / 2, -h / 2);
  if (m.fab?.good && !look) {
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
  if (d.battery) drawCells(c, m, s, turn);
  else if (m.energy) {
    const { stored, capacity } = m.energy;
    const length = Math.min(w * 0.58, 1.15 * s),
      left = (look?.gauge ? look.gauge.x * s : w / 2) - length / 2,
      y = look?.gauge ? (look.gauge.y - 0.045) * s : h - s * 0.235;
    box(c, left - 1, y - 1, length + 2, s * 0.09 + 2, ink);
    box(c, left, y, length, s * 0.09, '#382f33');
    box(c, left, y, (length * stored) / Math.max(capacity, 1), s * 0.09, brass);
    for (let i = 1; i < 4; i++) box(c, left + length * i * 0.25, y, 1, s * 0.09, ink);
  }
  c.restore();
}
