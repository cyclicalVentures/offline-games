/** Both drills and the power core, straight from above, 100 units a cell. */
import { Shop, gold, ivory, navy, orange, pale, shadow, slate, turquoise } from './metal';
import type { Look, Spot } from './workshops';

const enamel = '#e5eeea',
  steel = '#7794a5',
  white = '#ffffe6';
const tau = Math.PI * 2;

/** A place for one bot to work at, which can be counted from far away while nobody stands on it. */
function workplace(p: Shop, spot: Spot) {
  const x = spot.x * 100,
    y = spot.y * 100;
  p.rect(x - 28, y - 26, 56, 56, shadow, 14);
  p.rect(x - 28, y - 28, 56, 56, ivory, 14, 4);
  p.rect(x - 20, y - 20, 40, 40, '#2b4a5f', 9);
}

/** The auger points out of the front. The crew stands behind it, one on each side. */
export const drillPosts: Spot[] = [
  { x: 0.36, y: 0.4 },
  { x: 0.36, y: 1.6 },
];
function flights(p: Shop, turn: number) {
  p.path('M136 50L196 95V105L136 150Z', '#3a5269', 4);
  for (let i = 2; i >= 0; i--)
    p.at(138 + i * 17, 100, 0, () => {
      const scale = 1 - i * 0.26;
      p.c.scale(scale, scale);
      p.path('M-2 -46L27 -30L9 43L-4 49L9 8Z', p.ramp(-44, 87, enamel, '#a1c5cb', ivory, '#55738a'), 3);
    });
  // The edge of the screw runs down the cone as it turns.
  const c = p.c;
  c.save();
  c.beginPath();
  c.moveTo(138, 54);
  c.lineTo(194, 96);
  c.lineTo(194, 104);
  c.lineTo(138, 146);
  c.clip();
  for (let i = -1; i < 4; i++) {
    const x = 138 + (i + turn) * 17;
    p.stroke(`M${x + 8} 48L${x - 4} 152`, white, 5);
  }
  c.restore();
}
export const drill: Look = {
  still(p) {
    p.conduit('M24 78V122', turquoise, 7);
    p.conduit('M44 86H66 M44 114H66', orange, 9);
    p.at(0, 5, 0, () => p.path('M58 78L78 30H116L148 62V138L116 170H78L58 122Z', shadow, 5));
    p.path('M58 78L78 30H116L148 62V138L116 170H78L58 122Z', p.ramp(30, 140, '#ffd764', orange, '#b04c2b'), 5);
    for (const y of [18, 156]) {
      p.plate(78, y, 50, 24, gold, 5, 3);
      p.stripe(84, y + 7, 38, 9);
    }
    p.plate(74, 64, 56, 72, slate, 7);
    for (const spot of drillPosts) workplace(p, spot);
  },
  parts(p, phase) {
    p.at(94, 82, phase * tau, () => p.gear(0, 0, 20, enamel));
    p.at(94, 122, -phase * tau * 1.25, () => p.gear(0, 0, 16, '#feb856', 8));
    p.plate(120, 52, 20, 96, '#ffb62c', 6, 2);
    flights(p, (phase * 6) % 1);
  },
  sign: { x: 1.24, y: 1, down: true },
  gauge: { x: 1.27, y: 1.88 },
  lamps: { x: 1, y: 0.52 },
};

