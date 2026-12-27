/**
 * The three fabricators, straight from above, 100 units a cell.
 *
 * Each has an outline of its own, so that it is known without its colour: I is one pale block of a
 * furnace with a press over its mouth, II is a round table with arms beside it, III is a dark hall
 * with two lines, a crane across both and one large chamber at their end.
 */
import { looks as living } from './colony/placeholder/rooms';
import { bigDrill, bigReactor, drill } from './heavy-rooms';
import type { ModuleType } from '../shared';
import { Shop, gold, ivory, navy, orange, pale, shadow, slate, turquoise } from './metal';

const enamel = '#e5eeea',
  steel = '#7794a5',
  violet = '#b699ff',
  white = '#ffffe6';
const tau = Math.PI * 2;

/** In cells, before the room is turned. */
export interface Spot {
  x: number;
  y: number;
}
export interface Look {
  /** What never moves. It is drawn once and kept. */
  still(p: Shop): void;
  /** What turns, on top of it. `phase` is the part of the real work that is done, 0 to 1, and drives all of it. */
  parts?(p: Shop, phase: number, active: boolean, tick?: number): void;
  /** Fire and light of a room that works, between the two. It shows from any distance. */
  glow?(p: Shop, phase: number, tick: number): void;
  /** Where the signs go, so that they cover neither a workplace nor the product. Several stand in a row from left to right, or from top to bottom with `down`. */
  sign: Spot & { down?: true };
  /** Middle of the bar that shows the energy, and of the lights for what is on its way here. */
  gauge?: Spot;
  lamps?: Spot;
}
export interface Workshop extends Look {
  /** Where the product lies. No bot stands here and no sign covers it. */
  product: Spot;
  /** One bin for each thing that goes in, in the order of the recipe. */
  bins: Spot[];
}

/** Half the edge of the tray under the product, in units. */
export const TRAY = 31;
function tray(p: Shop, spot: Spot, accent: string) {
  const x = spot.x * 100,
    y = spot.y * 100;
  p.rect(x - TRAY - 2, y - TRAY + 2, 2 * TRAY + 4, 2 * TRAY + 3, navy, 8);
  p.rect(x - TRAY, y - TRAY, 2 * TRAY, 2 * TRAY, accent, 7);
  p.rect(x - TRAY + 4, y - TRAY + 4, 2 * TRAY - 8, 2 * TRAY - 8, '#0e2033', 4);
}
function bin(p: Shop, spot: Spot, size = 42) {
  const x = spot.x * 100 - size / 2,
    y = spot.y * 100 - size / 2;
  p.plate(x, y, size, size, steel, 5, 3);
  p.rect(x + 5, y + 5, size - 10, size - 10, '#152a3d', 3);
}
/** Rollers under a belt, moved on by `shift`. */
function belt(p: Shop, x: number, y: number, w: number, h: number, shift: number) {
  p.rect(x, y, w, h, navy, 4);
  const step = 16;
  for (let i = x + 3 + (shift % step); i + 7 <= x + w - 2; i += step) p.rect(i, y + 4, 7, h - 8, '#8fa9b6', 2);
}
const ease = (t: number) => t * t * (3 - 2 * t);
/** 0, 1 and 0 again. */
const swing = (t: number) => (1 - Math.cos(t * tau)) / 2;

