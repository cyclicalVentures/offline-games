/** PLACEHOLDER by Mercury until the original of Astra in `../art` takes its place, see `../README.md`. Do not polish. */
/**
 * The rooms that only a colony match has, straight from above, 100 units a cell.
 *
 * What people use is warm: wood, cloth and tiles, so that nobody takes a cabin for bot quarters. Machines keep the enamel and
 * steel of all other machines. Each has an outline of its own that can be told from far away.
 */
import { BED_SPOTS, CELL_SPOTS, LIFT_SPOTS, LOCKER_SPOTS, MODULES, type ModuleDef, type ModuleType, type Spot } from '../../../shared';
import { FLOOR, STORE, Shop, gold, ice, ivory, navy, orange, pale, shadow, slate, turquoise } from '../../metal';
import type { Look } from '../../workshops';
import { baysOf } from '../../bays';

const enamel = '#e5eeea',
  steel = '#7794a5',
  cobalt = '#1684af',
  violet = '#b699ff',
  leaf = '#6fcf5d',
  wood = '#a97a52',
  plank = '#8f6342',
  linen = '#fff6e2',
  tile = '#a8ccd2',
  white = '#ffffe6';
const tau = Math.PI * 2;

/** Boards of a warm floor, with joints that do not line up. */
function boards(p: Shop, x: number, y: number, w: number, h: number) {
  p.rect(x, y, w, h, wood, 5);
  for (let i = 1, at = y + 22; at < y + h - 4; at += 22, i++) {
    p.rect(x + 2, at, w - 4, 2, plank);
    for (let j = x + (i % 2 ? 48 : 92); j < x + w - 8; j += 96) p.rect(j, at - 20, 2, 20, plank);
  }
}
function tiles(p: Shop, x: number, y: number, w: number, h: number, size = 20) {
  p.rect(x, y, w, h, tile, 4);
  for (let i = x + size; i < x + w - 3; i += size) p.rect(i - 1, y + 2, 2, h - 4, '#86aeb8');
  for (let j = y + size; j < y + h - 3; j += size) p.rect(x + 2, j - 1, w - 4, 2, '#86aeb8');
}
/** Two feet painted on the floor: somebody waits here for a turn. */
function waitHere(p: Shop, { x, y }: Spot, paint = '#4d687c') {
  for (const side of [-1, 1]) p.rect(x * 100 + side * 8 - 5, y * 100 - 9, 10, 18, paint, 5);
}
/** A heavy beam with crosses in it, as nothing else on a ship has. */
function brace(p: Shop, x: number, y: number, w: number, h: number) {
  const flat = w > h,
    long = Math.max(w, h),
    deep = Math.min(w, h);
  p.at(x, y, 0, () => {
    p.rect(-2, 3, w + 4, h + 2, shadow, 3);
    p.rect(0, 0, w, h, '#3d566a', 3, 3);
    const n = Math.max(1, Math.round(long / (deep * 1.7))),
      step = long / n;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i * step + 2, (i + 1) * step - 2];
      p.stroke(flat ? `M${a} 3L${b} ${h - 3}M${b} 3L${a} ${h - 3}` : `M3 ${a}L${w - 3} ${b}M${w - 3} ${a}L3 ${b}`, '#9db6c1', 5);
    }
    for (const edge of [0, deep - 5]) flat ? p.rect(0, edge, w, 5, pale, 2, 2) : p.rect(edge, 0, 5, h, pale, 2, 2);
  });
}

