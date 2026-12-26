import { BUNK_SPOTS, CELL_SPOTS, MODULES, type ModuleType } from '../shared';
import { BAYS } from './stacks';
import { Shop, FLOOR, HALL, STORE, navy, shadow, slate, pale, ivory, orange, gold, turquoise, ice } from './metal';

const enamel = '#e5eeea',
  steel = '#7794a5',
  cobalt = '#1684af',
  violet = '#b699ff';

// Each cabin is drawn once at its own aspect ratio. Its actual post is left
// clear for the operator. In particular, there is no bot painted on a bunk.
function bridge(p: Shop) {
  p.conduit('M11 93H24V46H85M18 147V163H111', turquoise);
  p.conduit('M185 141H166V169H116', orange);
  // Wraparound pressure window with separate panes and a shaded instrument lip.
  p.path('M46 10H148L190 47V153L148 190H46L62 159H132L156 136V64L132 41H62Z', shadow, 5);
  p.path(
    'M45 9H149L191 46V154L149 191H45L60 162H132L159 137V63L132 38H60Z',
    p.ramp(12, 170, enamel, steel, pale),
    3,
  );
  p.path(
    'M69 15H144L184 50V150L144 185H69L78 169H135L166 140V60L135 31H78Z',
    p.ramp(15, 175, '#065279', '#4ae6fe', '#1083ad', '#10345a'),
    3,
  );
  p.stroke('M148 22L136 34 M183 60L166 66 M183 140L166 134 M148 178L136 166', navy, 4);
  p.stroke('M81 20H139L156 35 M178 76V99 M86 173H131', ice, 3);
  for (const y of [32, 125]) {
    p.plate(12, y, 39, 41, steel, 7);
    p.grille(18, y + 7, 27, 12, 4);
    p.rect(19, y + 26, 21, 6, gold, 2, 2);
  }
  // Twin plotters flank a luminous navigation table.
  p.plate(49, 58, 60, 84, '#7ba6b5', 15);
  p.dot(80, 100, 27, navy, 3);
  p.dot(80, 100, 23, p.ramp(77, 46, '#105173', '#218f9e'));
  p.dot(80, 100, 15, '#123849', 2);
  p.stroke('M59 100H101M80 80V120', '#4dafa9', 1.8);
  p.path('M97 100L72 88L77 100L72 112Z', ice, 1.6);
  p.dot(67, 87, 2.5, gold);
  for (const y of [49, 126]) p.console(102, y, 42, 23);
  p.plate(116, 79, 29, 40, '#e98b42', 8);
  p.rect(111, 85, 10, 29, gold, 3, 2);
  for (const y of [17, 175]) p.stud(54, y);
}
function engine(p: Shop) {
  // Bell opens along local +X. The far end is the exhaust port.
  p.path('M113 27L181 9L194 15V85L181 91L113 73Z', p.ramp(10, 80, slate, '#a6c6d0', slate, '#213854'), 5);
  p.stroke('M126 36L184 25 M126 64L184 75', shadow, 7);
  for (const x of [138, 156, 175]) {
    const y = (177 - x) * 0.25 + 11;
    p.plate(x, y, 9, 100 - 2 * y, x === 175 ? enamel : steel, 3, 1);
  }
  p.rect(185, 17, 10, 66, navy, 3, 2);
  p.rect(188, 23, 5, 54, '#4e9fac', 2);
  p.conduit('M27 35V16H114Q132 16 132 33 M27 66V84H114Q132 84 132 67', orange, 11);
  for (const y of [7, 72]) {
    p.plate(14, y, 70, 19, orange, 6, 2);
    p.grille(25, y + 4, 36, 11, 6);
    p.stud(72, y + 9);
  }
  p.plate(35, 27, 92, 46, p.ramp(27, 46, pale, steel, slate), 10, 2);
  p.cylinder(45, 34, 77, 32, '#49bccc');
  for (const x of [67, 79, 91]) p.rect(x, 33, 7, 34, steel, 2, 2);
  p.plate(9, 29, 32, 41, enamel, 7, 2);
  p.rect(19, 36, 12, 28, '#285679', 3, 2);
  p.rect(22, 40, 6, 20, '#3e9bb5', 2);
}
/** Twin tanks and a turbine feed one bell that is two cells wide. */
function mediumEngine(p: Shop) {
  const lip = 294;
  p.path(`M176 66L268 17L${lip} 13V187L268 183L176 134Z`, p.ramp(13, 174, slate, '#a6c6d0', '#6d8c9c', slate, '#213854'), 5);
  p.stroke('M190 72L272 30 M190 128L272 170', shadow, 8);
  for (const x of [190, 214, 238, 262]) {
    const y = 66 - (x - 176) * 0.51;
    p.plate(x, y, 11, 200 - 2 * y, x === 262 ? enamel : steel, 4, 1);
  }
  p.rect(281, 25, 13, 150, navy, 4, 2);
  p.rect(285, 33, 6, 134, '#4e9fac', 2);
  for (const y of [8, 154]) {
    p.cylinder(16, y, 142, 38, cobalt);
    for (const x of [54, 88, 122]) p.rect(x, y - 1, 9, 40, steel, 2, 2);
    p.stud(166, y + 19, 4);
  }
  p.conduit('M150 27H172Q184 27 184 44V70 M150 173H172Q184 173 184 156V130', orange, 11);
  p.plate(86, 60, 104, 78, p.ramp(60, 78, pale, steel, slate), 12, 3);
  p.cylinder(100, 72, 78, 54, '#49bccc');
  for (const x of [120, 138, 156]) p.rect(x, 70, 8, 58, steel, 2, 2);
  p.conduit('M36 62V84 M36 138V116', turquoise, 8);
  p.plate(10, 66, 72, 66, enamel, 14);
  p.dot(46, 99, 29, navy, 3);
  p.gear(46, 99, 26, gold, 12);
}
/** A burning ring behind armor, four tanks, and a bell as wide as the whole module. */
function largeEngine(p: Shop) {
  const lip = 394;
  p.path(`M220 94L352 20L${lip} 13V287L352 280L220 206Z`, p.ramp(13, 274, slate, '#a6c6d0', '#6d8c9c', '#8fb0bd', slate, '#213854'), 6);
  p.stroke('M238 98L356 34 M238 202L356 266', shadow, 10);
  // Coolant runs along the bell, which small ones do without.
  p.conduit('M232 128L372 92 M232 150H372 M232 172L372 208', violet, 7);
  for (const x of [240, 272, 304, 336, 366]) {
    const y = 94 - (x - 220) * 0.52;
    p.plate(x, y, 13, 300 - 2 * y, x === 366 ? enamel : x === 304 ? orange : steel, 4, 2);
  }
  p.rect(379, 27, 15, 246, navy, 4, 2);
  p.rect(384, 37, 6, 226, '#fa9a5b', 2);
  for (const y of [10, 52, 208, 250]) {
    p.cylinder(20, y, 164, 38, y === 10 || y === 250 ? '#d75f39' : cobalt);
    for (const x of [62, 104, 146]) p.rect(x, y - 1, 9, 40, steel, 2, 2);
  }
  p.conduit('M180 29H204Q222 29 222 48V100 M180 271H204Q222 271 222 252V200', orange, 13);
  p.plate(10, 94, 60, 110, enamel, 10);
  p.stripe(18, 102, 44, 13);
  p.stripe(18, 180, 44, 13);
  p.grille(18, 122, 44, 50, 5);
  p.dot(146, 150, 76, navy, 4);
  p.dot(146, 150, 70, steel);
  for (let i = 0; i < 10; i++)
    p.at(146, 150, (i * Math.PI) / 5, () => {
      p.plate(-14, -76, 28, 26, i % 2 ? enamel : '#51708a', 5, 2);
      p.stud(0, -63, 4);
    });
  p.dot(146, 150, 49, navy, 3);
  p.dot(146, 150, 42, '#995431', 3);
  p.dot(146, 150, 34, p.ramp(116, 68, '#cc4936', '#ff983f', '#fad263'), 3);
  p.dot(146, 150, 17, '#fff1b2', 3);
}
function auger(p: Shop) {
  p.conduit('M22 100V44Q22 24 42 24H97L118 41 M13 118H24V163L35 175H110', orange, 10);
  p.conduit('M13 116H32V150H77 M32 86V55H69', turquoise, 5);
  p.path(
    'M37 36H112L148 72V128L112 164H37L53 134H82V66H53Z',
    p.ramp(32, 140, '#ffd764', orange, '#b04c2b'),
    5,
  );
  for (const y of [26, 147]) {
    p.plate(50, y, 75, 26, gold, 5, 3);
    p.stripe(61, y + 8, 49, 10);
    p.stud(117, y + 12, 3);
  }
  p.plate(85, 61, 47, 78, slate, 7);
  p.cylinder(93, 75, 60, 50, orange);
  p.gear(91, 65, 21, enamel);
  p.gear(89, 133, 16, '#feb856', 8);
  p.plate(119, 53, 20, 94, '#ffb62c', 6, 2);
  p.grille(124, 71, 10, 47, 1);
  // Distinct overlapping steel flights taper to a tungsten tip.
  p.path('M140 55L196 95V105L140 145Z', '#3a5269', 4);
  for (let i = 2; i >= 0; i--) {
    p.at(140 + i * 16, 100, 0, () => {
      const scale = 1 - i * 0.26;
      p.c.scale(scale, scale);
      p.path('M-2 -44L27 -30L9 43L-4 49L9 8Z', p.ramp(-44, 87, enamel, '#a1c5cb', ivory, '#55738a'), 3);
      p.stroke('M0 -40L24 -28L18 -12', '#fff8dc', 4);
    });
  }
  p.console(37, 118, 34, 23, gold);
}
function reactor(p: Shop) {
  p.plate(18, 22, 160, 152, '#324860', 24);
  for (const y of [14, 156]) {
    p.cylinder(39, y, 85, 30, orange);
    p.plate(133, y, 37, 27, enamel, 5);
    p.grille(139, y + 6, 25, 14, 4);
  }
  p.conduit('M99 18H32Q13 18 13 37V63Q13 77 44 77 M16 125V161Q16 181 36 181H86', gold, 10);
  p.conduit('M179 41V57H188V139H166V179', turquoise, 6);
  // Finned copper containment torus with a glass core.
  p.dot(117, 100, 67, navy, 4);
  p.dot(117, 100, 61, steel);
  for (let i = 0; i < 12; i++)
    p.at(117, 100, (i * Math.PI) / 6, () => {
      p.plate(-12, -68, 24, 26, i % 3 ? orange : enamel, 4, 2);
      p.rect(-8, -57, 16, 5, i % 3 ? '#b8541c' : slate, 1);
    });
  p.dot(117, 100, 44, navy, 3);
  p.dot(117, 100, 38, '#995431', 3);
  p.dot(117, 100, 32, p.ramp(68, 64, '#cc4936', '#ff983f', '#fad263'), 3);
  p.dot(117, 100, 22, '#ffe085');
  p.path('M122 76L100 103H114L111 124L134 96H121Z', ivory, 3);
  p.stroke('M103 77Q115 70 129 75', '#fff9d8', 4);
  p.console(15, 86, 36, 25);
}
function quarters(p: Shop) {
  p.rect(9, 14, 282, 172, '#264055', 14, 3);
  p.rect(11, 76, 278, 48, FLOOR, 3);
  for (const y of [80, 117]) p.rect(19, y, 262, 3, '#c2d1c5');
  p.conduit('M14 31V13H286V35 M14 157V187H286V158', '#229bad', 5);
  for (const { x: px, y: py } of BUNK_SPOTS) {
    const x = px * 100,
      y = py * 100;
    p.at(x, y, py < 1 ? 0 : Math.PI, () => {
      p.plate(-23, -26, 46, 56, '#71abae', 10, 2);
      p.rect(-20, -20, 40, 45, '#182f43', 8, 2);
      p.rect(-15, -16, 30, 34, p.ramp(-16, 34, '#133b4c', '#2f6671'), 7);
      p.rect(-12, -23, 24, 5, '#a2f6e3', 3);
      p.rect(-18, 19, 36, 9, enamel, 3, 1.5);
      for (const i of [-21, 15]) p.rect(i, -10, 6, 20, pale, 2, 1);
    });
  }
  p.grille(123, 92, 54, 14, 10);
}
function warehouse(p: Shop) {
  // Bays painted on the floor, one around each slot. The goods come on top, see `stacks.ts`.
  p.rect(0, 0, 300, 200, STORE);
  for (const { x, y, w, h } of BAYS) {
    const [l, t, r, b] = [x * 100, y * 100, (x + w) * 100, (y + h) * 100];
    p.rect(l, t, w * 100, h * 100, '#42566a', 4);
    const q = 9;
    p.stroke(
      `M${l + 2} ${t + q}V${t + 2}H${l + q} M${r - q} ${t + 2}H${r - 2}V${t + q} M${r - 2} ${b - q}V${b - 2}H${r - q} M${l + q} ${b - 2}H${l + 2}V${b - q}`,
      '#8ea4b0',
      2.4,
    );
  }
}
function accumulator(p: Shop) {
  // Racks of cells along two walls and a free way through the middle. How full each one is comes on top, see `cells.ts`.
  p.rect(0, 0, 200, 200, STORE);
  p.rect(9, 80, 182, 40, FLOOR, 5);
  p.path('M107 84L88 103H99L95 116L112 97H101Z', '#53697a');
  for (const [y, bus] of [[10, 74], [138, 126]] as const) {
    p.plate(8, y, 184, 52, slate, 6, 2);
    p.conduit(`M14 ${bus}H186`, orange, 4);
  }
  for (const { x, y } of CELL_SPOTS) {
    const [cx, cy] = [x * 100, y * 100];
    p.rect(cx - 15, cy - 23, 30, 46, p.ramp(cy - 23, 46, '#39536a', '#1b2f42'), 5, 3);
    p.rect(cx - 7, y < 1 ? cy + 21 : cy - 27, 14, 6, gold, 2, 2);
    for (let i = 0; i < 3; i++) p.rect(cx - 10, cy - 18 + i * 13, 20, 9, '#0e1d2b', 2);
  }
}
/**
 * A storage or battery room of somebody else. The same closed covers and the same
 * mark on every one of them, whatever is inside, so that it looks neither full nor empty.
 */
