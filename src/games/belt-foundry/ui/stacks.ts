import { MODULES, boxOf, levelOf, stackSize, type Good, type ModuleType, type OwnModuleView } from '../shared';
import { baysOf, type Bay } from './bays';
import { box, hue, lettering, packet, print, type Pen } from './atlas';
import { damage } from './motion';

export { BAYS, baysOf, type Bay } from './bays';
export interface Heap extends Bay {
  slot: number;
  good: Good;
  n: number;
  full: boolean;
  /** Middles of the pieces, from the one at the wall to the one at the middle of the room. */
  pieces: { x: number; y: number }[];
}
const PIECE = 0.41;
/** Pieces of a full stack. */
const MOST = 4;
export function heapsOf(storage: NonNullable<OwnModuleView['storage']>, type: ModuleType = 'storage'): Heap[] {
  const all = baysOf(type);
  return storage.stacks.flatMap((stack, slot) => {
    if (!stack) return [];
    const [good, n] = stack;
    const bay = all[slot % all.length],
      size = Math.min(storage.size, stackSize(good)),
      upper = bay.y < 1;
    const gap = (bay.h - PIECE) / (MOST - 1);
    const pieces = Array.from({ length: Math.ceil((n / size) * MOST) }, (_, i) => ({
      x: bay.x + bay.w / 2,
      y: upper ? bay.y + PIECE / 2 + i * gap : bay.y + bay.h - PIECE / 2 - i * gap,
    }));
    return [{ ...bay, slot, good, n, full: n >= size, pieces }];
  });
}

/** One good at a size close to the one on the screen, so that a full hold costs copies and no paths. */
const icons = new Map<string, HTMLCanvasElement>();
function icon(good: Good, px: number) {
  const size = px > 64 ? 128 : px > 32 ? 64 : px > 16 ? 32 : 16;
  const key = good + size;
  let el = icons.get(key);
  if (!el) {
    el = document.createElement('canvas');
    el.width = el.height = size;
    packet(el.getContext('2d')!, good, size / 2, size / 2, size * 0.96);
    icons.set(key, el);
  }
  return el;
}

/** Changed a moment ago: its color, and how clearly it still shows. */
export type Glow = (slot: number) => { color: string; alpha: number } | null;

/**
 * A high-density room. Its shelves are drawn like steps: the top level at the wall, the lowest one at the way through, so
 * that every stack can be seen from above. A bar tells how full each of them is.
 */
function racks(c: Pen, type: ModuleType, heaps: readonly Heap[], s: number, upright: number, glow?: Glow) {
  const { levels } = MODULES[type].storage!.lift!;
  const deep = 0.6 / levels;
  const step = (slot: number, b: Bay) => {
    const level = levelOf(type, slot);
    return b.y < 1 ? 0.115 + (levels - 1 - level) * deep : 1.885 - (levels - level) * deep;
  };
  const cos = Math.cos(upright),
    sin = Math.sin(upright);
  for (const { slot, good, n, full, ...bay } of heaps) {
    const y = step(slot, bay),
      part = n / Math.min(MODULES[type].storage!.size, stackSize(good));
    box(c, bay.x * s, (y + 0.008) * s, bay.w * s, (deep - 0.016) * s, full ? '#42607a' : '#2a4257');
    box(c, bay.x * s, (y + 0.018) * s, bay.w * s * part, (deep - 0.036) * s, hue(good) + (s < 24 ? '' : '8c'));
    if (s < 24) continue;
    const size = deep * 1.06 * s;
    c.save();
    c.transform(cos, sin, -sin, cos, (bay.x + 0.07) * s, (y + deep / 2) * s);
    c.drawImage(icon(good, size * Math.min(2, devicePixelRatio || 1)), -size / 2, -size / 2, size, size);
    c.restore();
  }
  if (!glow) return;
  const all = baysOf(type);
  for (let slot = 0; slot < all.length * levels; slot++) {
    const lit = glow(slot);
    if (!lit) continue;
    const bay = all[slot % all.length];
    c.globalAlpha = lit.alpha;
    c.lineWidth = Math.max(1.2, s * 0.03);
    c.strokeStyle = lit.color;
    c.strokeRect(bay.x * s, step(slot, bay) * s, bay.w * s, deep * s);
    c.globalAlpha = 1;
  }
}

/** `turn` is how far the ship is turned, so that goods and numbers stay upright. */
export function drawStacks(c: Pen, m: OwnModuleView, s: number, turn: number, glow?: Glow) {
  if (!m.storage || s < 6) return;
  const { w, h } = boxOf(m);
  const { w: wide } = MODULES[m.type];
  const heaps = heapsOf(m.storage, m.type);
  const spin = (m.rot * Math.PI) / 2;
  c.save();
  c.translate((m.x + w / 2) * s, (m.y + h / 2) * s);
  c.rotate(spin);
  c.translate((-wide / 2) * s, -s);
  // The host omits the queue between rides. The shelves stay on their levels.
  if (MODULES[m.type].storage?.lift) racks(c, m.type, heaps, s, -turn - spin, glow);
  else if (s < 10) {
    // Far away a thin bar in the color of the good, as long as the stack is high.
    for (const { x, y, w, h, good, pieces } of heaps) {
      const long = (h * pieces.length) / MOST;
      box(c, (x + w * 0.2) * s, (y < 1 ? y : y + h - long) * s, w * 0.6 * s, long * s, hue(good));
    }
  } else {
    const upright = -turn - spin;
    const cos = Math.cos(upright),
      sin = Math.sin(upright);
    for (const { x, y, w, h, full } of heaps)
      box(c, x * s, y * s, w * s, h * s, full ? '#1b2f40' : '#1b2f40b0', s * 0.05);
    const size = PIECE * s;
    const density = size * Math.min(2, devicePixelRatio || 1);
    for (const { good, pieces } of heaps) {
      const image = icon(good, density);
      // The piece at the wall lies on top. It is where bots reach, and shows the whole shape.
      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        c.save();
        c.transform(cos, sin, -sin, cos, p.x * s, p.y * s);
        c.drawImage(image, -size / 2, -size / 2, size, size);
        c.restore();
      }
    }
    if (glow)
      baysOf(m.type).forEach((b, slot) => {
        const lit = glow(slot);
        if (!lit) return;
        c.globalAlpha = lit.alpha;
        c.lineWidth = Math.max(1.5, s * 0.045);
        c.strokeStyle = lit.color;
        c.strokeRect(b.x * s, b.y * s, b.w * s, b.h * s);
        c.globalAlpha = 1;
      });
    if (s >= 38) {
      // Small and quiet, at the end toward the middle of the room.
      c.globalAlpha = 0.78;
      for (const { x, y, w, h, n } of heaps) {
        c.save();
        c.transform(cos, sin, -sin, cos, (x + w / 2) * s, (y < 1 ? y + h - 0.1 : y + 0.1) * s);
        print(c, 0, 0, String(n), '#e6f1f4', s >= 70 ? lettering.grid : lettering.compact);
        c.restore();
      }
      c.globalAlpha = 1;
    }
  }
  c.restore();
  if (m.health < 100) {
    // Holes in the floor would vanish under the goods.
    c.save();
    c.translate(m.x * s, m.y * s);
    damage(c, m.health, w * s, h * s);
    c.restore();
  }
}
