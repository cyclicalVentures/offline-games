import { Shop, navy, shadow, slate, pale, ivory, ice, gold, orange, turquoise } from '../../metal';
import { box, disc, line, ink, mint, coral, brass, type Pen } from '../../atlas';
import { cargo } from './cargo';
import { rosette } from './rooms';
import { drawColonist } from './people';
import type { TownArt } from './manifest';

const tau = 2 * Math.PI;
const radial = (quadrant: number, slot: number) => tau * (quadrant / 4 + (15 + slot * 20) / 360);

// Four berths share a roof. Once twelve sites are occupied, new housing
// decks stack above the existing ones. Only the lit windows count people.
function progress(site: TownArt['works'][number] | undefined) {
  if (!site) return null;
  const count = (stock: TownArt['stock']) => Object.values(stock).reduce((n, x) => n + x, 0);
  const ready = count(site.done);
  return ready / Math.max(1, ready + count(site.missing));
}
export function planOf(town: Pick<TownArt, 'homes' | 'farms' | 'works'>) {
  const blocks = Math.ceil(town.homes / 4);
  return {
    houses: Math.min(12, blocks), tall: Math.max(0, blocks - 12),
    farms: Math.min(32, town.farms.built), working: Math.min(32, town.farms.working),
    homes: progress(town.works.find(item => item.what === 'homes')),
    farm: progress(town.works.find(item => item.what === 'farm')),
  };
}

// A glass pressure dome and its seedling crest carry down to a 14 px map mark.
function dome(p: Shop) {
  p.dot(0, 0, 98, pale, 9);
  p.dot(0, 0, 86, p.ramp(-85, 170, '#75e9de', '#189897', '#075474', '#122c48'), 6);
  p.dot(0, 0, 72, '#125d67', 4);
  p.path('M-62 -4Q-54 -69 8 -65Q-31 -55 -45 -12Z', '#52d3b694');
  p.stroke('M-72 -23Q-47 -84 17 -75M35 -68L42 -64', ice, 5);
  p.path('M-5 39Q-12 4 14 -21L24 -16Q3 12 8 39Z', ivory, 4);
  p.path('M-4 17Q-52 19 -50 -24Q-7 -26 -4 17Z', '#b8ed68', 5);
  p.path('M6 0Q-4 -51 54 -52Q54 -5 6 0Z', '#d4ff83', 5);
  p.stroke('M-31 -11L-4 16M8 -2L34 -29', '#458b57', 4);
  p.stroke('M-32 46Q0 29 32 46', ivory, 9);
}

// Four freight gantries, with the clear lane continuing all the way to the hub.
function gantry(p: Shop) {
  p.plate(-44, -372, 88, 205, slate, 13, 6);
  p.rect(-28, -343, 56, 175, '#7996a4', 4, 5);
  for (const side of [-1, 1]) p.at(0, 0, 0, () => {
    p.c.scale(side, 1);
    p.conduit('M36 -258V-320H51', turquoise, 7);
    p.path('M14 -394H43L59 -374V-314L42 -298H18Z', pale, 5);
    p.path('M18 -390H39L49 -377V-350H18Z', orange, 4);
    p.grille(26, -340, 19, 23, 3);
    p.dot(31, -367, 6, ice, 3);
    p.plate(31, -290, 19, 35, gold, 3);
  });
  p.stripe(-25, -312, 50, 9);
  p.stroke('M-12 -288L0 -277L12 -288M-12 -271L0 -260L12 -271', ivory, 4);
}

function factory(p: Shop, color: string) {
  p.plate(-62, -41, 124, 82, slate, 12, 6);
  for (const side of [-1, 1]) {
    p.plate(side * 46 - 11, -31, 22, 62, pale, 5, 3);
    p.grille(side * 46 - 7, -23, 14, 45, 2);
  }
  p.dot(0, 0, 35, color, 5);
  p.dot(0, 0, 27, navy);
  for (let i = 0; i < 6; i++) p.at(0, 0, i * tau / 6, () =>
    p.rect(-5, -34, 10, 15, pale, 2, 2));
  p.dot(0, 0, 14, shadow, 3);
}