const quilts = ['#e2725b', '#3f9fa6'];
/** Two beds with quilts in different colours, two lockers for the suits, and a rug between them. */
function cabin(p: Shop) {
  boards(p, 5, 5, 190, 190);
  p.rect(100, 58, 52, 84, '#c9594a', 9, 3);
  p.rect(107, 65, 38, 70, '#e6a368', 6);
  p.rect(114, 73, 24, 54, '#c9594a', 4);
  BED_SPOTS.forEach(({ x, y }, i) => {
    p.at(x * 100, y * 100, 0, () => {
      p.rect(-43, -26, 88, 56, shadow, 8, 3);
      p.rect(-43, -29, 88, 56, '#6d4a33', 8, 3);
      p.rect(-36, -24, 76, 46, linen, 6);
      p.plate(-34, -18, 25, 34, '#ffffff', 7, 1);
      p.rect(-4, -25, 46, 48, quilts[i], 6, 2);
      p.rect(-4, -25, 10, 48, linen, 4, 2);
      for (const q of [-9, 9]) p.rect(12, q - 2, 25, 4, '#ffffff4a', 2);
    });
  });
  // The table between the pillows, with a lamp.
  p.plate(10, 86, 32, 28, plank, 6, 3);
  p.dot(26, 99, 9, '#fff2b8', 2);
  p.dot(26, 99, 4, gold);
  for (const { x, y } of LOCKER_SPOTS) {
    p.at(x * 100, y * 100, 0, () => {
      p.plate(-29, -29, 60, 56, enamel, 6, 4);
      p.rect(-22, -23, 46, 43, '#1b3145', 5, 2);
      p.stripe(-22, 15, 46, 6);
    });
  }
}
/** Hangs in a locker for as long as nobody wears it. */
export function lockerSuit(p: Shop, { x, y }: Spot) {
  p.at(x * 100, y * 100 - 3, 0, () => {
    p.rect(-15, -9, 30, 22, orange, 8, 2);
    p.rect(-4, 2, 8, 9, ivory, 2);
    p.dot(0, -7, 11, ivory, 2);
    p.path('M-7 -9Q0 -16 7 -9V-3Q0 1 -7 -3Z', '#2a6f9d');
  });
}

const seats = () => MODULES.cafeteria.service!.places;
/** The kitchen behind a long counter, five stools in front of it, and the line of those who wait. */
function cafeteria(p: Shop) {
  tiles(p, 5, 5, 290, 190, 24);
  p.rect(5, 8, 290, 34, slate, 6, 3);
  p.plate(12, 9, 74, 27, enamel, 5, 2);
  for (const x of [30, 52]) {
    p.dot(x, 22, 9, navy);
    p.dot(x, 22, 5, '#ff7b42');
  }
  p.plate(94, 9, 80, 27, '#9bb2bd', 5, 2);
  p.grille(101, 14, 66, 16, 8);
  p.plate(255, 9, 33, 27, enamel, 5, 2);
  // The counter, lit from above. Meals stand on it, see `counter`.
  p.rect(10, 49, 280, 38, shadow, 9, 3);
  p.rect(10, 45, 280, 37, p.ramp(45, 37, '#ffd9a0', '#d99a5b'), 9, 3);
  p.rect(17, 48, 266, 5, '#fff3d6', 2);
  p.rect(10, 74, 280, 8, orange, 4, 2);
  for (const { x, y } of seats()) {
    p.dot(x * 100, y * 100 + 2, 17, shadow);
    p.dot(x * 100, y * 100, 16, '#c9594a', 3);
    p.dot(x * 100, y * 100, 9, '#e88a6e');
  }
  for (const spot of MODULES.cafeteria.service!.queue) waitHere(p, spot, '#6f97a3');
}
/** What the kitchen really has: a bowl for every meal, and water in the tank. */
export function counter(p: Shop, food: number, water: number) {
  const bowls = Math.min(5, Math.floor(food / 2));
  for (let i = 0; i < bowls; i++) {
    const x = 28 + i * 46;
    p.dot(x, 62, 10, ivory, 2);
    p.dot(x, 62, 6.5, '#e2872f');
    p.dot(x - 2, 60, 2, leaf);
  }
  // The tank stands at the end of the kitchen, with a mark for every barrel.
  p.rect(186, 10, 60, 26, navy, 6);
  const level = Math.min(1, water / 5);
  if (level > 0) p.rect(189, 13, 54 * level, 20, p.ramp(13, 20, '#a5f0ff', '#2f9fe0'), 4);
  for (let i = 1; i < 5; i++) p.rect(188 + i * 10.8, 13, 1.6, 20, '#0a172790');
}

