/** PLACEHOLDER by Mercury until the original of Astra in `../art` takes its place, see `../README.md`. Do not polish. */
import { clamp, type Good, type TownView } from '../../../shared';
import { box, disc, ink, line, packet, type Pen } from '../../atlas';
import { Shop, gold, ice, navy, orange, pale, shadow, slate, turquoise } from '../../metal';
import { looksOf } from './people';

/**
 * The colony, straight from above, 100 units a cell and 44 cells across like an exchange. It grows with the match: every
 * house stands for beds in finished homes, every glass hall is a farm that stands, and scaffolds are what it builds now.
 * People in the streets are as many as live there, up to what fits.
 */
const tau = Math.PI * 2;
const SIZE = 44;
/** People to a house of the first size. When every lot has one, the houses get a second floor. */
const HOUSE = 4;
interface Lot {
  x: number;
  y: number;
  a: number;
}
const ring = (n: number, r: number, from = 0): Lot[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + from) / n) * tau;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, a };
  });
const free = (all: Lot[], taken: (i: number) => boolean) => all.filter((_, i) => !taken(i));
const [inner, middle, outer] = [ring(8, 8.65), ring(16, 13.35, 0.5), ring(24, 18.2)];
/** Farms are spread over the two outer rings, so that some green is on every side. */
const farmLots: Lot[] = [...middle.filter((_, i) => i % 4 === 1), ...outer.filter((_, i) => i % 4 === 3), ...middle.filter((_, i) => i % 4 === 3), ...outer.filter((_, i) => i % 4 === 1)];
const homeLots: Lot[] = [...inner, ...free(middle, (i) => i % 2 === 1), ...free(outer, (i) => i % 2 === 1)];
const scattered = (list: Lot[]) => list.map((lot, i) => ({ lot, k: (i * 5) % list.length })).sort((a, b) => a.k - b.k).map(({ lot }) => lot);
const HOMES = [...inner.filter((_, i) => i % 2 === 0), ...inner.filter((_, i) => i % 2), ...scattered(homeLots.slice(8, 16)), ...scattered(homeLots.slice(16))];

/** What the picture of the ground and the houses depends on. The rest moves and is drawn on top. */
export interface Plan {
  houses: number;
  /** The first so many houses have a second floor. */
  tall: number;
  farms: number;
  working: number;
  /** Shares of what is needed that lie at the sites, by kind. */
  homes: number | null;
  farm: number | null;
}
const share = (w: TownView['works'][number] | undefined) => {
  if (!w) return null;
  const sum = (s: object) => Object.values(s).reduce<number>((n, k: number) => n + k, 0);
  const done = sum(w.done);
  return done / Math.max(1, done + sum(w.missing));
};
export function planOf(town: Pick<TownView, 'homes' | 'farms' | 'works'>): Plan {
  const houses = Math.ceil(town.homes / HOUSE);
  return {
    houses: Math.min(HOMES.length, houses),
    tall: clamp(houses - HOMES.length, 0, HOMES.length),
    farms: Math.min(farmLots.length, town.farms.built),
    working: Math.min(farmLots.length, town.farms.working),
    homes: share(town.works.find((w) => w.what === 'homes')),
    farm: share(town.works.find((w) => w.what === 'farm')),
  };
}