function foundation(p: Shop) {
  p.dot(0, 0, 251, slate, 9);
  p.dot(0, 0, 242, pale, 5);
  p.dot(0, 0, 234, '#789aab', 4);
  p.dot(0, 0, 199, navy, 6);
  p.dot(0, 0, 191, '#245069', 4);
  for (let i = 0; i < 4; i++) p.at(0, 0, i * Math.PI / 2, () => {
    gantry(p);
    // A diagonal photovoltaic array fills the space between processing bays.
    p.at(0, 0, Math.PI / 4, () => {
      p.plate(-48, -185, 96, 79, slate, 6, 4);
      p.rect(-41, -177, 82, 62, navy, 3);
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) {
        p.rect(j * 26 - 38, k * 19 - 173, 23, 16, '#446aa4', 2);
        p.rect(j * 26 - 37, k * 19 - 172, 21, 3, '#8ec1df');
      }
      p.conduit('M-39 -113V-98H-21V-73', gold, 6);
    });
    for (let j = 0; j < 4; j++) p.at(0, 0, radial(0, j), () => {
      p.plate(-24, -256, 48, 17, slate, 4, 1);
      p.rect(-14, -250, 28, 6, ice, 2);
      p.stroke('M-12 -217H12', '#bfdae0', 3);
    });
  });
  p.at(0, -147, 0, () => factory(p, '#91d766'));
  p.at(0, 147, Math.PI, () => factory(p, '#bd95fb'));
  for (const side of [-1, 1]) p.at(side * 146, 0, 0, () => {
    p.plate(-38, -61, 76, 122, pale, 9);
    p.rect(-32, -55, 64, 110, shadow, 4, 3);
    p.stripe(-28, -52, 56, 8);
    p.stripe(-28, 44, 56, 8);
    p.stroke('M-23 -30L23 30M23 -30L-23 30', slate, 5);
  });
  dome(p);
}

function wing(p: Shop, farm: boolean, built: number, active: number) {
  p.plate(-22, -284, 44, 49, pale, 4);
  p.rect(-14, -256, 28, 21, slate, 3, 2);
  p.rect(-9, -247, 18, 6, ice, 2);
  p.path('M-39 -265L-48 -342L-37 -355H37L48 -342L39 -265L24 -254H-24Z', shadow, 5);
  p.plate(-39, -346, 78, 80, farm ? '#75bd89' : pale, 11, 4);
  if (farm) {
    p.rect(-32, -340, 64, 66, '#163f43', 8, 3);
    // Each of the four hothouse wings fills up to eight visible beds.
    for (let i = 0; i < Math.min(built, 8); i++) {
      const x = i % 2 ? 15 : -15;
      const y = -322 + Math.floor(i % 4 / 2) * 30;
      rosette(p, x, y, 0.6, y * 5 + x);
      if (i >= 4) rosette(p, x - 6, y + 7, 0.39, i * 11);
      if (i >= active) p.rect(x - 14, y - 14, 28, 28, '#10293899', 6);
    }
    p.stroke('M-30 -308H30M0 -340V-276', ice, 3);
    p.stroke('M-27 -319V-332H-14', ivory, 3);
    p.rect(-16, -266, 32, 9, active ? turquoise : slate, 3, 3);
  } else {
    p.plate(-32, -337, 64, 45, '#3c5e88', 6, 3);
    p.rect(-23, -331, 46, 32, '#ddebe7', 8, 3);
    for (let floor = 0; floor < Math.min(4, Math.ceil(built / 4)); floor++)
      p.rect(-20, -327 + floor * 7, 40, 5.5, '#e77a42', 1);
    p.rect(-28, -287, 56, 15, navy, 3);
    for (let j = 0; j < Math.min(built, 16); j++)
      p.rect(-26 + 6.6 * (j % 8), j < 8 ? -285 : -279, 5, 5, j < active ? gold : slate, 1);
    p.plate(-11, -268, 22, 15, orange, 3, 2);
  }
  for (const x of [-33, 33]) p.stud(x, -339);
}

function site(p: Shop, planting: boolean, supplied: number) {
  p.plate(-25, -275, 50, 32, slate, 4);
  p.rect(-37, -340, 74, 73, '#264053', 3, 5);
  p.stroke('M-34 -267L34 -338M34 -267L-34 -338', pale, 7);
  for (const x of [-39, 30]) p.plate(x, -349, 10, 90, gold, 2);
  p.stripe(-34, -350, 68, 10);
  p.stripe(-34, -270, 68, 10);
  if (supplied) {
    const h = 63 * supplied;
    p.rect(-28, -275 - h, 56, h, planting ? '#93d862' : pale, 3, 2);
  }
}