// I. A furnace and a press that fill the room.
const mouth = { x: 48, y: 32, w: 104, h: 72 };
function press(p: Shop, y: number) {
  for (const x of [70, 118]) p.rect(x, 14, 12, y - 10, pale, 2, 3);
  p.plate(54, y, 92, 22, orange, 5, 3);
  p.stripe(64, y + 7, 72, 8);
}
const one: Workshop = {
  still(p) {
    const casing = 'M36 11H164L189 36V177Q189 186 180 186H129V128H78V186H20Q11 186 11 177V36Z';
    p.at(0, 5, 0, () => p.path(casing, shadow, 5));
    p.path(casing, p.ramp(11, 175, '#f3f8f4', pale, '#90a9b5'), 5);
    p.stroke('M38 17H162', '#ffffffc0', 3);
    // Two pistons lift the press.
    for (const x of [29, 171]) p.at(x, 72, Math.PI / 2, () => p.cylinder(-38, -11, 76, 22, orange));
    p.rect(mouth.x - 7, mouth.y - 8, mouth.w + 14, mouth.h + 15, slate, 12, 5);
    p.rect(mouth.x, mouth.y, mouth.w, mouth.h, '#1a1626', 8, 3);
    for (let i = 0; i < 5; i++) p.rect(mouth.x + 12 + i * 18, mouth.y + 6, 7, mouth.h - 12, '#3b3140', 2);
    tray(p, one.product, orange);
  },
  glow(p, phase) {
    const { x, y, w, h } = mouth;
    p.rect(x + 3, y + 3, w - 6, h - 6, p.ramp(y, h, '#d8402a', orange, gold), 7);
    p.rect(x + 20, y + 22, w - 40, h - 32, p.ramp(y + 22, h - 32, gold, phase > 0.5 ? white : ivory), 6);
  },
  parts(p, phase, active) {
    // Three strokes a batch.
    const down = swing(phase * 3);
    if (phase) p.rect(76, 62, 48, 32, p.ramp(62, 32, active ? '#ffd36a' : '#8a5a48', active ? white : '#b98463'), 5, 3);
    press(p, 26 + down * 38);
    if (active && down > 0.86) for (const x of [50, 143]) p.path(`M${x} 78L${x + 4} 70L${x + 8} 78L${x + 4} 86Z`, white);
  },
  product: { x: 0.44, y: 1.46 },
  sign: { x: 1.16, y: 0.62 },
  gauge: { x: 1, y: 0.2 },
  lamps: { x: 1, y: 1.2 },
  bins: [
    { x: 1.6, y: 1.33 },
    { x: 1.6, y: 1.68 },
  ],
};

// II. A round table that brings the work from station to station.
const table = { x: 150, y: 88 };
function turntable(p: Shop, a: number) {
  p.dot(table.x, table.y, 64, p.ramp(24, 128, '#f1f6f3', '#c3d3d8'));
  p.at(table.x, table.y, a, () => {
    for (let i = 0; i < 6; i++)
      p.at(0, 0, (i * tau) / 6, () => {
        p.rect(43, -14, 23, 28, i % 2 ? '#2f5a70' : slate, 5, 3);
        p.rect(48, -8, 13, 16, i % 2 ? pale : gold, 3);
      });
  });
}
/** `reach` is how far the arm has come round to the table. */
function arm(p: Shop, side: 1 | -1, reach: number) {
  p.at(table.x + side * 108, 80, 0, () => {
    p.c.scale(-side, 1);
    p.dot(0, 0, 18, slate, 4);
    p.at(0, 0, 0.75 * (1 - reach) + 0.05, () => {
      p.rect(-7, -8, 50, 16, turquoise, 7, 4);
      p.rect(35, -5, 17, 10, enamel, 3, 3);
    });
    p.stud(0, 0, 6);
  });
}
const two: Workshop = {
  still(p) {
    // The floor stays open around the table. That is what makes it round.
    p.conduit('M64 13H104 M196 13H236', '#2b9ea3', 6);
    for (const spot of two.bins) bin(p, spot);
    p.dot(table.x, table.y + 5, 77, shadow, 3);
    p.dot(table.x, table.y, 76, p.ramp(12, 152, '#ffffff', enamel, '#9fb6bf'), 5);
    p.dot(table.x, table.y, 69, '#35566a', 3);
  },
  glow({ c }) {
    c.beginPath();
    c.arc(table.x, table.y, 69, 0, tau);
    c.lineWidth = 9;
    c.strokeStyle = '#8dfff2';
    c.stroke();
  },
  parts(p, phase, active) {
    // One turn a batch with six stops. The arms work while the table stands.
    const stop = Math.floor(phase * 6),
      rest = phase * 6 - stop;
    turntable(p, ((stop + ease(Math.max(0, rest - 0.6) / 0.4)) * tau) / 6);
    const work = rest < 0.6 ? swing(rest / 0.6) : 0;
    for (const side of [1, -1] as const) {
      arm(p, side, work);
      if (active && work > 0.7) p.dot(table.x + side * 55, 83, 7, white);
    }
    tray(p, two.product, turquoise);
  },
  product: { x: 1.5, y: 0.88 },
  sign: { x: 2.34, y: 0.79, down: true },
  bins: [
    { x: 0.33, y: 0.33 },
    { x: 2.67, y: 0.33 },
    { x: 0.33, y: 1.3 },
    { x: 2.67, y: 1.3 },
  ],
};

