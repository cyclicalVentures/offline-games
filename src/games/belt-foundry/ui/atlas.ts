import { GOODS, GOOD_INFO, isRaw, type Good } from '../shared';
import { goods as supplies } from './colony/art/goods';

export type Pen = CanvasRenderingContext2D;
export const ink = '#091522',
  trim = '#b4c9cf',
  mint = '#63f5c8',
  brass = '#ffc451',
  frost = '#8feaff',
  coral = '#ff896a';

// One set of silhouettes at every scale, from a vein to a packet to the order book.
// The third entry is a second colour on top, where one is not enough to tell two goods apart.
const goods: Record<Good | 'energy', [string, string, [string, string]?]> = {
  iron: ['#fa8050', 'M1 12 5 4 13 2 17 5 21 5 23 13 16 21 8 22 2 18Z M5 12L9 7 14 8M13 18L17 15'],
  copper: ['#ffb437', 'M1 15 6 5 12 8 17 2 23 13 16 22 5 20Z M3 15L10 14 16 9M16 15L21 13'],
  silica: ['#b2f692', 'M2 17V6L6 4 9 11 11 2 16 1 17 9 22 6 21 19 10 23Z M8 11V17M17 9L15 17'],
  ice: ['#62deff', 'M2 7 12 1 21 6 23 16 15 23 5 21 1 16Z M8 3L11 10 8 16M11 10L17 12'],
  carbon: ['#a4a2bf', 'M1 10 5 3 17 2 23 10 19 20 9 22 3 19Z M4 10L10 8 13 11M13 16L20 14'],
  stellium: ['#e985ff', 'M1 14 3 5 9 9 13 1 17 10 22 5 23 16 12 23Z M9 9L11 17M17 10L15 16'],
  steel: ['#edf7ff', 'M1 4H23V11H1Z M1 13H23V20H1Z M5 4V11M19 13V20'],
  wire: [
    '#ff9838',
    'M20 16A10 10 0 1 0 16 20L22 22V18Z M18 11A7 7 0 1 0 11 18H13M15 11A4 4 0 1 0 7 11 4 4 0 1 0 15 11Z',
  ],
  coolant: ['#57d4ff', 'M8 2H16V6L20 9V22H4V9L8 6Z M8 6H16M12 10Q6 17 12 18Q18 17 12 10Z'],
  polymer: [
    '#7deda3',
    'M17 7A5 5 0 1 1 7 7A5 5 0 1 1 17 7 M11 17A5 5 0 1 1 1 17A5 5 0 1 1 11 17 M23 17A5 5 0 1 1 13 17A5 5 0 1 1 23 17',
  ],
  wafer: ['#b49bff', 'M3 7 8 2H16L21 7V17L16 22H8L3 17Z M9 2V22M15 2V22M3 12H21'],
  control: ['#96ed5c', 'M4 4H20V20H4Z M8 1V6M15 1V6M8 18V23M15 18V23M8 9H16V15H8Z'],
  truss: ['#ffcd6b', 'M2 5H22V19H2Z M2 6 22 19V5L2 19Z'],
  motor: ['#ff9665', 'M2 6H17V18H2Z M8 6V18M17 10H23V14H17'],
  exchanger: ['#8de5fe', 'M3 3H21V21H3Z M7 6V18M12 6V18M17 6V18'],
  battery: ['#d2ff73', 'M6 5H18V22H6Z M9 2H15V5H9Z M8 11H16M12 7V15'],
  // Two drums with a band on one heavy foot. No other packet has two heads, and none is red.
  powerAssembly: [
    '#ff5d6a',
    'M1 22V17H3V8A4 4 0 0 1 11 8V17H13V8A4 4 0 0 1 21 8V17H23V22Z',
    ['#fff1c4', 'M3 10.5H11V14H3Z M13 10.5H21V14H13Z'],
  ],
  radar: ['#b6c4ff', 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M12 3V12L19 5M15 12A3 3 0 1 1 12 9'],
  core: ['#ff8ab1', 'M2 12 7 3H17L22 12 17 21H7Z M8 9H16V15H8Z'],
  // Gilt carrier and a blue, diamond-shaped die, the same part visible inside the Core.
  niu: ['#ffcc6d', 'M5 4H19V20H5Z M1 7H5M1 12H5M1 17H5M19 7H23M19 12H23M19 17H23M9 1V4M15 1V4M9 20V23M15 20V23',
    ['#60ddff', 'M12 5L18 12L12 19L6 12Z']],
  nav: ['#c7a2ff', 'M12 2 22 21 12 17 2 21Z M12 9V17'],
  ...supplies,
  energy: ['#ffec53', 'M4 4H8V1H16V4H20V23H4Z M15 6L8 14H12L10 20 17 11H13Z'],
};
export const hue = (g: Good | 'energy') => goods[g][0];
export function badge(g: Good | 'energy') {
  const [, , over] = goods[g];
  return `<svg class="packet" viewBox="0 0 24 24" aria-label="${g === 'energy' ? 'Energy' : GOOD_INFO[g].name}"><path fill="${hue(g)}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round" d="${goods[g][1]}"/>${over ? `<path fill="${over[0]}" stroke="${ink}" stroke-width="1.6" d="${over[1]}"/>` : ''}</svg>`;
}
const paths = new Map<string, Path2D>();
const shape = (d: string) => {
  let path = paths.get(d);
  if (!path) paths.set(d, (path = new Path2D(d)));
  return path;
};
export function packet(c: Pen, g: Good | 'energy', x: number, y: number, s: number) {
  const [, d, over] = goods[g],
    path = shape(d);
  c.save();
  c.translate(x - s / 2, y - s / 2);
  c.scale(s / 24, s / 24);
  c.lineJoin = 'round';
  c.lineWidth = 1.6;
  c.strokeStyle = ink;
  c.fillStyle = hue(g);
  c.fill(path);
  c.stroke(path);
  if (over) {
    c.fillStyle = over[0];
    c.fill(shape(over[1]));
    c.stroke(shape(over[1]));
  }
  if (g !== 'energy' && isRaw(g)) {
    c.clip(path);
    line(c, '#fff9d7ba', 2.3, 4, 10, 7, 5, 11, 4);
    disc(c, 15, 15, 1.7, '#fff7ca');
    disc(c, 18, 12, 0.8, ink);
  } else if (g === 'wire') {
    disc(c, 11, 11, 3.9, ink);
    line(c, '#ffec8a', 1.9, 3, 9, 5, 5, 9, 3);
  } else if (g === 'steel') {
    for (const v of [0, 9]) {
      box(c, 2, v + 8, 20, 2, '#6791bf');
      box(c, 3, v + 5, 18, 1.7, '#fff');
    }
  } else if (g === 'energy') {
    poly(c, ink, 15, 6, 8, 14, 12, 14, 10, 20, 17, 11, 13, 11);
    box(c, 5, 5, 2.2, 16, '#fffda8');
  } else if (g === 'polymer') {
    for (const [u, v] of [
      [10, 5],
      [4, 15],
      [16, 15],
    ])
      disc(c, u, v, 1.7, '#deffde');
  }
  c.restore();
}
export function box(c: Pen, x: number, y: number, w: number, h: number, color: string, r = 0) {
  c.fillStyle = color;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
export function disc(c: Pen, x: number, y: number, r: number, color: string) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function trace(c: Pen, p: number[]) {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
}
export function poly(c: Pen, color: string, ...p: number[]) {
  trace(c, p);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}
export function line(c: Pen, color: string, w: number, ...p: number[]) {
  trace(c, p);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke();
}
// World and editor annotations use a small discrete scale. Stack counts
// drop one step only when a pair of digits needs to fit a half-cell.
export const lettering = { compact: 10, grid: 12, label: 14, emphasis: 16 } as const;
export const deckFont = (size: number, numeric = true) =>
  '600 ' + size + (numeric ? 'px "IBM Plex Mono", monospace' : 'px Saira, sans-serif');
export function print(c: Pen, x: number, y: number, text: string, color: string, size: number) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = deckFont(size, /^\d+$/.test(text));
  c.strokeStyle = ink;
  c.lineWidth = size * 0.29;
  c.lineJoin = 'round';
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}

export { stamp } from './machinery';

export const stockKinds = (s: Partial<Record<Good, number>>) => GOODS.filter((g) => s[g]);