const walls = ['#ef9d6b', '#f0c36a', '#7fc3b4', '#8fb0dd', '#e08a86', '#b79be0'];
function house(p: Shop, i: number, tall: boolean) {
  const k = tall ? 1.42 : 1.24;
  p.c.scale(k, k);
  p.rect(-118, -92, 240, 196, '#1a1420', 34);
  // A round-edged home with a garden wall, a warm roof and a window of light in its middle.
  p.plate(-116, -98, 232, 186, '#efe6d3', 32, 8);
  p.rect(-100, -82, 200, 154, walls[i % walls.length], 24, 4);
  p.rect(-100, -8, 200, 7, '#0000001f');
  for (let x = -84; x < 90; x += 28) p.rect(x, -76, 3, 142, '#ffffff30', 1);
  p.rect(-46, -40, 92, 70, '#4b4034', 14, 4);
  p.rect(-38, -32, 76, 54, p.ramp(-32, 54, '#fff6c9', '#ffc861'), 9);
  p.rect(-3, -32, 6, 54, '#7a5a34');
  p.rect(-38, -8, 76, 5, '#7a5a34');
  p.plate(-26, 66, 52, 30, '#7a5a34', 7, 3);
  p.dot(82, -62, 11, '#4fae58', 3);
  p.dot(-84, 56, 13, '#63bf5a', 3);
  if (tall) {
    p.plate(20, -78, 66, 54, pale, 10, 4);
    p.rect(30, -68, 46, 34, '#2470a5', 6, 3);
    p.stroke('M36 -60L58 -60', ice, 4);
  }
}
function farm(p: Shop, works: boolean) {
  p.rect(-160, -108, 322, 232, '#1a1420', 40);
  p.plate(-158, -114, 316, 224, '#d6e6e0', 38, 8);
  p.rect(-142, -98, 284, 192, works ? '#255f42' : '#3b4c45', 26, 4);
  for (let r = 0; r < 4; r++) {
    p.rect(-126, -88 + r * 46, 252, 32, '#5d4230', 10);
    for (let i = 0; i < 9; i++) {
      p.dot(-110 + i * 27.5, -72 + r * 46, 13, works ? (r % 2 ? '#8be35c' : '#54c257') : '#75866b');
      if (works) p.dot(-110 + i * 27.5, -72 + r * 46, 4.6, r % 2 ? '#ff6f59' : '#ffd35c');
    }
  }
  // Panes over all of it.
  for (const x of [-72, 0, 72]) p.rect(x - 3, -98, 6, 192, '#eefaf5d0');
  p.rect(-142, -5, 284, 6, '#eefaf5d0');
  p.stroke('M-126 -84L-96 -84 M-60 -84L-40 -84', '#ffffffb0', 7);
}
function site(p: Shop, w: number, h: number, done: number) {
  p.rect(-w / 2, -h / 2, w, h, '#4a4258', 12, 4);
  p.rect(-w / 2 + 12, -h / 2 + 12, (w - 24) * done, h - 24, '#c99a62', 8);
  for (let i = 0; i <= 4; i++) p.rect(-w / 2 + (i * w) / 4 - 4, -h / 2 - 8, 8, h + 16, orange, 3, 2);
  for (const y of [-h / 2, h / 2]) p.rect(-w / 2 - 8, y - 4, w + 16, 8, gold, 3, 2);
  p.stripe(-w / 2, h / 2 + 12, w, 12);
}

/** Everything that stands still, from (−22, −22) cells to (22, 22). */
function ground(p: Shop, plan: Plan) {
  const { c } = p;
  // A flat rock with a rough edge, and a wall of light around what is lived in.
  const edge = new Path2D();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * tau,
      r = 2130 + 46 * Math.sin(a * 7 + 1) + 30 * Math.sin(a * 17) + 18 * Math.sin(a * 31);
    if (i) edge.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else edge.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  p.fill(edge, '#6a5b6e', 26, '#231d2c');
  c.save();
  c.clip(edge);
  p.dot(0, 0, 2040, '#7a6878');
  for (let i = 0; i < 60; i++) {
    const a = i * 2.399,
      r = 2080 * Math.sqrt((i + 0.5) / 60),
      size = 22 + ((i * 37) % 60);
    p.dot(Math.cos(a) * r, Math.sin(a) * r, size, i % 3 ? '#6d5c6d' : '#857284');
    p.dot(Math.cos(a) * r - size * 0.12, Math.sin(a) * r - size * 0.12, size * 0.66, i % 3 ? '#625266' : '#7d6b7c');
  }
  c.restore();
  // Streets: two rings, spokes, and lamps along them.
  c.lineCap = 'butt';
  for (const [w, color] of [[132, '#4d4156'], [102, '#b8a894']] as const) {
    c.strokeStyle = color;
    c.lineWidth = w;
    for (const r of STREETS) {
      c.beginPath();
      c.arc(0, 0, r * 100, 0, tau);
      c.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * tau;
      c.beginPath();
      c.moveTo(Math.cos(a) * 480, Math.sin(a) * 480);
      c.lineTo(Math.cos(a) * 2010, Math.sin(a) * 2010);
      c.stroke();
    }
  }
  for (const r of STREETS)
    for (let i = 0; i < r * 2; i++) {
      const a = ((i + 0.5) / (r * 2)) * tau;
      p.dot(Math.cos(a) * (r + 0.72) * 100, Math.sin(a) * (r + 0.72) * 100, 13, navy);
      p.dot(Math.cos(a) * (r + 0.72) * 100, Math.sin(a) * (r + 0.72) * 100, 8, '#ffe6a0');
    }
  // The landing hall in the middle: everybody arrives here.
  p.dot(0, 0, 505, shadow, 12);
  p.dot(0, 0, 488, slate, 8);
  p.dot(0, 0, 420, '#d8d2c2', 8);
  for (let i = 0; i < 12; i++)
    p.at(0, 0, (i * tau) / 12, () => {
      p.plate(-38, -474, 76, 56, i % 3 ? pale : orange, 12, 5);
      p.rect(-20, -462, 40, 30, i % 3 ? turquoise : gold, 6, 3);
    });
  p.dot(0, 0, 300, '#4f9f63', 8);
  p.dot(0, 0, 268, '#63b872');
  for (let i = 0; i < 9; i++) {
    const a = i * 2.399;
    const r = 60 + i * 20;
    p.dot(Math.cos(a) * r, Math.sin(a) * r, 46, '#2f7f47', 5);
    p.dot(Math.cos(a) * r - 8, Math.sin(a) * r - 8, 28, '#58c169');
  }
  p.dot(0, 0, 60, pale, 7);
  p.dot(0, 0, 40, '#6fd3f0', 4);
  // Lots that are still free, marked on the ground.
  const lot = ({ x, y, a }: Lot, draw: () => void) => p.at(x * 100, y * 100, a + Math.PI / 2, draw);
  const empty = (w: number, h: number) => {
    c.setLineDash([26, 20]);
    p.stroke(`M${-w / 2} ${-h / 2}H${w / 2}V${h / 2}H${-w / 2}Z`, '#ffffff26', 7);
    c.setLineDash([]);
  };
  HOMES.forEach((at, i) => lot(at, () => (i < plan.houses ? house(p, i, i < plan.tall) : i === plan.houses && plan.homes !== null ? site(p, 240, 190, plan.homes) : empty(240, 190))));
  farmLots.forEach((at, i) => lot(at, () => (i < plan.farms ? farm(p, i < plan.working) : i === plan.farms && plan.farm !== null ? site(p, 290, 200, plan.farm) : empty(290, 200))));
}
const STREETS = [6.35, 11, 15.7];