// III. A hall. Two lines run into one chamber, and a crane crosses both.
const lines = [30, 100] as const,
  chamber = { x: 326, y: 108, r: 50 };
function crane(p: Shop, x: number, y: number) {
  p.rect(x - 14, 20, 36, 144, '#0a172780', 5);
  p.plate(x - 17, 12, 34, 146, gold, 5, 3);
  p.rect(x - 6, 26, 12, 118, '#8d5a24', 3);
  for (const end of [11, 141]) p.plate(x - 25, end, 50, 17, '#ffdf8a', 4, 2);
  p.plate(x - 21, y - 14, 42, 28, enamel, 5, 2);
  p.dot(x, y, 7, slate, 3);
}
/** Eight strong sides, higher than wide. */
const wall = (r: number) =>
  'M' +
  Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) * tau) / 8;
    return `${chamber.x + r * Math.cos(a)} ${chamber.y + r * 1.42 * Math.sin(a)}`;
  }).join('L') +
  'Z';
const three: Workshop = {
  still(p) {
    p.rect(9, 9, 382, 204, shadow, 12, 4);
    p.rect(14, 13, 372, 194, '#22374a', 9);
    for (const y of [19, 150]) p.rect(20, y - 3, 250, 6, steel, 2);
    for (const y of lines) {
      p.plate(20, y, 254, 42, enamel, 7, 4);
    }
    for (const spot of three.bins) bin(p, spot);
    p.at(0, 5, 0, () => p.path(wall(65), navy, 5));
    p.path(wall(65), p.ramp(14, 188, '#f3f8f4', '#b3c5cd', '#6f8a99'), 5);
    for (const y of [30, 172]) p.grille(chamber.x - 24, y, 48, 14, 6);
    p.dot(chamber.x, chamber.y, chamber.r + 7, '#4b3f7d', 5);
    p.dot(chamber.x, chamber.y, chamber.r, '#1b1738', 3);
    for (let i = 0; i < 6; i++)
      p.at(chamber.x, chamber.y, (i * tau) / 6, () => p.rect(20, -4, 24, 8, '#3e3570', 3));
    p.dot(chamber.x, chamber.y, 15, '#3e3570', 3);
    // The finished piece comes out here.
    p.rect(324, 192, 44, 34, navy, 3);
    for (let i = 0; i < 3; i++) p.rect(329, 196 + i * 11, 34, 6, '#8fa9b6', 2);
    tray(p, three.product, violet);
  },
  glow(p, phase) {
    const { x, y, r } = chamber;
    p.dot(x, y, r - 1, '#8a5cf0');
    p.dot(x, y, r * 0.76, '#d9b8ff');
    p.dot(x, y, r * (0.34 + 0.3 * phase), '#ffffff');
  },
  parts(p, phase, active) {
    // Both lines carry pieces into the chamber.
    const run = phase * 488;
    for (const [i, y] of lines.entries()) {
      belt(p, 26, y + 7, 244, 28, run);
      if (phase) for (let k = 0; k < 2; k++) {
        const x = (run + k * 122 + i * 61) % 244;
        if (x < 218) p.rect(27 + x, y + 10, 24, 22, i ? '#ffb55c' : '#a5c8dc', 4, 3);
      }
    }
    const { x, y, r } = chamber,
      c = p.c;
    if (active) for (let i = 0; i < 3; i++) {
      const a = phase * 2 * tau + (i * tau) / 3;
      c.beginPath();
      c.arc(x, y, r - 7, a, a + 1.2);
      c.lineWidth = 7;
      c.strokeStyle = white;
      c.stroke();
    }
    // It starts where its load does, over the first line.
    crane(p, 58 + swing(phase * 2) * 180, 51 + swing(phase * 4) * 70);
  },
  product: { x: 3.46, y: 2.5 },
  sign: { x: 1.7, y: 0.86 },
  gauge: { x: 1.6, y: 2.85 },
  lamps: { x: 1.6, y: 2.5 },
  bins: [0, 1, 2, 3, 4].map((i) => ({ x: 0.42 + i * 0.5, y: 1.85 })),
};