function covered(p: Shop, w: number) {
  p.rect(0, 0, w, 200, STORE);
  for (const y of [12, 106]) {
    p.plate(12, y, w - 24, 82, '#4b6072', 6, 2);
    for (let x = 24; x < w - 30; x += 21) p.rect(x, y + 9, 13, 64, '#3f5365', 3);
  }
  p.dot(w / 2, 100, 31, '#22374a', 4);
  p.stroke(`M${w / 2 - 11} 90Q${w / 2 - 10} 79 ${w / 2} 79Q${w / 2 + 12} 80 ${w / 2 + 11} 91Q${w / 2 + 9} 99 ${w / 2} 101V107`, '#a9bcc6', 7);
  p.dot(w / 2, 119, 4.5, '#a9bcc6');
}
function airlock(p: Shop) {
  p.plate(9, 13, 79, 74, steel, 12);
  p.rect(17, 18, 65, 64, shadow, 9, 4);
  for (const y of [21, 53]) {
    p.plate(22, y, 54, 25, enamel, 4, 1);
    p.stripe(26, y + 7, 43, 10);
  }
  for (const x of [10, 79]) p.rect(x, 38, 9, 24, turquoise, 2, 3);
  p.stroke('M89 35L96 50L89 65', gold, 4);
}
function plating(p: Shop, angled: boolean) {
  p.rect(0, 0, 100, 100, slate);
  p.path('M0 20L18 0H100V78L76 100H0Z', p.ramp(0, 100, '#ffffeb', '#bccfd0', '#8798ab'), 3);
  p.stroke('M2 22L20 4H98', ivory, 5);
  p.stroke('M6 77H66L95 50', '#435c71', 4);
  if (angled) {
    p.path('M0 10L90 100H63L0 37Z', orange, 2);
    p.stroke('M8 25L73 90', gold, 5);
  } else {
    p.rect(0, 32, 100, 29, navy);
    p.rect(0, 36, 100, 21, orange);
    p.rect(0, 37, 100, 5, gold);
  }
  for (const x of [17, 78]) p.stud(x, 68);
}

