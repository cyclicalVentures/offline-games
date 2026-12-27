import { Shop, navy, shadow, slate, pale, ivory, gold, orange, ice, STORE, turquoise } from '../../metal';
import { colonyRooms, type ColonyRoom } from './manifest';
import { bathroom, cabin, cafeteria, recHall } from './habitat';

const enamel = '#e8f5f2';
export const fans = { oxygen: [100], bigOxygen: [74, 226] };
// Keep the instrument panel clear of all five LIFT_SPOTS and a carried load.
export const floorMeters = [260, 277, 294, 311, 328];
export const queueLamps = [[218, 34], [235, 34], [218, 52], [235, 52]];

function oxygen(p: Shop, advanced: boolean) {
  const w = advanced ? 300 : 200;
  const blue = advanced ? '#3576ce' : '#31b4d2';
  p.plate(16, 25, w - 32, 119, p.ramp(25, 119, '#5284a1', shadow), 19);
  // The oxygen manifold curves around the two sides, separate from the water feed below.
  for (const sign of [-1, 1]) p.at(sign < 0 ? w : 0, 0, 0, () => {
    p.c.scale(sign, 1);
    p.conduit('M45 140H26Q16 140 16 129V30Q16 15 31 15H70', blue, 11);
    p.plate(11, 49, 17, 48, pale, 6, 2);
    p.rect(14, 54, 11, 35, '#155576', 4, 2);
    p.stroke('M18 60V78', ice, 3);
    for (const y of [43, 97]) p.rect(10, y, 19, 7, gold, 2, 2);
    p.conduit('M23 153H61V126', turquoise, 7);
  });
  for (const x of advanced ? fans.bigOxygen : fans.oxygen) {
    p.at(x, 77, 0, () => {
      p.dot(0, 0, 63, navy, 3);
      p.dot(0, 0, 59, p.ramp(-60, 120, enamel, '#a0cddd', slate));
      for (let i = 0; i < 8; i++) p.at(0, 0, Math.PI * i / 4, () => {
        p.rect(-9, -63, 18, 13, i % 2 ? blue : gold, 3, 2);
        p.stud(0, -57, 3.5);
      });
      // Fixed impeller sits below the animated streamlines.
      p.dot(0, 0, 49, blue, 3);
      p.dot(0, 0, 42, '#113856', 3);
      for (let i = 0; i < 6; i++) p.at(0, 0, Math.PI * i / 3, () => {
        p.path('M-4 -9Q-20 -17 -19 -34Q-4 -44 14 -36Q-6 -29 7 -10Z',
          p.ramp(-40, 32, '#d3f8ff', '#55bfdf', '#2a689b'), 2);
      });
      p.dot(0, 0, 15, pale, 3);
      p.dot(0, 0, 9, blue, 2);
      p.dot(-2, -2, 3, ice);
    });
  }
  if (advanced) {
    // Catalytic cartridge between the two compressors.
    p.plate(131, 12, 38, 123, '#366381', 10);
    p.rect(136, 23, 28, 96, p.ramp(23, 96, '#b6e7ba', '#5fbb92', '#1e7066'), 11, 3);
    p.stroke('M142 38Q139 22 154 29M142 46V88', '#efffc4', 3);
    for (const y of [19, 112]) p.plate(132, y, 36, 11, pale, 3, 1);
    for (let i = 0; i < 5; i++) p.dot(150 + Math.sin(i * 4) * 6, 53 + 11 * i, 4, '#b7f682', 1.5);
  }
  p.plate(15, 135, w - 30, 28, pale, 7, 3);
  p.rect(20, 139, 44, 19, '#153452', 5, 2);
  p.grille(w - 63, 141, 39, 15, 7);
  p.rect(w / 2 - 23, 140, 46, 16, shadow, 4, 2);
  if (advanced) for (const x of [73, 188]) p.stripe(x, 143, 39, 10);
  // Leave the middle of the lower sill for readout()'s own energy gauge.
}

