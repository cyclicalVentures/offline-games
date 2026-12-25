/** Synthetic display data for interaction tests. No ticking, economy, orders or match state. */
import { type Placement } from './draft';
import { type Print } from './chart';
const goods =
  'Iron Copper Silica Ice Carbon Stellium Steel Wire Coolant Polymer Wafer Controls Truss Motor Exchanger Battery Radar Core Navigation'.split(
    ' ',
  );
const prices = [6, 8, 8, 4, 6, 30, 10, 6, 4, 9, 10, 27, 27, 40, 52, 29, 88, 320, 408];
export const instruments = goods.map((label, i) => {
  const p = prices[i];
  return {
    label,
    id: label,
    icon: i,
    stock: [8, 3, 0, 4, 6, 0, 3, 2][i] ?? 0,
    locked: i === 0 ? 2 : 0,
    bids: [0, 1, 2, 3, 4]
      .filter((j) => p > j + 1)
      .map((j): [number, number] => [p - j - 1, 3 + ((i * 5 + j * 7) % 16)]),
    asks: i === 17 ? [] : [0, 1, 2, 3, 4].map((j): [number, number] => [p + j, 20 - j * 2]),
    tape: Array.from({ length: 48 }, (_, j): Print => [
      j * 9,
      p + Math.round(Math.sin((j + i) * 0.85) + Math.cos(j * 0.33 + i)),
      1 + ((j * 3 + i) % 11),
    ]),
  };
});
export const parts = [
  ['Frame', 'Corridor', 'walkway', 'Steel 1'],
  ['Frame', 'Armor', 'armor', 'Steel 2'],
  ['Frame', 'Airlock', 'lock', 'Steel 2,Motor 1'],
  ['Core', 'Bridge', 'cabin', 'Steel 2,Controls 1'],
  ['Core', 'Robotics bay', 'bay', 'Steel 4,Polymer 2,Motor 2,Controls 2,Battery 2'],
  ['Core', 'Reactor', 'reactor', 'Steel 3,Wire 2'],
  ['Core', 'Thruster', 'engine', 'Steel 1,Motor 1'],
  ['Core', 'Capacitor', 'capacitor', 'Wire 1,Battery 1'],
  ['Core', 'Radar', 'radar', 'Radar 1'],
  ['Industry', 'Miner', 'drill', 'Steel 3,Motor 2'],
  ['Industry', 'Cargo hold', 'hold', 'Steel 2'],
  ['Industry', 'Metalworks', 'factory', 'Steel 2,Motor 1,Controls 1'],
  ['Industry', 'Chemicals', 'chemical', 'Steel 2,Polymer 1,Controls 1'],
  ['Industry', 'Electronics', 'circuits', 'Steel 2,Wire 1,Controls 1'],
  ['Industry', 'Mechanical works', 'gear', 'Steel 3,Polymer 2,Controls 2'],
  ['Industry', 'Advanced electronics', 'circuits', 'Steel 2,Wire 2,Wafer 2,Controls 2'],
  ['Industry', 'Systems', 'core', 'Truss 2,Controls 2,Exchanger 1'],
  ['Defense', 'Light cannon', 'cannon', 'Steel 2'],
  ['Defense', 'Heavy cannon', 'cannon', 'Steel 4'],
  ['Defense', 'Light beam', 'beam', 'Steel 2,Wire 1'],
  ['Defense', 'Heavy beam', 'beam', 'Steel 4,Wire 2'],
  ['Defense', 'Interceptor', 'cannon', 'Steel 2,Controls 1'],
  ['Defense', 'Light shield', 'shield', 'Wire 2'],
  ['Defense', 'Heavy shield', 'shield', 'Wire 4'],
  ['Project', 'Warp Energy Core', 'core', 'Core 3,Exchanger 2,Battery 2,Controls 2'],
  ['Project', 'Hyperspace Manifold', 'manifold', 'Truss 6,Core 1,Exchanger 2,Motor 3'],
  ['Project', 'Warp GNC', 'gnc', 'Navigation 3,Radar 2,Controls 2,Battery 2'],
].map(([group, label, glyph, bom]) => ({
  group,
  label,
  glyph,
  id: label,
  w: ['cabin', 'bay', 'hold', 'core', 'manifold', 'gnc'].includes(glyph) ? 2 : 1,
  h: 1,
  bill: Object.fromEntries(
    bom.split(',').map((s) => {
      const [k, v] = s.split(' ');
      return [k, Number(v)];
    }),
  ) as Record<string, number>,
}));
function row(part: string, x: number, y: number): Placement {
  const { w, h, glyph } = parts.find((m) => m.id === part)!;
  return { x, y, part, glyph, w, h, turn: 0 };
}
const starter = [
  row('Miner', 0, 1),
  row('Bridge', 1, 0),
  row('Thruster', 3, 0),
  row('Reactor', 4, 0),
  ...[1, 2, 3, 4].map((x) => row('Corridor', x, 1)),
  row('Airlock', 5, 1),
  row('Robotics bay', 1, 2),
  row('Cargo hold', 3, 2),
];
export const ships = [
  {
    key: 'Kestrel',
    x: 275,
    y: 188,
    angle: -0.28,
    blocks: starter,
    hold: { Iron: 8, Steel: 6, Motor: 1, Controls: 3, Polymer: 1, Wire: 1 } as Record<string, number>,
    cap: 24,
  },
  {
    key: 'Piper',
    x: 475,
    y: 250,
    angle: 0.4,
    blocks: [...starter, row('Armor', 0, 2), row('Armor', 0, 0)],
    hold: {} as Record<string, number>,
    cap: 24,
  },
];
export const sites = [
  [108, 135, 0],
  [208, 64, 1],
  [407, 85, 3],
  [640, 220, 2],
  [350, 275, 4],
  [750, 57, 5],
  [153, 262, 0],
].map(([x, y, index], i) => ({ x, y, index, key: 'a' + i, label: goods[index], qty: 18 + i * 3 }));
export const station = { x: 580, y: 99 };
export const sample = {
  ships,
  parts,
  sites,
  station,
  instruments,
  cash: 350,
  escrow: 20,
  cap: 180,
  incoming: 2,
  companies: ['Kestrel Works', 'Solar Forge', 'Deepfield', 'Arc Freight'],
  stages: [0, 1, 2, 1],
  orders: ['Buy · 2 Steel at 10 · Open', 'Sell · 2 Iron at 8 · Waiting for trigger'],
  news: ['Funded demand · 24 Steel at 18 credits'],
};

