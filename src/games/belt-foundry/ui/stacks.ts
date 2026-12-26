import { CARRY, SLOT_SPOTS, boxOf, type Good, type OwnModuleView } from '../shared';
import { box, hue, lettering, packet, print, type Pen } from './atlas';
import { damage } from './motion';

/**
 * Goods in a storage room, stack by stack as the host has them. Each stack has
 * a bay of its own around the spot where bots pick up and put down, and the
 * bays fill the room from wall to wall. Goods are piled on the floor, one piece
 * for every load a bot carries, so bots still walk over all of it.
 */
export interface Bay {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** In cells of a room that is not turned, in the order of the slots. */
export const BAYS: readonly Bay[] = SLOT_SPOTS.map(({ x, y }) => {
  const left = Math.max(0.125, x - 0.22),
    right = Math.min(2.875, x + 0.22);
  return { x: left, y: y < 1 ? 0.125 : 1.03, w: right - left, h: 0.845 };
});
export interface Heap extends Bay {
  slot: number;
  good: Good;
  n: number;
  full: boolean;
  /** Middles of the pieces, from the one at the wall to the one at the middle of the room. */
  pieces: { x: number; y: number }[];
}
const PIECE = 0.41;
export function heapsOf(storage: NonNullable<OwnModuleView['storage']>): Heap[] {
  return storage.stacks.flatMap((stack, slot) => {
    if (!stack) return [];
    const [good, n] = stack;
    const bay = BAYS[slot],
      most = Math.ceil(storage.size / CARRY),
      upper = bay.y < 1;
    const gap = (bay.h - PIECE) / Math.max(1, most - 1);
    const pieces = Array.from({ length: Math.ceil(n / CARRY) }, (_, i) => ({
      x: bay.x + bay.w / 2,
      y: upper ? bay.y + PIECE / 2 + i * gap : bay.y + bay.h - PIECE / 2 - i * gap,
    }));
    return [{ ...bay, slot, good, n, full: n >= storage.size, pieces }];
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

/** `turn` is how far the ship is turned, so that goods and numbers stay upright. */
export function drawStacks(c: Pen, m: OwnModuleView, s: number, turn: number, glow?: Glow) {
  if (!m.storage || s < 6) return;
  const { w, h } = boxOf(m);
  const heaps = heapsOf(m.storage);
  const spin = (m.rot * Math.PI) / 2;
  c.save();
  c.translate((m.x + w / 2) * s, (m.y + h / 2) * s);
  c.rotate(spin);
  c.translate(-1.5 * s, -s);
  if (s < 10) {
    // Far away a thin bar in the color of the good, as long as the stack is high.
    for (const { x, y, w, h, good, pieces } of heaps) {
      const long = (h * pieces.length) / Math.ceil(m.storage.size / CARRY);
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
      BAYS.forEach((b, slot) => {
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