/** A washbasin where the next one waits, and a cubicle behind a wall. */
function bathroom(p: Shop) {
  tiles(p, 4, 4, 192, 92, 16);
  p.plate(12, 8, 46, 24, enamel, 8, 2);
  p.dot(35, 20, 8, '#7fc4d8', 2);
  p.rect(33, 9, 4, 7, steel, 1);
  p.rect(66, 8, 22, 20, '#49687a', 4, 2);
  p.rect(69, 11, 16, 14, ice, 2);
  waitHere(p, { x: 0.5, y: 0.6 }, '#6f97a3');
  // The cubicle. Its door slides over the gap while somebody is in it.
  p.rect(97, 4, 9, 27, '#f2f7f5', 2, 2);
  p.rect(97, 69, 9, 27, '#f2f7f5', 2, 2);
  p.rect(108, 5, 87, 90, '#cfe6e8', 5, 2);
  p.dot(126, 23, 15, '#ffffff', 2);
  p.dot(126, 23, 8.5, '#7fc4d8', 1);
  p.plate(115, 6, 22, 8, enamel, 3, 1);
  p.rect(150, 10, 40, 80, '#8bbfcb', 7, 2);
  p.dot(170, 50, 12, '#5f9aaa', 1);
  for (let i = 0; i < 6; i++) p.dot(170 + 7 * Math.cos((i * tau) / 6), 50 + 7 * Math.sin((i * tau) / 6), 1.6, white);
}
/** The door of the cubicle. It is shut while somebody is in there. */
export const cubicleDoor = (p: Shop, shut: boolean) => p.rect(98, shut ? 31 : 6, 7, 38, shut ? '#ff9d6c' : '#9fd8c9', 2, 2);

/** Tennis, a hoop and weights between beams that carry them. It is as heavy as it looks. */
export const COURTS = { net: 230, hoop: { x: 540, y: 58 }, bench: { x: 710, y: 140 } };
function recHall(p: Shop) {
  p.rect(4, 4, 792, 392, '#2c4356', 10, 4);
  p.rect(26, 26, 748, 272, '#51697a', 4);
  // The court for two.
  p.rect(34, 34, 392, 252, '#2f7f74', 4, 3);
  p.rect(66, 66, 328, 188, '#3b9d86', 2);
  p.stroke('M66 66H394V254H66Z M66 92H394 M66 228H394 M142 92V228 M318 92V228 M142 160H318', '#f1fff6', 4);
  p.rect(226, 48, 8, 224, navy, 2);
  for (let y = 56; y < 268; y += 11) p.rect(227.5, y, 5, 5, '#f1fff6');
  for (const y of [44, 268]) p.stud(230, y, 6);
  // Half a basketball court.
  p.rect(452, 34, 176, 252, '#b9703c', 4, 3);
  for (let y = 54; y < 284; y += 20) p.rect(454, y, 172, 2, '#9d5b2f');
  p.rect(506, 36, 68, 92, '#c9594a', 2);
  p.stroke('M460 42V278H620V42 M506 36V128H574V36 M470 40V70Q474 178 540 180Q606 178 610 70V40', '#ffe9c7', 4);
  p.stroke('M506 128A34 30 0 0 0 574 128', '#ffe9c7', 4);
  p.rect(512, 38, 56, 7, '#ffffff', 2, 2);
  p.rect(532, 44, 16, 6, orange, 1, 2);
  p.at(COURTS.hoop.x, COURTS.hoop.y, 0, () => {
    p.c.lineWidth = 5;
    p.c.strokeStyle = '#ff7b2c';
    p.c.beginPath();
    p.c.arc(0, 4, 12, 0, tau);
    p.c.stroke();
  });
  // Weights on black mats.
  p.rect(652, 34, 116, 252, '#22303c', 4, 3);
  for (let x = 670; x < 764; x += 18) p.rect(x, 38, 1.6, 244, '#33444f');
  p.plate(660, 40, 100, 24, slate, 4, 3);
  for (let i = 0; i < 6; i++) p.rect(666 + i * 15.6, 43, 9, 17, i % 2 ? '#d75f39' : gold, 2, 2);
  p.plate(COURTS.bench.x - 23, COURTS.bench.y - 34, 46, 80, '#c9594a', 8, 3);
  p.rect(COURTS.bench.x - 17, COURTS.bench.y - 28, 34, 20, '#e88a6e', 5);
  for (const x of [-37, 37]) p.plate(COURTS.bench.x + x - 6, COURTS.bench.y - 24, 12, 24, slate, 3, 2);
  p.plate(664, 214, 92, 56, '#2d3f4d', 5, 2);
  for (let i = 0; i < 4; i++) p.dot(680 + i * 20, 242, 9, i % 2 ? gold : '#d75f39', 2);
  // The row where the next ones wait, with a bench.
  p.rect(26, 312, 748, 68, FLOOR, 6);
  for (const spot of MODULES.recHall.service!.queue) waitHere(p, spot);
  for (const x of [148, 312, 512, 712]) p.plate(x, 362, 60, 15, wood, 5, 2);
  // Beams with crosses all around and between the courts. This is where the weight is.
  brace(p, 8, 7, 784, 21);
  brace(p, 8, 294, 784, 21);
  brace(p, 7, 22, 21, 280);
  brace(p, 772, 22, 21, 280);
  brace(p, 429, 22, 20, 280);
  brace(p, 630, 22, 19, 280);
  for (const x of [17, 439, 640, 783]) for (const y of [17, 304]) {
    p.dot(x, y + 2, 18, shadow);
    p.dot(x, y, 17, p.ramp(y - 17, 34, enamel, steel), 3);
    p.stud(x, y, 6);
  }
}