// Fabrication tiers have different production lines: furnace, assembly belts,
// and a precision cell with paired articulated heads.
function factory(p: Shop, tier: number) {
  const w = tier === 1 ? 200 : 300,
    h = tier === 3 ? 300 : 200;
  const accent = tier === 1 ? orange : tier === 2 ? turquoise : violet;
  p.plate(13, 14, w - 26, h - 31, '#36516a', 13);
  p.rect(25, 26, w - 50, h - 55, navy, 12, 2);
  p.conduit(`M35 ${h - 16}H21V36L39 14H${w - 40}Q${w - 17} 14 ${w - 17} 39V${h - 27}`, accent, 9);
  if (tier === 1) {
    p.plate(58, 17, 85, 82, p.ramp(17, 80, '#ffc664', '#d45330'), 12);
    p.rect(67, 27, 66, 62, navy, 8);
    p.rect(73, 32, 54, 50, p.ramp(32, 50, '#723952', '#fa6d26'), 7);
    for (const x of [82, 100, 118]) p.rect(x - 3, 37, 6, 37, '#ffcd57', 2);
    for (const x of [38, 160]) p.gear(x, 77, 21, pale);
    p.plate(43, 119, 113, 25, orange, 5);
    p.stripe(53, 126, 94, 10);
    p.console(22, 147, 44, 24);
    p.grille(133, 150, 41, 20, 5);
  } else if (tier === 2) {
    for (const x of [37, 171]) {
      p.plate(x, 22, 91, 67, steel);
      p.gear(x + 26, 49, 23, pale);
      p.gear(x + 61, 62, 19, gold, 8);
      p.grille(x + 56, 30, 26, 10, 4);
    }
    p.plate(126, 23, 46, 140, '#197c91', 6);
    p.rect(134, 32, 30, 110, navy, 4);
    for (let j = 36; j <= 132; j += 11) p.rect(137, j, 24, 6, pale, 2);
    p.console(127, 144, 47, 26);
    for (const x of [36, 199]) p.rect(x, 127, 61, 9, accent, 3);
  } else {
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
        p.gear(44, 100, 24, orange);
        p.dot(87, 60, 16, pale, 3);
        p.stud(87, 60, 7);
        p.path('M98 103L125 89L136 126L119 130Z', pale, 4);
        p.stripe(30, 196, 47, 10);
      });
    p.plate(92, 201, 116, 64, steel);
    p.console(105, 215, 52, 34, violet);
    p.gear(181, 231, 19, gold);
    p.grille(104, 252, 88, 12, 10);
  }
  p.plate(19, h / 2 - 16, w - 38, 37, '#618696', 5);
  p.rect(25, h / 2 - 11, w - 50, 27, navy, 5);
  for (let i = 29; i < w - 29; i += 14) p.rect(i, h / 2 - 9, 9, 21, slate, 3);
  for (let i = 0; i < tier; i++) p.rect(25 + i * 14, 19, 9, 12, accent, 2, 2);
}
/** `sealed`: a room of somebody else, where nobody can see what is inside. */
type Layer = 'complete' | 'mount' | 'turret' | 'sealed';
function weapon(p: Shop, laser: boolean, layer: Layer = 'complete') {
  if (layer !== 'turret') {
    p.plate(9, 11, 114, 76, '#7b8c99', 14);
    p.rect(19, 17, 96, 66, shadow, 10);
    p.dot(100, 50, 40, '#485b78', 4);
    p.dot(100, 50, 31, navy);
    if (!laser) for (const y of [13, 70]) p.cylinder(25, y, 44, 17, gold);
  }
  if (layer === 'mount') return;
  if (laser) {
    for (const y of [20, 64]) p.plate(93, y, 94, 15, enamel, 4, 2);
    p.cylinder(77, 35, 90, 30, '#7ef9ff');
    for (const x of [104, 121, 138]) p.rect(x, 31, 7, 38, cobalt, 3, 2);
    p.dot(170, 50, 16, ice, 4);
  } else {
    p.rect(106, 30, 75, 40, navy, 6);
    p.cylinder(113, 36, 80, 28, steel);
    p.plate(170, 28, 21, 44, '#ee6b43', 3);
    p.grille(175, 38, 11, 26, 1);
    p.plate(73, 17, 63, 64, '#d75f39', 14);
    p.grille(81, 31, 48, 16, 6);
    p.stripe(82, 56, 44, 10);
  }
}
// Two bots work at the back. The middle of the ring is the middle of the module,
// so the barrel turns inside its own floor just like the light one.
function heavyWeapon(p: Shop, laser: boolean, layer: Layer = 'complete') {
  if (layer !== 'turret') {
    p.plate(9, 11, 214, 174, '#7b8c99', 22);
    p.rect(20, 20, 192, 156, shadow, 15);
    p.dot(150, 100, 82, '#485b78', 5);
    p.dot(150, 100, 68, navy, 3);
    for (let i = 0; i < 12; i++) p.at(150, 100, (i * Math.PI) / 6, () => p.stud(75, 0, 4));
    if (laser)
      for (const y of [70, 89, 108]) {
        p.rect(20, y, 58, 15, cobalt, 4, 3);
        p.rect(26, y + 4, 40, 4, ice, 2);
      }
    else for (const y of [72, 103]) p.cylinder(16, y, 66, 25, gold);
  }
  if (layer === 'mount') return;
  if (laser) {
    p.plate(92, 48, 76, 104, slate, 16);
    for (const y of [40, 138]) p.plate(120, y, 168, 22, enamel, 6, 3);
    p.cylinder(108, 72, 154, 56, '#7ef9ff');
    for (const x of [136, 164, 192, 220]) p.rect(x, 65, 11, 70, cobalt, 4, 3);
    p.dot(258, 100, 29, ice, 5);
    p.dot(258, 100, 14, '#f4ffff', 2);
  } else {
    for (const y of [47, 137]) p.cylinder(168, y, 74, 16, gold);
    p.rect(160, 62, 116, 76, navy, 9);
    p.cylinder(170, 71, 112, 58, steel);
    p.plate(250, 55, 40, 88, '#ee6b43', 5);
    p.grille(257, 70, 26, 58, 2);
    p.path('M96 62L118 40H188L210 66V134L188 160H118L96 138Z', '#d75f39', 5);
    p.path('M108 66L123 51H183L196 66Z', '#f39a6f');
    p.grille(116, 76, 74, 26, 8);
    p.stripe(116, 119, 74, 15);
  }
}
function bigShield(p: Shop) {
  p.plate(8, 9, 184, 176, '#51708a', 26);
  for (const x of [12, 152])
    for (const y of [13, 147]) {
      p.plate(x, y, 36, 36, enamel, 7, 3);
      p.dot(x + 18, y + 18, 10, '#206192', 3);
      p.dot(x + 18, y + 18, 5, ice);
    }
  p.dot(100, 100, 78, '#324d6b', 5);
  p.dot(100, 100, 66, navy, 3);
  p.path('M114 42L164 68V132L114 158L76 138V62Z', cobalt, 5);
  p.path('M114 54L152 75V125L114 145L88 130V70Z', ice, 3);
  p.dot(120, 100, 27, '#206192', 4);
  p.dot(120, 100, 12, '#dfffff', 3);
}
function instrument(p: Shop, type: 'radar' | 'shield' | 'interceptor') {
  p.dot(50, 50, 43, '#324d6b', 4);
  p.dot(50, 50, 33, navy, 4);
  if (type === 'radar') {
    p.path('M14 31L73 88Q3 99 14 31Z', p.ramp(31, 56, enamel, steel), 4);
    p.stroke('M30 47L71 26L59 70M42 60L70 26', pale, 4);
    p.dot(71, 26, 7, orange, 3);
    p.stroke('M71 12Q87 12 87 28', ice, 4);
  } else if (type === 'shield') {
    p.path('M50 6L88 25V70L50 94L12 70V25Z', cobalt, 4);
    p.path('M50 14L79 31V65L50 84L21 65V31Z', ice, 2);
    p.dot(50, 50, 27, '#206192', 3);
    for (const x of [10, 80]) p.rect(x, 38, 10, 25, enamel, 3, 2);
  } else {
    for (const y of [18, 66]) {
      p.plate(26, y, 69, 16, enamel, 4, 1);
      p.rect(77, y - 2, 13, 20, '#ff7950', 3, 3);
    }
    p.plate(11, 23, 30, 54, '#d6653d');
  }
}
function project(p: Shop, type: 'warpCore' | 'manifold' | 'warpGnc') {
  const w = type === 'manifold' ? 400 : 300,
    h = type === 'warpCore' ? 300 : 200;
  p.plate(11, 12, w - 22, h - 28, '#363d5b', 22);
  p.rect(24, 25, w - 48, h - 50, navy, 14, 3);
  for (let i = 0; i < 2; i++)
    p.at(i * w, i * h, i * Math.PI, () => {
      p.conduit('M20 112V41L41 18H164', turquoise, 10);
      p.conduit('M31 90V51L55 30H111', violet, 6);
      p.gear(48, 46, 18, pale);
    });
  if (type === 'warpCore') {
    p.dot(150, 150, 122, slate, 6);
    p.dot(150, 150, 99, navy, 7);
    for (let i = 0; i < 8; i++)
      p.at(150, 150, (i * Math.PI) / 4, () => {
        p.plate(-23, -122, 46, 62, i % 2 ? steel : enamel, 7);
        p.grille(-15, -106, 30, 19, 4);
        p.rect(-13, -80, 26, 10, violet, 3, 2);
      });
    p.dot(150, 150, 67, '#5638a1', 4);
    p.dot(150, 150, 52, '#142c52', 6);
    p.path('M150 100L192 148L150 199L108 148Z', p.ramp(100, 100, ice, violet, '#fc8ce2'), 4);
    p.dot(150, 150, 26, '#413c8a', 4);
    p.dot(150, 150, 14, ice, 3);
    p.console(20, 178, 52, 24);
    p.console(228, 178, 52, 24);
  } else if (type === 'manifold') {
    for (const y of [49, 96]) {
      p.cylinder(51, y, 298, 46, '#9071d4');
      for (let i = 0; i < 8; i++) p.rect(107 + i * 24, y - 4, 12, 54, steel, 3, 3);
    }
    for (const x of [62, 291]) p.plate(x, 31, 47, 108, enamel, 9);
    p.gear(200, 96, 52, violet, 14);
    p.dot(200, 96, 29, ice, 4);
    p.dot(200, 96, 19, '#39619c');
    p.stripe(149, 157, 102, 11);
  } else {
    p.dot(150, 98, 84, '#486791', 4);
    p.dot(150, 98, 70, '#282951', 4);
    for (let i = 0; i < 12; i++)
      p.at(150, 98, (i * Math.PI) / 6, () => p.rect(-4, -79, 8, 17, i % 3 ? violet : orange, 2));
    p.path('M150 42L200 143L150 117L100 143Z', ice, 4);
    p.stroke('M150 67V109', '#584bb9', 8);
    for (const x of [22, 233]) p.console(x, 84, 45, 37, violet);
  }
}

