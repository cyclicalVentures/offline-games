import {
  ALL_ROUND,
  CELL,
  MODULES,
  STEPS,
  TURN,
  boxOf,
  cellNumber,
  cellsOf,
  crossesArc,
  onGrid,
  toHull,
  type Cell,
  type ModuleDef,
  type ShipView,
} from '../../shared';

/**
 * A guess at how a fight between ships in sight would go, from nothing but what anybody can see of them.
 * It plays the fight through in half seconds with a simple picture of a ship: what stands in front of what,
 * which hits it takes to silence a gun or the cabin, what shields and interceptors stop. The work is
 * counted in steps, never in time, and there is no chance in it, so every phone gets the same answer.
 */

export type Look = Pick<ShipView, 'x' | 'y' | 'pivot' | 'heading' | 'modules'>;
type Module = ShipView['modules'][number];
const defOf = (type: Module['type']) => MODULES[type] as ModuleDef;
/** Below this share of its strength a module does not work. */
const WORKS = 0.3;
/** Half a second, the step it thinks in. */
const HALF = 0.5;

export interface Tuning {
  /** Energy a second that bots bring to one shield at most. */
  haul: number;
  /** Share of a reactor's store that is there when a fight begins, and of what a battery room keeps. */
  stored: number;
  /** Half seconds it looks ahead. */
  steps: number;
  /** Bots that have to be left to carry things before more guns find somebody to man them. */
  carry: number;
  /** How much sooner the cabin has to fall than the guns are worth one by one. Shots at it meet more than one thinks. */
  cabin: number;
  /** How much more a single cell of armor in the way takes than its own strength. Shots do not all come in at the same cell. */
  spread: number;
}
export const TUNING: Tuning = { haul: 55, stored: 0.8, steps: 240, carry: 2, cabin: 4, spread: 2 };

interface Gun {
  /** Of one shot, or of a beam in half a second. */
  damage: number;
  reload: number;
  beam: boolean;
  timer: number;
  up: boolean;
}
interface Shield {
  energy: number;
  most: number;
  each: number;
}
/** One thing on the way in, and the shields a shot has to get through before it reaches that. */
interface Layer {
  hp: number;
  shields: Shield[];
}
/** Something worth aiming at. */
interface Mark {
  /** What falls silent with it: one gun, or all of a ship with its cabin. */
  guns: Gun[];
  cabin: boolean;
  ship: number;
  module: number;
  /** Everything a shot meets first, and at the end the module itself down to where it stops. */
  layers: Layer[];
}
interface Force {
  guns: Gun[];
  marks: Mark[];
  interceptors: number[];
  /** By ship: its shields, the energy waiting in reactors and battery rooms, and what they make in half a second. */
  ships: { shields: Shield[]; pool: number; output: number }[];
}

const middle = (m: Module): Cell => {
  const { x, y, w, h } = boxOf(m);
  return { x: x + w / 2, y: y + h / 2 };
};
/** Modules on a straight way in to one of them, outermost first, without that one. `out` points outwards on the hull. */
function layersTo(ship: Look, at: ReadonlyMap<number, number>, module: number, out: Cell): number[] {
  const { x, y } = middle(ship.modules[module]);
  const met: number[] = [];
  for (let far = 0; far < 32; far += 0.5) {
    const px = Math.floor(x + out.x * far),
      py = Math.floor(y + out.y * far);
    if (!onGrid(px, py)) break;
    const id = at.get(cellNumber(px, py));
    if (id !== undefined && id !== module && !met.includes(id)) met.push(id);
  }
  return met.reverse();
}
/** Which way the shots come from, on the hull of the target. One that can shoot back turns its guns that way. */
function sideOf(ship: Look, from: Cell): Cell {
  const guns = Object.values(ship.modules).filter((m) => m.health >= WORKS * 100 && defOf(m.type).weapon?.damage);
  const picky = guns.filter((m) => defOf(m.type).weapon!.arc < ALL_ROUND);
  const most = [0, 0, 0, 0];
  for (const m of picky.length ? picky : guns) most[m.rot] += defOf(m.type).weapon!.damage / defOf(m.type).weapon!.reload;
  if (guns.length) return STEPS[most.indexOf(Math.max(...most))];
  const p = toHull(ship, ship.pivot, from);
  const x = p.x - ship.pivot.x,
    y = p.y - ship.pivot.y;
  const long = Math.max(1, Math.sqrt(x * x + y * y));
  return { x: x / long, y: y / long };
}
const powerOf = (g: Gun) => (g.beam ? g.damage / HALF : g.damage / g.reload);
/** Seconds these guns take to get through some layers when nothing stops them. */
const secondsFor = (layers: readonly Layer[], guns: readonly Gun[]) =>
  layers.reduce((sum, { hp }) => sum + hp / Math.max(0.01, guns.reduce((n, g) => n + (g.up ? (g.beam ? powerOf(g) : Math.min(g.damage, hp) / g.reload) : 0), 0)), 0);