/** A drum with teeth across the whole front, on a long boom. Two work on each side of the boom. */
export const bigDrillPosts: Spot[] = [
  { x: 0.4, y: 0.42 },
  { x: 1.36, y: 0.42 },
  { x: 0.4, y: 2.58 },
  { x: 1.36, y: 2.58 },
];
const drum = { x: 248, r: 34 };
/** Seven rings of teeth, each a little behind the one before it, seen from above as the drum rolls. */
function roll(p: Shop, turn: number) {
  p.at(drum.x, 0, 0, () => {
    const g = p.c.createLinearGradient(-drum.r, 0, drum.r, 0);
    g.addColorStop(0, '#1b2e41');
    g.addColorStop(0.45, '#64808f');
    g.addColorStop(1, '#1b2e41');
    p.rect(-drum.r, 16, drum.r * 2, 268, g, 10, 4);
  });
  for (let row = 0; row < 7; row++)
    for (let k = 0; k < 5; k++) {
      const a = ((((k + turn) / 5 + row * 0.066) % 1) - 0.5) * tau;
      const up = Math.cos(a),
        x = drum.x + Math.sin(a) * drum.r,
        y = 36 + row * 38;
      // Under the drum, or behind the fork.
      if (up < -0.1 || (up < 0.25 && a < 0)) continue;
      // Each points the way the drum turns, and those in front stick out of it.
      const tip = x + 4 + 11 * Math.cos(a - 0.7);
      p.path(`M${x - 11 * up - 2} ${y - 11}L${tip} ${y - 5}V${y + 5}L${x - 11 * up - 2} ${y + 11}Z`, row % 2 ? gold : enamel, 3);
    }
}
export const bigDrill: Look = {
  still(p) {
    // The boom, thin enough to leave the floor free on both sides.
    p.plate(14, 96, 78, 108, slate, 12, 6);
    p.grille(24, 108, 26, 82, 3);
    p.conduit('M58 112V188', turquoise, 7);
    for (const y of [88, 186]) p.cylinder(78, y, 134, 26, steel);
    p.path('M74 118H176L206 100V200L176 182H74Z', p.ramp(100, 100, '#ffd764', orange, '#b04c2b'), 5);
    p.stripe(88, 143, 74, 14);
    // The fork that holds the drum at both ends.
    p.path('M184 12H262V30H214V270H262V288H184Z', '#ffb62c', 5);
    for (const y of [60, 100, 200, 240]) p.stud(199, y, 5);
    for (const spot of bigDrillPosts) workplace(p, spot);
  },
  parts(p, phase) {
    p.at(74, 150, phase * tau, () => p.gear(0, 0, 25, enamel));
    roll(p, (phase * 5) % 1);
  },
  sign: { x: 1.26, y: 1.5 },
  gauge: { x: 1.3, y: 1.01 },
  lamps: { x: 1.3, y: 1.99 },
};

/** Four hot chambers behind one wall, with a cold cross between them. Not round like a reactor or a warp core. */
const cells = [
  [96, 22],
  [198, 22],
  [96, 162],
  [198, 162],
] as const;
export const bigReactor: Look = {
  still(p) {
    p.plate(80, 9, 210, 276, '#3a2f35', 14, 5);
    p.rect(87, 16, 196, 262, navy, 10, 2);
    for (const [x, y] of cells) {
      p.plate(x, y, 84, 112, p.ramp(y, 112, '#ffc664', '#d45330'), 11, 4);
      p.rect(x + 9, y + 10, 66, 90, '#2a1712', 7, 4);
      for (let i = 0; i < 4; i++) p.rect(x + 15 + i * 15, y + 17, 8, 76, '#5a2e1f', 3);
    }
    p.conduit('M189 24V272 M92 148H284', pale, 9);
    p.dot(189, 148, 33, enamel, 5);
    p.dot(189, 148, 24, '#7d4022', 3);
    p.path('M194 128L176 151H187L184 169L203 144H191Z', ivory, 3);
    // The left side is free to walk. Bots work at the desk and fetch energy from the rack.
    p.conduit('M84 226H66', gold, 12);
    p.rect(12, 190, 56, 82, shadow, 8, 3);
    for (let i = 0; i < 3; i++) p.cylinder(17, 197 + i * 25, 46, 19, gold);
    p.console(14, 128, 56, 36, orange);
  },
  glow(p, _phase, tick) {
    for (const [n, [x, y]] of cells.entries()) {
      p.rect(x + 11, y + 12, 62, 86, p.ramp(y + 12, 86, '#e2472c', orange, gold), 6);
      for (let i = 0; i < 3; i++) p.rect(x + 18 + i * 18, y + 20, 12, 70, '#fff0b0', 5);
      // The heat goes round from chamber to chamber.
      const at = (tick * 2.4 + n * 24) % 84;
      p.rect(x + 12, y + 10 + at, 60, Math.min(10, 100 - at - 10), white, 4);
    }
    const run = (tick * 3) % 100;
    p.rect(184, 30 + run * 0.8, 10, 12, '#6ff3ff', 3);
    p.rect(184, 258 - run * 0.8, 10, 12, '#6ff3ff', 3);
  },
  sign: { x: 1.89, y: 1.48 },
};