/** The bar rests on its stand for as long as nobody lifts it. */
export function bar(p: Shop) {
  const { x, y } = COURTS.bench;
  p.rect(x - 46, y - 15, 92, 5, '#dfe8ea', 2, 2);
  for (const q of [-43, -36, 36, 43]) p.rect(x + q - 3, y - 26, 6, 27, q % 2 ? '#d75f39' : '#22303c', 2, 1);
}

/** Water on the left, air out of a fan on the right. */
export const oxygenSmall: Look = {
  still(p) {
    p.plate(10, 11, 180, 174, '#5f8794', 20);
    p.rect(20, 21, 160, 152, navy, 14, 3);
    p.conduit('M62 40H92V68 M62 160H92V132', turquoise, 9);
    p.plate(24, 34, 48, 132, enamel, 14, 3);
    p.rect(32, 44, 32, 112, '#0d3a57', 9, 3);
    p.dot(124, 100, 53, steel, 4);
    p.dot(124, 100, 43, '#17384a', 3);
    for (let i = 0; i < 8; i++) p.at(124, 100, (i * tau) / 8, () => p.stud(48, 0, 3));
  },
  parts(p, _phase, active, tick = 0) {
    fan(p, 124, 100, 39, active ? tick * 0.5 : 0);
  },
  sign: { x: 0.48, y: 1, down: true },
  gauge: { x: 1.2, y: 1.74 },
  lamps: { x: 1.24, y: 0.3 },
};
/** Four living glass columns and two fans as large as a room for one. */
export const oxygenBig: Look = {
  still(p) {
    p.plate(9, 10, 282, 178, '#557e8d', 18, 5);
    p.rect(18, 19, 264, 158, navy, 12, 3);
    p.conduit('M40 28V172 M262 28V172', turquoise, 8);
    for (let i = 0; i < 4; i++) {
      const y = 24 + i * 38;
      p.plate(102, y, 96, 32, enamel, 14, 2);
      p.rect(110, y + 6, 80, 19, '#0f3b2a', 9, 2);
    }
    for (const x of [58, 242]) {
      p.dot(x, 98, 47, steel, 4);
      p.dot(x, 98, 38, '#17384a', 3);
      for (let i = 0; i < 8; i++) p.at(x, 98, (i * tau) / 8, () => p.stud(42, 0, 3));
    }
  },
  parts(p, _phase, active, tick = 0) {
    const t = active ? tick * 0.5 : 0;
    for (const x of [58, 242]) fan(p, x, 98, 34, x < 100 ? t : -t);
  },
  glow(p, _phase, tick) {
    for (let i = 0; i < 4; i++) {
      const y = 30 + i * 38;
      p.rect(111, y + 1, 78, 17, p.ramp(y, 18, '#b6ff8f', leaf, '#2f8f4a'), 8);
      for (let k = 0; k < 4; k++) p.dot(114 + ((tick * 1.6 + k * 21 + i * 9) % 72), y + 9 + 4 * Math.sin(k * 2 + i), 3, '#f1ffe0');
    }
  },
  sign: { x: 1.5, y: 1 },
  gauge: { x: 1.5, y: 1.8 },
  lamps: { x: 1.5, y: 0.14 },
};
function fan(p: Shop, x: number, y: number, r: number, a: number) {
  p.at(x, y, a, () => {
    for (let i = 0; i < 5; i++) p.at(0, 0, (i * tau) / 5, () => p.path(`M4 -4L${r * 0.92} ${-r * 0.42}Q${r * 1.04} 0 ${r * 0.9} ${r * 0.12}L4 5Z`, p.ramp(-r * 0.4, r * 0.6, '#d9f4f4', '#7fb9c6'), 2));
    p.dot(0, 0, r * 0.25, orange, 3);
  });
}

