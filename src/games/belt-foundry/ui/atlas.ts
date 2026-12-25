import {
  GOODS,
  GOOD_INFO,
  MODULES,
  isRaw,
  type Good,
  type ModuleType,
  type BotView,
  type OtherBotView,
} from '../shared';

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
  c.font = 'bold ' + size + 'px system-ui, sans-serif';
  c.strokeStyle = ink;
  c.lineWidth = size * 0.29;
  c.lineJoin = 'round';
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}

// Machinery uses a 100-unit square with its working edge facing east.
function machinery(c: Pen, type: ModuleType) {
  const def = MODULES[type];
  const rect = (x: number, y: number, w: number, h: number, color: string, r = 3) =>
    box(c, x, y, w, h, color, r);
  const circle = (r: number, color: string) => disc(c, 50, 50, r, color);
  const rib = (x: number, y: number, w: number, h: number, face: string) => {
    rect(x - 2, y - 2, w + 4, h + 5, ink, 5);
    rect(x, y, w, h, face);
    rect(x + 2, y + 1, w - 4, 3, '#ffffff75');
    rect(x + 2, y + h - 5, w - 4, 4, '#11193d55');
  };
  const ring = (color: string, slots: number) => {
    circle(39, ink);
    circle(35, '#617786');
    for (let i = 0; i < slots; i++) {
      c.save();
      c.translate(50, 50);
      c.rotate((i * Math.PI * 2) / slots);
      rect(-6, -39, 12, 16, color, 2);
      c.restore();
    }
    circle(27, ink);
    circle(22, '#354966');
  };
  if (type === 'corridor') {
    rect(0, 0, 100, 100, '#64788a', 0);
    for (const i of [8, 86]) for (const j of [8, 86]) rect(i, j, 6, 6, '#324655', 1);
    for (const i of [36, 45, 54, 63]) rect(i, 40, 4, 20, '#4c6172', 1);
  } else if (def.storage) {
    rect(6, 6, 88, 88, '#162b3d');
    for (const i of [11, 38, 65])
      for (const j of [10, 38, 66]) {
        rect(i, j, 24, 24, '#43576a');
        rect(i + 1, j + 1, 22, 20, '#223747');
      }
    for (const x of [6, 90]) rect(x, 5, 4, 90, brass, 1);
  } else if (type === 'wedge') {
    poly(c, '#7d91a3', 3, 3, 97, 97, 3, 97);
    poly(c, trim, 3, 3, 97, 97, 72, 97, 3, 28);
    poly(c, brass, 4, 46, 56, 97, 40, 97, 4, 63);
  } else if (type === 'plating') {
    poly(c, '#667b90', 2, 18, 17, 2, 97, 2, 97, 80, 81, 98, 2, 98);
    poly(c, '#c4d6dd', 2, 18, 17, 2, 97, 2, 81, 18);
    poly(c, '#3d5569', 81, 18, 97, 2, 97, 80, 81, 98);
    for (const y of [26, 64]) line(c, '#425469', 4, 2, y, 81, y, 97, y - 18);
    for (const x of [14, 68]) disc(c, x, 82, 4, ink);
    rect(2, 38, 79, 11, brass, 0);
  } else if (type === 'airlock') {
    rib(10, 13, 80, 74, '#758b91');
    rect(17, 19, 65, 61, ink);
    for (const x of [19, 73]) for (let i = 0; i < 5; i++) rect(x, 23 + i * 11, 8, 6, brass, 1);
    for (const y of [21, 53]) rib(31, y, 38, 26, trim);
    line(c, mint, 4, 80, 38, 91, 50, 80, 62);
  } else if (def.bots) {
    for (const y of [12, 59])
      for (const x of [10, 39, 68]) {
        rib(x, y, 22, 29, '#80aab7');
        rect(x + 3, y + 4, 16, 15, '#20495d');
        rect(x + 6, y + 21, 10, 4, mint);
      }
    rect(12, 48, 76, 4, '#436d80');
  } else if (def.reactor) {
    for (const i of [12, 81]) for (const j of [18, 55]) rect(i, j, 7, 27, brass);
    ring('#fd942d', 10);
    circle(21, '#e3641a');
    circle(16, brass);
    circle(10, '#fffda5');
    packet(c, 'energy', 50, 50, 32);
  } else if (def.thrust) {
    for (const y of [12, 67]) rib(13, y, 55, 21, '#fa8c39');
    poly(c, ink, 48, 29, 96, 7, 96, 93, 48, 71);
    poly(c, '#7295ae', 50, 34, 91, 15, 91, 85, 50, 66);
    rib(12, 31, 45, 38, '#557181');
    for (const x of [20, 30, 40]) rect(x, 37, 5, 26, ink);
    rect(77, 25, 10, 50, '#263c52');
    rect(80, 32, 4, 36, frost);
  } else if (def.drill) {
    for (const y of [19, 68]) rib(8, y, 45, 13, brass);
    rib(16, 32, 43, 36, '#db7029');
    for (const i of [24, 34, 44]) rect(i, 39, 5, 23, ink);
    poly(c, ink, 54, 15, 99, 50, 54, 85);
    poly(c, trim, 57, 22, 95, 50, 57, 78);
    for (const i of [55, 67, 79]) line(c, '#374754', 5, i, 113 - i, i + 8, i - 30);
    rect(50, 19, 8, 63, brass);
  } else if (def.weapon) {
    ring(def.weapon.kind === 'beam' ? frost : coral, 6);
    for (const y of def.weapon.kind === 'interceptor' ? [32, 55] : [41]) {
      rib(46, y, 48, 14, trim);
      rect(81, y, 13, 14, ink);
      rect(55, y + 4, 23, 5, def.weapon.kind === 'beam' ? frost : coral);
    }
  } else if (def.fab) {
    rib(9, 19, 82, 62, '#6082a3');
    rect(16, 28, 68, 44, ink);
    for (const i of [17, 31, 45, 59, 73]) rect(i, 32, 9, 37, '#365269');
    for (const x of [14, 70]) for (const y of [13, 65]) rib(x, y, 16, 20, '#ff9746');
    rect(37, 22, 26, 56, '#476a78');
    rect(42, 29, 16, 42, '#162636');
    rect(46, 34, 8, 32, mint);
  } else if (type === 'command') {
    rib(11, 12, 33, 76, '#7196ae');
    poly(c, ink, 42, 8, 78, 12, 94, 32, 94, 68, 78, 88, 42, 92);
    poly(c, '#2889a8', 50, 15, 75, 19, 88, 35, 88, 65, 75, 81, 50, 85);
    for (const y of [27, 50, 73]) line(c, frost, 4, 57, y, 80, y + (50 - y) * 0.25);
    for (const y of [22, 64]) rect(18, y, 19, 13, ink);
    rib(24, 40, 31, 20, '#f2a036');
  } else if (def.group === 'structure') {
    rib(17, 17, 66, 66, trim);
  } else {
    const color = def.shield ? frost : def.group === 'project' ? '#deb0ff' : mint;
    ring(color, 8);
    circle(17, color);
    if (type === 'warpCore') packet(c, 'core', 50, 50, 38);
    else if (type === 'manifold') packet(c, 'truss', 50, 50, 38);
    else if (type === 'warpGnc') packet(c, 'nav', 50, 50, 38);
    else if (def.shield) poly(c, '#126cac', 39, 40, 61, 40, 58, 55, 50, 63, 42, 55);
    else packet(c, 'radar', 50, 50, 40);
  }
}