const drawings: Record<ModuleType, (p: Shop) => void> = {
  command: bridge,
  reactor,
  bigReactor: (p) => p.at(0, 0, 0, () => (p.c.scale(1.5, 1.5), reactor(p))),
  drill: auger,
  bigDrill: (p) => p.at(0, 0, 0, () => (p.c.scale(1.5, 1.5), auger(p))),
  thruster: engine,
  mediumThruster: mediumEngine,
  largeThruster: largeEngine,
  airlock,
  quarters,
  storage: warehouse,
  batteryRoom: accumulator,
  corridor(p) {
    p.rect(0, 0, 100, 100, HALL);
    p.rect(32, 42, 36, 17, '#a3bac4', 3);
    p.rect(32, 40, 36, 17, '#4d687c', 3);
    for (let x = 36; x < 66; x += 5) p.rect(x, 43, 2, 11, '#859fab', 1);
  },
  plating: (p) => plating(p, false),
  wedge: (p) => plating(p, true),
  fab1: (p) => factory(p, 1),
  fab2: (p) => factory(p, 2),
  fab3: (p) => factory(p, 3),
  cannon: (p) => weapon(p, false),
  heavyCannon: (p) => heavyWeapon(p, false),
  beam: (p) => weapon(p, true),
  heavyBeam: (p) => heavyWeapon(p, true),
  radar: (p) => instrument(p, 'radar'),
  shield: (p) => instrument(p, 'shield'),
  heavyShield: bigShield,
  interceptor: (p) => instrument(p, 'interceptor'),
  warpCore: (p) => project(p, 'warpCore'),
  manifold: (p) => project(p, 'manifold'),
  warpGnc: (p) => project(p, 'warpGnc'),
};

// Downsample in powers of two. This keeps bolts and trim from flickering when
// a ship turns and avoids rasterizing the piping on every WebKit frame.
const stamps = new Map<string, HTMLCanvasElement>();
export function stamp(t: ModuleType, px = 128, layer: Layer = 'complete'): HTMLCanvasElement {
  const size = px > 64 ? 128 : px > 32 ? 64 : px > 16 ? 32 : 16;
  const key = t + size + layer;
  const hit = stamps.get(key);
  if (hit) return hit;
  const { w, h } = MODULES[t];
  const img = document.createElement('canvas');
  img.width = w * size;
  img.height = h * size;
  const c = img.getContext('2d')!;
  if (size < 128) {
    c.imageSmoothingQuality = 'high';
    c.drawImage(stamp(t, size * 2, layer), 0, 0, img.width, img.height);
  } else {
    c.scale(size / 100, size / 100);
    const p = new Shop(c);
    if (layer === 'sealed') covered(p, w * 100);
    else if (layer === 'complete') drawings[t](p);
    else (MODULES[t].size === 'Heavy' ? heavyWeapon : weapon)(p, MODULES[t].weapon!.kind === 'beam', layer);
  }
  stamps.set(key, img);
  return img;
}