// One cached station. No cache keys per tick, account, resident or cargo pile.
let platform: { key: string; image: HTMLCanvasElement } | undefined;
function structure(town: TownArt) {
  const { homes, population } = town;
  const plan = planOf(town);
  const key = [Math.min(homes, 192), Math.min(population, homes, 192), plan.farms,
    plan.working, plan.homes, plan.farm].join('/');
  if (platform?.key === key) return platform.image;
  const image = platform?.image ?? document.createElement('canvas');
  image.width = image.height = 1600;
  const c = image.getContext('2d')!;
  c.translate(800, 800);
  c.scale(2, 2);
  const p = new Shop(c);
  foundation(p);
  const n = plan.houses, f = Math.min(4, plan.farms);
  const housing = (i: number) => radial(i % 4, [1, 0, 3][Math.floor(i / 4)]);
  const farm = (i: number) => radial(i, 2);
  const windows = (total: number, i: number) => Math.floor(total / 48) * 4 + Math.min(4, Math.max(0, total % 48 - i * 4));
  for (let i = 0; i < n; i++)
    p.at(0, 0, housing(i), () => wing(p, false, windows(homes, i), windows(Math.min(homes, population), i)));
  for (let i = 0; i < f; i++) p.at(0, 0, farm(i), () =>
    wing(p, true, Math.ceil((plan.farms - i) / 4), Math.ceil((plan.working - i) / 4)));
  for (const planting of [true, false]) {
    const supplied = planting ? plan.farm : plan.homes;
    if (supplied === null) continue;
    const index = planting ? plan.farms : n + plan.tall;
    const angle = planting ? farm(index % 4) : housing(index % 12);
    p.at(0, 0, angle, () => {
      if (planting ? index >= 4 : index >= 12) {
        // An extension to an established wing, outside the occupied bays.
        p.c.translate(0, -245);
        p.c.scale(0.45, 0.4);
      }
      site(p, planting, supplied);
    });
  }
  platform = { key, image };
  return image;
}

export function colonyMark(c: Pen, x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.scale(r / 128, r / 128);
  box(c, -126, -26, 252, 52, gold, 9);
  box(c, -26, -126, 52, 252, gold, 9);
  dome(new Shop(c));
  c.restore();
}

export function drawColony(c: Pen, x: number, y: number, r: number, tick: number, town: TownArt) {
  if (r <= 0) return;
  if (r < 32) return colonyMark(c, x, y, r);
  c.save();
  c.translate(x, y);
  c.drawImage(structure(town), -r, -r, 2 * r, 2 * r);
  c.scale(r / 400, r / 400);
  for (const good of ['cultures', 'lattice'] as const) {
    const side = good === 'cultures' ? -1 : 1;
    // Recent output lights the refinery. Only unsold goods appear on the dock.
    if (town.makes?.[good]) {
      disc(c, 0, side * 147, 13, mint);
      const a = tick * 0.29;
      disc(c, 9 * Math.cos(a), side * 147 + 9 * Math.sin(a), 4, ink);
    }
    const count = Math.min(4, town.stock[good] ?? 0);
    for (let i = count - 1; i >= 0; i--) cargo(c, good, side * 146, (i - (count - 1) / 2) * 13, 47);
  }
  if (town.short?.includes('food') || town.short?.includes('water')) {
    const water = town.short.includes('water');
    disc(c, 74, -75, 28, ink);
    disc(c, 74, -75, 24, coral);
    cargo(c, water ? 'water' : 'food', 74, -75, 34);
    line(c, ink, 5, 57, -59, 91, -91);
  }
  // TownView contains counts, no paths or identities. A sample of settled
  // residents walks the ring. No transfer, bot, carried item or job is implied.
  if (r >= 110) {
    const visible = Math.min(24, town.population);
    for (let i = 0; i < visible; i++) {
      const active = i * town.population < town.healthy * visible;
      const a = tau * i / visible + (active ? tick * 0.006 : 0);
      const distance = active ? 219 : 234;
      const u = distance * Math.cos(a), v = distance * Math.sin(a);
      if (r < 158) {
        disc(c, u, v, 10, navy);
        disc(c, u, v, 7, active ? ivory : brass);
      } else {
        drawColonist(c, u, v, 39, tick, { looks: i + 19, doing: active ? 'walk' : 'idle' }, a + Math.PI / 2);
      }
    }
  }
  c.restore();
}

/** Existing map call convention. */
export function townArt(c: Pen, x: number, y: number, r: number, town: TownArt, tick: number) {
  drawColony(c, x, y, r, tick, town);
}