/** Static inspection examples. The deck renderer receives poses, it never assigns work. */
export const bayExample = {
  generated: 8,
  delivered: 5,
  demand: 6,
  buffers: new Map([
    ['cabin', [3, 4, 1, 1]],
    ['engine', [1, 4, 0, 2]],
    ['drill', [0, 3, 1, 3]],
    ['lock', [2, 2, 0, 1]],
  ]),
  crew: [
    { x: 1.4, y: 1.48, dx: 1.8, dy: 0, task: '2 Iron · Miner to hold' },
    { x: 4.48, y: 1.52, dx: -1.1, dy: 0, task: '1 charge · Reactor to thruster' },
    { x: 2.05, y: 1.7, dx: 0, dy: 0, task: 'Waiting for a pickup' },
    { x: 3.65, y: 1.28, dx: 0, dy: 0, task: 'Idle' },
  ],
};
/** v0.6 §7 candidate batches shown on a read-only reference sheet. */
export const batches: Record<string, [string, number, number, Record<string, number>]> = {
  Steel: ['Metalworks', 3, 6, { Iron: 3, Carbon: 1 }],
  Wire: ['Metalworks', 4, 5, { Copper: 2 }],
  Coolant: ['Chemicals', 3, 6, { Ice: 2 }],
  Polymer: ['Chemicals', 3, 8, { Carbon: 2, Silica: 1 }],
  Wafer: ['Electronics', 3, 9, { Silica: 2, Carbon: 1 }],
  Controls: ['Electronics', 2, 12, { Wire: 2, Wafer: 2, Polymer: 1 }],
  Truss: ['Mechanical works', 2, 12, { Steel: 3, Polymer: 1 }],
  Motor: ['Mechanical works', 2, 15, { Steel: 2, Wire: 2, Controls: 1 }],
  Exchanger: ['Mechanical works', 2, 16, { Steel: 3, Coolant: 2, Motor: 1 }],
  Battery: ['Advanced electronics', 2, 18, { Wire: 2, Polymer: 2, Wafer: 1, Coolant: 1 }],
  Radar: ['Advanced electronics', 2, 20, { Wire: 2, Wafer: 3, Controls: 2, Motor: 1 }],
  Core: ['Systems', 1, 30, { Steel: 3, Controls: 2, Exchanger: 2, Battery: 1, Stellium: 1 }],
  Navigation: ['Systems', 1, 35, { Radar: 2, Controls: 2, Battery: 2, Stellium: 1 }],
};