// III as it was until 0.15, in a square room: two arms over a round table, with one belt across.
const before: Workshop = {
  still(p) {
    p.plate(13, 14, 274, 269, '#36516a', 13);
    p.rect(25, 26, 250, 245, navy, 12, 2);
    p.conduit('M35 284H21V36L39 14H260Q283 14 283 39V273', violet, 9);
    p.plate(90, 23, 120, 80, slate, 10);
    p.grille(106, 37, 87, 18, 11);
    p.console(114, 61, 72, 31, violet);
    p.dot(150, 142, 73, '#41436e', 6);
    p.dot(150, 142, 61, navy, 4);
    for (const x of [0, 300])
      p.at(x, 0, 0, () => {
        if (x) p.c.scale(-1, 1);
        p.plate(25, 45, 46, 161, p.ramp(45, 161, enamel, steel), 6);
        p.grille(32, 137, 32, 50, 5);
        p.conduit('M45 100L87 60L119 115', violet, 20);
        p.dot(87, 60, 16, pale, 3);
        p.stud(87, 60, 7);
        p.path('M98 103L125 89L136 126L119 130Z', pale, 4);
        p.stripe(30, 196, 47, 10);
      });
    p.plate(92, 201, 116, 64, steel);
    p.plate(19, 134, 262, 37, '#618696', 5);
    for (let i = 0; i < 3; i++) p.rect(25 + i * 14, 19, 9, 12, violet, 2, 2);
    tray(p, before.product, violet);
  },
  parts(p, phase, active) {
    belt(p, 25, 139, 250, 27, phase * 480);
    const a = phase * 3 * tau;
    for (const x of [44, 256]) p.at(x, 100, x < 100 ? a : -a, () => p.gear(0, 0, 24, orange));
    const x = 150 + Math.sin(a) * 43;
    p.plate(x - 13, 99, 26, 27, pale, 5, 2);
    if (active) p.dot(x, 131, 7, white);
  },
  product: { x: 1.5, y: 2.34 },
  sign: { x: 1.5, y: 0.82 },
  gauge: { x: 1.5, y: 2.81 },
  lamps: { x: 1.5, y: 1.88 },
  bins: [0, 1, 2, 3, 4].map((i) => ({ x: 0.5 + i * 0.5, y: 1.53 })),
};

/** Rooms with a drawing of this kind. The others are in `machinery.ts` and `motion.ts`. */
export const looks = { fab1: one, fab2: two, fab3: three, oldFab3: before, drill, bigDrill, bigReactor, ...living };
export type Drawn = keyof typeof looks;
export const lookOf = (type: ModuleType) => (looks as Partial<Record<ModuleType, Look & Partial<Workshop>>>)[type];