export function rosette(p: Shop, x: number, y: number, size: number, variation: number) {
  p.at(x, y, variation, () => {
    p.c.scale(size, size);
    p.dot(2, 3, 20, '#132b27');
    for (let i = 0; i < 5; i++) p.at(0, 0, i * Math.PI * 0.4, () => {
      p.path('M0 3Q-16 -8 -4 -25Q12 -21 8 -11L0 3', i % 2 ? '#76cb57' : '#49a956', 2.2);
      p.stroke('M0 -3L-2 -18', '#b0e865', 2);
    });
    p.path('M0 6Q-14 3 -10 -10Q-2 -11 0 -3Q3 -13 12 -12Q13 1 0 6Z', '#c3ee64', 2);
    p.dot(1, 5, 3, '#fff39d');
  });
}

function greenhouse(p: Shop) {
  // Two hydroponic rafts run on one irrigation gantry. The roll-out tray is empty.
  p.plate(13, 13, 274, 122, p.ramp(13, 122, '#d6eee0', slate), 13, 5);
  p.rect(23, 20, 254, 107, '#1a4753', 9, 3);
  for (const y of [47, 100]) {
    p.rect(29, y - 23, 242, 47, '#326865', 16, 4);
    for (let j = 0; j < 5; j++) {
      const x = 55 + j * 47;
      p.dot(x, y, 21, '#162f42', 2);
      rosette(p, x, y, 1 - ((j * 41 + y) % 4) * 0.06, j * 19 + y);
    }
  }
  for (const y of [17, 128]) {
    p.rect(24, y - 3, 252, 6, pale, 2, 2);
    for (const x of [29, 271]) p.stud(x, y, 3);
  }
  for (const x of [13, 276]) p.plate(x, 38, 11, 72, gold, 4, 2);
  p.conduit('M35 166V141H88L99 129M258 133V156H220', turquoise, 6);
  p.plate(13, 139, 57, 47, pale, 8);
  p.rect(20, 146, 43, 32, '#103049', 5, 3);
  p.plate(218, 139, 69, 47, pale, 8);
  for (const x of [224, 254]) p.rect(x, 146, 27, 31, '#213a41', 4, 2);
  p.grille(82, 144, 46, 16, 7);
  p.console(143, 138, 61, 23);
}

function storage(p: Shop, n: number, lift = false) {
  p.rect(0, 0, lift ? 400 : n * 50, 200, STORE);
  for (const y of [13, 131]) {
    p.rect(11, y, n * 50 - 22, 56, shadow, 5, 3);
    for (let j = 0; j < n; j++) {
      // The end stanchions sit inside the wall trim. Stacks stay on slotSpots.
      const x = 25 + 50 * j;
      p.rect(Math.max(13, x - 22), y + 3, j === 0 || j === n - 1 ? 34 : 44, 50, '#42546a', 3);
      p.at(x, y + 28, 0, () => {
        p.stroke('M-10 -14H10M-10 14H10', '#8595a1', 4);
        p.stroke('M-9 -7L9 7M9 -7L-9 7', '#2e4157', 4);
      });
    }
    for (const x of [11, n * 50 - 21]) p.plate(x, y, 10, 55, orange, 2, 1);
    p.stripe(17, y === 13 ? 66 : 126, n * 50 - 34, 6);
  }
  if (!lift) return;
  // Five landings on two guide rails. The real lift rider is drawn by crew-art.
  p.plate(208, 14, 177, 145, slate, 13, 5);
  p.rect(239, 22, 122, 129, '#0e2439', 8, 3);
  for (const x of [246, 344]) {
    p.rect(x, 22, 10, 128, pale, 2, 3);
    p.rect(x + 3, 26, 4, 120, '#6a7c90', 2);
  }
  for (let i = 0; i < 5; i++) {
    const y = 32 + i * 25;
    if (i) p.rect(257, y, 86, 9, '#35516b', 2);
    p.rect(364, y - 4, 15, 16, shadow, 3, 2);
  }
  for (const x of floorMeters) p.rect(x, 30, 12, 24, '#35516b', 2);
  for (const [x, y] of queueLamps) p.dot(x, y, 7, shadow, 2);
  p.stripe(260, 17, 80, 8);
  p.stripe(260, 146, 80, 8);
}

