import { GOODS, GOOD_INFO, isRaw, type Good, type BotView, type OtherBotView } from '../shared';

export type Pen = CanvasRenderingContext2D;
export const ink = '#091522',
  trim = '#b4c9cf',
  mint = '#63f5c8',
  brass = '#ffc451',
  frost = '#8feaff',
  coral = '#ff896a';

// One set of silhouettes at every scale, from a vein to a packet to the order book.
const goods: Record<Good | 'energy', [string, string]> = {
  iron: ['#ea7954', 'M2 13 5 5 14 2 22 10 19 20 7 22Z M5 5 12 11 19 20 M12 11 21 10'],
  copper: ['#ffb437', 'M1 15 6 6 12 9 18 3 23 14 15 21 5 20Z M12 9 15 21 M6 6 5 20'],
  silica: ['#aff49a', 'M3 18 6 5 10 9 14 1 20 4 20 16 12 22Z M10 9 12 22 M14 1 16 14 12 22'],
  ice: ['#64deff', 'M3 7 13 1 21 9 18 20 8 23 1 16Z M3 7 12 13 21 9 M12 13 8 23'],
  carbon: ['#9e9ab3', 'M2 9 8 4 17 3 23 12 17 20 5 20Z M2 9 10 15 23 12 M8 4 10 15'],
  stellium: ['#da85ff', 'M2 14 8 3 14 7 19 2 22 15 12 23Z M2 14 13 15 22 15 M14 7 13 15 12 23'],
  steel: ['#dfefff', 'M1 18 5 9 11 5 23 5 19 14 14 18Z M1 18 7 14 19 14 M7 14 11 5'],
  wire: ['#ff9c45', 'M4 5H20V19H4Z M7 3V21M10 6V18M14 6V18M17 3V21'],
  coolant: ['#57d4ff', 'M12 1 5 13Q3 22 12 22T19 13Z M9 14V17'],
  polymer: ['#7deda3', 'M3 8 12 3 21 8V17L12 22 3 17Z M3 8 12 13 21 8M12 13V22'],
  wafer: ['#b49bff', 'M3 7 8 2H16L21 7V17L16 22H8L3 17Z M9 2V22M15 2V22M3 12H21'],
  control: ['#96ed5c', 'M4 4H20V20H4Z M8 1V6M15 1V6M8 18V23M15 18V23M8 9H16V15H8Z'],
  truss: ['#ffcd6b', 'M2 5H22V19H2Z M2 6 22 19V5L2 19Z'],
  motor: ['#ff9665', 'M2 6H17V18H2Z M8 6V18M17 10H23V14H17'],
  exchanger: ['#8de5fe', 'M3 3H21V21H3Z M7 6V18M12 6V18M17 6V18'],
  battery: ['#d2ff73', 'M6 5H18V22H6Z M9 2H15V5H9Z M8 11H16M12 7V15'],
  radar: ['#b6c4ff', 'M4 5Q3 21 19 19Z M11 12 19 4M4 22 8 17M15 3Q21 3 21 9'],
  core: ['#ff8ab1', 'M2 12 7 3H17L22 12 17 21H7Z M8 9H16V15H8Z'],
  nav: ['#c7a2ff', 'M12 2 22 21 12 17 2 21Z M12 9V17'],
  energy: ['#ffec53', 'M12 1 2 14H10L8 23 22 8H14L17 1Z'],
};
export const hue = (g: Good | 'energy') => goods[g][0];
export function badge(g: Good | 'energy') {
  return `<svg class="packet" viewBox="0 0 24 24" aria-label="${g === 'energy' ? 'Energy' : GOOD_INFO[g].name}"><path fill="${hue(g)}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round" d="${goods[g][1]}"/></svg>`;
}
const paths = new Map<string, Path2D>();
export function packet(c: Pen, g: Good | 'energy', x: number, y: number, s: number) {
  let path = paths.get(g);
  if (!path) paths.set(g, (path = new Path2D(goods[g][1])));
  c.save();
  c.translate(x - s / 2, y - s / 2);
  c.scale(s / 24, s / 24);
  c.lineJoin = 'round';
  c.lineWidth = 1.6;
  c.strokeStyle = ink;
  c.fillStyle = hue(g);
  c.fill(path);
  c.stroke(path);
  if (g !== 'energy' && isRaw(g)) {
    c.clip(path);
    poly(c, '#ffffff57', 0, 0, 24, 0, 0, 15);
    poly(c, '#28173d55', 0, 24, 24, 12, 24, 24);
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
export function print(c: Pen, x: number, y: number, text: string, color: string, size: number) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '600 ' + size + (/^\d+$/.test(text) ? 'px "IBM Plex Mono", monospace' : 'px Saira, sans-serif');
  c.strokeStyle = ink;
  c.lineWidth = size * 0.29;
  c.lineJoin = 'round';
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}

export { stamp } from './machinery';

export function bot(c: Pen, w: BotView | OtherBotView, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  c.scale(size / 24, size / 24);
  const cargo = 'carrying' in w ? w.carrying : null;
  const shell = 'owner' in w ? '#ff9675' : w.task === 'operate' && w.step === 'working' ? mint : '#fff6da';
  disc(c, 0, 3, 12, '#07132695');
  // Little work boots, hard hat, visor and side pincers. Keep the head
  // upright, even while the deck under its feet is turning.
  if (size < 12) {
    // At map scale the hard hat and two eyes are the useful silhouette.
    box(c, -12, -11, 24, 22, ink, 7);
    box(c, -10, -9, 20, 18, shell, 5);
    box(c, -7, -5, 14, 10, ink, 3);
    for (const x of [-5, 2]) box(c, x, -3, 3, 6, '#fff', 1);
  } else {
    for (const x of [-8, 2]) {
      box(c, x, 5, 7, 7, ink, 2);
      box(c, x + 1, 7, 5, 3, '#f0a241', 1);
    }
    box(c, -11, -10, 22, 19, ink, 7);
    box(c, -9.3, -8.6, 18.6, 15.5, shell, 5.7);
    box(c, -6, -8, 12, 2, '#ffffffb0', 1);
    box(c, -8, -5, 16, 10, ink, 4);
    box(c, -6, -4, 12, 4, '#25556a', 2);
    for (const x of [-3.35, 3.35]) box(c, x - 1.15, -2.4, 2.3, 5, '#a7ffff', 1.15);
    for (const x of [-12.2, 8.5]) {
      box(c, x - 0.5, -1, 4.7, 8.6, ink, 2);
      box(c, x + 0.35, 0, 3, 5, brass, 1);
    }
    box(c, -2, -10, 4, 2.8, '#f3912f', 0.8);
  }
  if (cargo) {
    disc(c, 10, -10, 10, ink);
    packet(c, cargo === 'energy' ? 'energy' : cargo.good, 10, -10, 19);
  }
  c.restore();
}
export const stockKinds = (s: Partial<Record<Good, number>>) => GOODS.filter((g) => s[g]);