/** Three long beds of plants under lamps, and a bridge that waters them. */
const ROWS = [18, 70, 122];
export const greenhouse: Look = {
  still(p) {
    p.plate(8, 8, 284, 182, '#c5dcd6', 10, 4);
    p.rect(15, 15, 270, 168, '#5b7d74', 7, 3);
    for (const y of ROWS) {
      p.rect(24, y + 3, 252, 46, shadow, 7);
      p.rect(24, y, 252, 46, '#7a5738', 7, 3);
      p.rect(30, y + 6, 240, 34, '#4c3423', 4);
    }
  },
  sign: { x: 2.5, y: 1 },
  gauge: { x: 1.5, y: 1.8 },
  lamps: { x: 1.5, y: 0.13 },
};
/** Plants are as large as the next harvest is close, a little different in each row. */
export function crops(p: Shop, ripe: number, lit: boolean, tick: number) {
  ROWS.forEach((y, row) => {
    const size = 0.35 + 0.65 * ((ripe + row / 3) % 1);
    for (let i = 0; i < 11; i++) {
      const x = 41 + i * 21.8,
        lean = lit ? Math.sin(tick * 0.06 + i + row * 2) * 1.6 : 0;
      for (let k = 0; k < 4; k++)
        p.at(x + lean, y + 23, (k * tau) / 4 + 0.5 + i * 0.4, () => p.path(`M0 0Q${7 * size} ${-9 * size} ${16 * size} 0Q${7 * size} ${9 * size} 0 0Z`, k % 2 ? leaf : '#3f9f4e'));
      if (size > 0.75) p.dot(x + lean, y + 23, 4.4 * size, row === 1 ? '#ffb347' : '#ff6f59', 1);
      else p.dot(x + lean, y + 23, 2.6, '#c9f5a0');
    }
  });
  if (!lit) return;
  for (const y of ROWS) p.rect(28, y + 1, 244, 4, '#ff9df0', 2);
  const x = 26 + 112 * (1 - Math.cos((tick / 90) * Math.PI));
  p.rect(x, 12, 16, 172, '#dfeeee', 4, 3);
  p.rect(x + 4, 18, 8, 160, cobalt, 3);
  for (const y of ROWS) for (const q of [8, 24, 38]) p.dot(x + 22 + ((tick * 2 + q) % 9), y + q, 1.9, ice);
}