function battery(p: Shop, advanced: boolean) {
  const shell = advanced ? '#a387e8' : gold;
  for (const y of [36, 164]) {
    p.rect(11, y - 25, 178, 51, slate, 5, 3);
    for (const x of [28, 64, 100, 136, 172]) {
      p.plate(x - 14, y - 23, 28, 46, shell, 4, 2);
      p.rect(x - 11, y - 20, 22, 40, shadow, 3, 2);
      p.rect(x - 6, y + (y < 100 ? 23 : -30), 12, 7, pale, 2, 2);
    }
  }
  for (const x of [32, 168]) p.at(x, 100, 0, () => {
    p.conduit('M0 -34V34', shell, 8);
    if (advanced) {
      p.path('M-17 0L0 -20L17 0L0 20Z', '#a881f5', 3);
      p.path('M-8 0L0 -12L8 0L0 12Z', ice, 2);
    } else p.path('M-4 -17H10L1 -2H9L-8 18L-4 3H-12Z', ivory, 2);
  });
}

export const colonyDrawings: Record<ColonyRoom, (p: Shop) => void> = {
  cabin, bathroom, cafeteria, recHall,
  oxygen: p => oxygen(p, false),
  bigOxygen: p => oxygen(p, true),
  greenhouse,
  smallStorage: p => storage(p, 4),
  largeStorage: p => storage(p, 8),
  denseStorage: p => storage(p, 4, true),
  smallBattery: p => battery(p, false),
  latticeBattery: p => battery(p, true),
};

// Match the split registration in machinery.ts and workshops.ts. Keep this
// module independent of atlas.ts, which is still loading during registration.
const { oxygen: small, bigOxygen: large, greenhouse: farm, denseStorage: lift, ...drawings } = colonyDrawings;
export { drawings };
export const looks = {
  oxygen: { still: small, sign: { x: 1, y: 0.78 }, lamps: { x: 1, y: 1.66 } },
  bigOxygen: { still: large, sign: { x: 1.5, y: 0.78 }, lamps: { x: 1.5, y: 1.66 } },
  greenhouse: { still: farm, sign: { x: 1.5, y: 0.74 }, lamps: { x: 1.72, y: 1.49 } },
  denseStorage: { still: lift, sign: { x: 3, y: 0.46 }, gauge: { x: 3, y: 1.8 } },
};

/** At map scale a complete compartment may fit under a fingertip. Retain
 * the large masses, using whole bands instead of minifying the bolt heads. */
export function drawColonySilhouette(c: CanvasRenderingContext2D, type: ColonyRoom, s: number) {
  const [w, h, color] = colonyRooms[type];
  c.save();
  c.scale(s, s);
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  if (s >= 3) {
    c.fillStyle = '#233d57';
    switch (type) {
      case 'cabin':
        c.fillRect(0, 0.85, 2, 0.3);
        c.fillRect(1.35, 0, 0.3, 2);
        break;
      case 'cafeteria':
        c.fillRect(0, 0.54, 3, 0.25);
        for (let i = 0; i < 5; i++) c.fillRect(0.22 + i * 0.55, 1, 0.35, 0.5);
        break;
      case 'bathroom':
        c.fillRect(1.16, 0.2, 0.62, 0.6);
        break;
      case 'recHall':
        c.fillRect(6.4, 0, 1.6, 3);
        c.fillRect(0, 3, 8, 1);
        c.fillStyle = orange;
        c.fillRect(4.4, 0, 2, 3);
        c.fillStyle = ivory;
        c.fillRect(2.2, 0, 0.28, 3);
        break;
      case 'oxygen':
      case 'bigOxygen':
        for (const x of fans[type]) {
          c.beginPath();
          c.arc(x / 100, 0.85, 0.46, 0, 2 * Math.PI);
          c.fill();
        }
        break;
      case 'greenhouse':
        c.fillRect(0, 0.8, 3, 0.3);
        c.fillRect(1.3, 0, 0.3, 2);
        break;
      default:
        c.fillRect(0, 0.7, w, 0.6);
        if (type === 'denseStorage') c.fillRect(2.5, 0.25, 1, 1.5);
    }
  }
  c.restore();
}