function add(force: Force, ship: Look, foe: Cell, index: number, t: Tuning) {
  const list = Object.entries(ship.modules).map(([id, m]) => ({ id: Number(id), m, def: defOf(m.type), hp: (m.health * defOf(m.type).integrity) / 100 }));
  const works = list.filter(({ m }) => m.health >= WORKS * 100);
  const reactors = works.filter(({ def }) => def.reactor);
  const cabin = works.find(({ m }) => m.type === 'command');
  // Somebody flies the ship and somebody sits at every reactor before anybody mans a gun, and a few always carry.
  let posts = cabin ? works.reduce((n, { def }) => n + (def.bots ?? 0), 0) - 1 - reactors.length - t.carry : 0;
  const guns = new Map<number, Gun>();
  const shields: (Shield & { at: Cell; radius: number; facing: number; arc: number })[] = [];
  for (const { id, m, def } of works) {
    const { weapon, shield } = def;
    if (!weapon && !shield) continue;
    posts -= def.posts!.length;
    if (posts < 0) break;
    if (weapon?.damage) {
      const beam = weapon.kind === 'beam';
      guns.set(id, { damage: beam ? (weapon.damage / weapon.reload) * HALF : weapon.damage, reload: beam ? HALF : weapon.reload, beam, timer: 0, up: true });
    } else if (weapon) force.interceptors.push(0);
    else shields.push({ energy: def.energy!.store, most: def.energy!.store, each: shield!.energyPerDamage, at: middle(m), radius: shield!.radius / CELL, facing: (m.rot * TURN) / 4, arc: shield!.arc });
  }
  const at = new Map<number, number>();
  for (const { id, m } of list) for (const c of cellsOf(m)) at.set(cellNumber(c.x, c.y), id);
  const out = sideOf(ship, foe);
  const byId = new Map(list.map((e) => [e.id, e]));
  /** Shields whose edge a shot crosses on its way to something. Cells times 100, so that rounding does no harm. */
  const over = (to: Cell) => {
    const big = (c: Cell) => ({ x: c.x * 100, y: c.y * 100 });
    const from = { x: to.x + out.x * 40, y: to.y + out.y * 40 };
    return shields.filter((s) => crossesArc(big(from), big(to), big(s.at), s.radius * 100, s.facing, s.arc));
  };
  const mark = (id: number, silences: Gun[], isCabin: boolean): Mark => {
    const { m, hp, def } = byId.get(id)!;
    const before = layersTo(ship, at, id, out).map((o) => byId.get(o)!);
    return {
      guns: silences,
      cabin: isCabin,
      ship: index,
      module: id,
      layers: [...before.map((b) => ({ hp: b.def.w * b.def.h === 1 ? b.hp * t.spread : b.hp, shields: over(middle(b.m)) })), { hp: Math.max(1, hp - def.integrity * WORKS), shields: over(middle(m)) }],
    };
  };
  for (const [id, gun] of guns) force.marks.push(mark(id, [gun], false));
  if (cabin) force.marks.push(mark(cabin.id, [...guns.values()], true));
  force.guns.push(...guns.values());
  const stores = works.reduce((n, { def }) => n + (def.reactor?.store ?? def.battery?.store ?? 0), 0);
  force.ships.push({ shields, pool: stores * t.stored, output: reactors.reduce((n, { def }) => n + def.reactor!.output * HALF, 0) });
}
function forceOf(ships: readonly Look[], foes: readonly Look[], t: Tuning): Force {
  const force: Force = { guns: [], marks: [], interceptors: [], ships: [] };
  ships.forEach((ship, i) => add(force, ship, foes[0], i, t));
  return force;
}