/** Marked bays on the floor, as in every storage room. */
export function bays(p: Shop, type: ModuleType) {
  const { w, h } = MODULES[type];
  p.rect(0, 0, w * 100, h * 100, STORE);
  for (const b of baysOf(type)) {
    const [l, t, r, d] = [b.x * 100, b.y * 100, (b.x + b.w) * 100, (b.y + b.h) * 100];
    p.rect(l, t, r - l, d - t, '#42566a', 4);
    p.stroke(`M${l + 2} ${t + 9}V${t + 2}H${l + 9} M${r - 9} ${t + 2}H${r - 2}V${t + 9} M${r - 2} ${d - 9}V${d - 2}H${r - 9} M${l + 9} ${d - 2}H${l + 2}V${d - 9}`, '#8ea4b0', 2.4);
  }
}
/** Racks on both walls, and at the end the lift that serves all their levels. */
const lift = LIFT_SPOTS[0];
export const denseStore: Look = {
  still(p) {
    p.rect(0, 0, 400, 200, STORE);
    for (const y of [4, 128]) {
      p.rect(3, y, 206, 68, '#33495b', 5, 3);
      for (let i = 0; i < 4; i++) p.rect(8 + i * 50, y + 5, 46, 58, '#1e3243', 3);
      for (let i = 0; i <= 4; i++) p.rect(2 + i * 50.5, y - 1, 6, 70, orange, 2, 2);
    }
    p.rect(212, 84, 44, 32, '#61798a', 4);
    for (let i = 0; i < 3; i++) p.path(`M${220 + i * 12} 92L${227 + i * 12} 100L${220 + i * 12} 108`, '#c7d6dc');
    // The shaft: four strong posts, and rails with teeth between them.
    p.rect(lift.x * 100 - 68, 26, 136, 148, navy, 8, 4);
    p.stripe(lift.x * 100 - 60, 30, 120, 9);
    p.stripe(lift.x * 100 - 60, 161, 120, 9);
    for (const x of [-62, 48]) p.grille(lift.x * 100 + x, 46, 14, 108, 1);
    for (const x of [-68, 50]) for (const y of [22, 158]) p.plate(lift.x * 100 + x, y, 18, 20, gold, 3, 3);
    p.plate(375, 60, 20, 80, slate, 4, 2);
  },
  sign: { x: 1, y: 1 },
  gauge: { x: 1, y: 1 },
  lamps: { x: 1, y: 1 },
};
/** The platform comes closer to the eye the higher it is. `up` is the level, from 0. The lights at the wall count the levels. */
export function platform(p: Shop, up: number, busy: boolean, levels: number) {
  const size = 40 * (1 + up * 0.055);
  p.at(lift.x * 100, 100, 0, () => {
    if (up > 0.02) p.rect(-size + up * 2.4, -size + up * 3.4, size * 2, size * 2, '#00000070', 6);
    p.plate(-size, -size, size * 2, size * 2, '#8ea8b5', 6, 3);
    p.rect(-size + 8, -size + 8, size * 2 - 16, size * 2 - 16, '#6d8896', 4);
    p.stroke(`M${-size + 14} ${-size + 14}L${size - 14} ${size - 14}M${size - 14} ${-size + 14}L${-size + 14} ${size - 14}`, '#557080', 4);
    p.rect(-size, -size, size * 2, 6, busy ? gold : steel, 2);
    p.rect(-size, size - 6, size * 2, 6, busy ? gold : steel, 2);
  });
  for (let i = 0; i < levels; i++) p.rect(380, 126 - i * 14, 10, 9, busy && Math.round(up) === i ? gold : '#2b4658', 2);
}

/** Cells along two walls as in every battery room, one with crystals between them. */
function cells(p: Shop, lattice: boolean) {
  p.rect(0, 0, 200, 200, STORE);
  p.rect(9, 80, 182, 40, FLOOR, 5);
  if (lattice) {
    p.path('M100 82L116 100L100 118L84 100Z', '#5a4694', 3);
    p.path('M100 88L110 100L100 112L90 100Z', violet);
  } else p.path('M107 84L88 103H99L95 116L112 97H101Z', '#53697a');
  for (const [y, bus] of [[10, 74], [138, 126]] as const) {
    p.plate(8, y, 184, 52, lattice ? '#4b4684' : slate, 6, 2);
    p.conduit(`M14 ${bus}H186`, lattice ? violet : orange, 4);
  }
  for (const { x, y } of CELL_SPOTS) {
    const [cx, cy] = [x * 100, y * 100];
    p.rect(cx - 15, cy - 23, 30, 46, p.ramp(cy - 23, 46, lattice ? '#5b5596' : '#39536a', '#1b2f42'), 5, 3);
    p.rect(cx - 7, y < 1 ? cy + 21 : cy - 27, 14, 6, lattice ? violet : gold, 2, 2);
    for (let i = 0; i < 3; i++) p.rect(cx - 10, cy - 18 + i * 13, 20, 9, '#0e1d2b', 2);
  }
}

/** Rooms that never move by themselves. What is really in them comes on top. */
export const drawings = {
  cabin,
  cafeteria,
  bathroom,
  recHall,
  smallStorage: (p: Shop) => bays(p, 'smallStorage'),
  largeStorage: (p: Shop) => bays(p, 'largeStorage'),
  smallBattery: (p: Shop) => cells(p, false),
  latticeBattery: (p: Shop) => cells(p, true),
};
/** Rooms with moving parts. */
export const looks = { oxygen: oxygenSmall, bigOxygen: oxygenBig, greenhouse, denseStorage: denseStore };
export const isLiving = (type: ModuleType) => {
  const d = MODULES[type] as ModuleDef;
  return !!(d.berths || d.service || d.air || d.farm);
};