/** Pixels to a cell of the kept picture. As sharp as that of an exchange. */
const FINE = 26;
let kept: { key: string; pic: HTMLCanvasElement } | undefined;
function picture(plan: Plan) {
  const key = Object.values(plan).map((v) => (v === null ? '-' : Number.isInteger(v) ? v : (Math.round(v * 8) / 8))).join('/');
  if (kept?.key === key) return kept.pic;
  const pic = kept?.pic ?? document.createElement('canvas');
  pic.width = pic.height = SIZE * FINE;
  const c = pic.getContext('2d')!;
  c.translate(pic.width / 2, pic.height / 2);
  c.scale(FINE / 100, FINE / 100);
  ground(new Shop(c), plan);
  kept = { key, pic };
  return pic;
}

/** `r` is what 22 cells are on the screen. */
export function townArt(c: Pen, x: number, y: number, r: number, town: TownView, tick: number) {
  const pic = picture(planOf(town));
  c.drawImage(pic, x - r, y - r, 2 * r, 2 * r);
  const s = r / 22;
  if (s < 6) return;
  // Goods it has, piled beside the landing hall, a crate for a little and a stack for a lot.
  const goods = (Object.entries(town.stock) as [Good, number][]).filter(([, n]) => n > 0).slice(0, 12);
  goods.forEach(([good, n], i) => {
    const a = (i / 12) * tau + 0.13,
      px = x + Math.cos(a) * 3.55 * s,
      py = y + Math.sin(a) * 3.55 * s,
      size = clamp(s * (0.62 + Math.min(0.5, n / 160)), 8, 60);
    box(c, px - size * 0.62, py - size * 0.62, size * 1.24, size * 1.24, ink, size * 0.2);
    box(c, px - size * 0.54, py - size * 0.54, size * 1.08, size * 1.08, '#3b4a58', size * 0.16);
    packet(c, good, px, py, size * 0.86);
  });
  // The people in the streets. They walk for the eye, but their number is real.
  const n = Math.min(30, town.population);
  for (let i = 0; i < n; i++) {
    const street = STREETS[i % 3],
      way = i % 2 ? 1 : -1,
      pace = (0.0042 + (i % 5) * 0.0006) * way * (8 / street),
      a = i * 2.399 + tick * pace,
      wide = street + ((i % 4) - 1.5) * 0.22;
    walker(c, x + Math.cos(a) * wide * s, y + Math.sin(a) * wide * s, a + (way * Math.PI) / 2, s, i * 37 + 5, tick);
  }
}
function walker(c: Pen, x: number, y: number, face: number, s: number, seed: number, tick: number) {
  const looks = looksOf(seed);
  const u = clamp(s * 0.011, 0.09, 0.8);
  c.save();
  c.translate(x, y);
  c.rotate(face);
  c.scale(u, u);
  const step = Math.sin(tick * 0.9 + seed);
  if (s > 14) for (const side of [-1, 1]) line(c, '#2b2430', 9, side * step * 9 - 4, side * 8, side * step * 9 + 6, side * 8);
  c.beginPath();
  c.ellipse(0, 0, 13, 22, 0, 0, tau);
  c.fillStyle = ink;
  c.fill();
  c.beginPath();
  c.ellipse(0, 0, 10, 19, 0, 0, tau);
  c.fillStyle = looks.clothes;
  c.fill();
  disc(c, 1, 0, 13, ink);
  disc(c, 1, 0, 11.4, looks.hair);
  disc(c, 7, 0, 6, looks.skin);
  c.restore();
}