/** What to shoot at, in the order in which most fire stops soonest: of each ship its cabin, or one gun after the other. */
function orderOf(target: Force, guns: readonly Gun[], t: Tuning): Mark[] {
  const jobs: { m: Mark; time: number; hits: number }[] = [];
  const job = (m: Mark) => ({ m, time: secondsFor(m.layers, guns), hits: m.guns.reduce((n, g) => n + (g.up ? powerOf(g) : 0), 0) });
  const worth = (j: (typeof jobs)[0]) => j.hits / Math.max(0.01, j.time);
  const sort = (list: typeof jobs) => list.sort((a, b) => worth(b) - worth(a) || a.m.ship - b.m.ship || a.m.module - b.m.module);
  target.ships.forEach((_, ship) => {
    const own = target.marks.filter((m) => m.ship === ship && m.layers.length && (m.cabin || m.guns[0].up));
    const cabin = own.find((m) => m.cabin);
    const rest = sort(own.filter((m) => !m.cabin).map(job));
    let at = 0,
      harm = 0;
    for (const r of rest) {
      at += r.time;
      harm += r.hits * at;
    }
    const all = cabin && job(cabin);
    if (all && (!rest.length || (all.hits && all.time * all.hits * t.cabin <= harm))) jobs.push(all);
    else jobs.push(...rest);
  });
  return sort(jobs).map((j) => j.m);
}

export interface Forecast {
  /** From -1, they win without a scratch, to 1, we do. 0 when nobody does. */
  score: number;
  seconds: number;
  /** What to go for first: which of their ships, and the module. */
  aim: { ship: number; module: number } | null;
}
const RELOAD = MODULES.interceptor.weapon!.reload;
export function foresee(we: readonly Look[], they: readonly Look[], t: Tuning = TUNING): Forecast {
  const sides = [forceOf(we, they, t), forceOf(they, we, t)];
  const plan = [orderOf(sides[1], sides[0].guns, t), orderOf(sides[0], sides[1].guns, t)];
  const aim = plan[0][0] ? { ship: plan[0][0].ship, module: plan[0][0].module } : null;
  const work = plan.map((marks) => marks.reduce((n, m) => n + m.layers.reduce((x, l) => x + l.hp, 0), 0));
  const done = [0, 0];
  const over = sides.map((s) => !s.guns.length);
  if (over[0] && over[1]) return { score: 0, seconds: 0, aim };
  let step = 0;
  for (; step < t.steps && !over[0] && !over[1]; step++) {
    for (const f of sides) {
      for (const ship of f.ships) {
        ship.pool += ship.output;
        for (const s of ship.shields) {
          const n = Math.min(t.haul * HALF, s.most - s.energy, ship.pool);
          s.energy += n;
          ship.pool -= n;
        }
      }
      for (let i = 0; i < f.interceptors.length; i++) f.interceptors[i] -= HALF;
    }
    // Both fire before either suffers.
    const hits = sides.map(({ guns }) =>
      guns.filter((g) => {
        if (!g.up) return false;
        g.timer -= HALF;
        if (g.timer > 0) return false;
        g.timer = g.reload;
        return true;
      }),
    );
    for (const i of [0, 1]) {
      const foe = sides[1 - i];
      for (const gun of hits[i]) {
        const [mark] = plan[i];
        if (!mark) break;
        if (!gun.beam) {
          const free = foe.interceptors.findIndex((n) => n <= 0);
          if (free >= 0) {
            foe.interceptors[free] = RELOAD;
            continue;
          }
        }
        let { damage } = gun;
        const [layer] = mark.layers;
        for (const s of layer.shields) {
          const n = Math.min(damage, s.energy / s.each);
          s.energy -= n * s.each;
          damage -= n;
        }
        if (damage <= 0) continue;
        const hit = Math.min(damage, layer.hp);
        layer.hp -= hit;
        done[i] += hit;
        if (layer.hp > 0) continue;
        mark.layers.shift();
        if (mark.layers.length) continue;
        for (const g of mark.guns) g.up = false;
        over[1 - i] = !foe.guns.some((g) => g.up);
        plan[i] = orderOf(foe, sides[i].guns, t);
      }
    }
  }
  const seconds = step * HALF;
  const left = [1 - done[1] / Math.max(1, work[1]), 1 - done[0] / Math.max(1, work[0])].map((n) => Math.max(0.02, n));
  const score = over[0] === over[1] ? (over[0] ? 0 : Math.max(-0.2, Math.min(0.2, left[0] - left[1]))) : over[1] ? left[0] : -left[1];
  return { score, seconds, aim };
}