const stamps = new Map<ModuleType, HTMLCanvasElement>();
export function stamp(t: ModuleType) {
  let img = stamps.get(t);
  if (!img) {
    img = document.createElement('canvas');
    img.width = img.height = 256;
    const c = img.getContext('2d')!;
    c.scale(2.56, 2.56);
    machinery(c, t);
    stamps.set(t, img);
  }
  return img;
}
export function bot(c: Pen, w: BotView | OtherBotView, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  c.scale(size / 24, size / 24);
  const cargo = 'carrying' in w ? w.carrying : null;
  const shell = 'owner' in w ? coral : w.task === 'operate' && w.step === 'working' ? mint : '#fff6cc';
  disc(c, 0, 2, 12, '#0713269c');
  box(c, -11, -9, 22, 20, ink, 6);
  box(c, -9, -8, 18, 16, shell, 5);
  box(c, -7, -4, 14, 8, '#193248', 3);
  for (const i of [-3, 3]) disc(c, i, 0, 1.6, frost);
  for (const i of [-11, 8]) box(c, i, 0, 3, 7, brass, 1);
  if (cargo) {
    disc(c, 8, -9, 10, ink);
    packet(c, cargo === 'energy' ? 'energy' : cargo.good, 8, -9, 19);
  }
  c.restore();
}
export const stockKinds = (s: Partial<Record<Good, number>>) => GOODS.filter((g) => s[g]);
