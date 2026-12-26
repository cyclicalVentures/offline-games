import { CELL, MODULES, cellNumber, cellsOf, boxOf, onGrid, toHull, type ModuleDef, type ShipView } from '../../../src/games/belt-foundry/shared';

/**
 * A guess at how a fight between ships in sight would go, from nothing but what anybody can see of them.
 * It plays the fight through in half seconds with a simple picture of a ship: what stands in front of what,
 * which hits it takes to silence a gun or the cabin, what shields and interceptors stop. The work is
 * counted in steps, never in time, and there is no chance in it, so every phone gets the same answer.
 */

const defOf = (type: ShipView['modules'][number]['type']) => MODULES[type] as ModuleDef;
const WORKS = 0.3;

export interface Tuning {
  /** Energy a second that bots bring to one shield at most. */
  haul: number;
  /** Share of a reactor's store that is there when a fight begins. */
  stored: number;
  /** Half seconds it looks ahead. */
  steps: number;
  /** Seconds until guns are manned and in range. */
  open: number;
  /** Seconds a cell more of range is worth when both close in. */
  reach: number;
  /** Repairs, in points of strength a second for the module under fire. */
  mend: number;
}
export const TUNING: Tuning = { haul: 100, stored: 0.7, steps: 240, open: 3, reach: 0.04, mend: 0 };

interface Gun {
  damage: number;
  reload: number;
  beam: boolean;
  timer: number;
  up: boolean;
}
interface Mark {
  /** The gun that falls silent with it, or null for the cabin. */
  gun: Gun | null;
  module: number;
  /** Strength of everything a shot meets first, and at the end of the module itself down to where it stops. */
  layers: number[];
  shields: Shield[];
}
interface Shield {
  energy: number;
  most: number;
  each: number;
}
interface Force {
  guns: Gun[];
  marks: Mark[];
  shields: Shield[];
  interceptors: number[];
  /** Energy waiting in reactors, and made in half a second. */
  pool: number;
  output: number;
  delay: number;
}

/** Modules on a straight way in to one of them, outermost first, without that one. `ux`, `uy` point outwards on the hull. */
export function layersTo(ship: ShipView, at: ReadonlyMap<number, number>, module: number, ux: number, uy: number): number[] {
  const { x, y, w, h } = boxOf(ship.modules[module]);
  const cx = x + w / 2,
    cy = y + h / 2;
  const met: number[] = [];
  for (let far = 0; far < 32; far += 0.5) {
    const px = Math.floor(cx + ux * far),
      py = Math.floor(cy + uy * far);
    if (!onGrid(px, py)) break;
    const id = at.get(cellNumber(px, py));
    if (id !== undefined && id !== module && met.at(-1) !== id && !met.includes(id)) met.push(id);
  }
  return met.reverse();
}
export function gridOf(ship: ShipView): Map<number, number> {
  const at = new Map<number, number>();
  for (const [id, m] of Object.entries(ship.modules)) for (const c of cellsOf(m)) at.set(cellNumber(c.x, c.y), Number(id));
  return at;
}
/** Which way the shots come from, on the hull of the target. One that can shoot back turns its guns that way. */
function sideOf(ship: ShipView, from: { x: number; y: number }) {
  const gun = Object.values(ship.modules).find((m) => m.health >= 30 && defOf(m.type).weapon?.damage);
  if (gun) return [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }][gun.rot];
  const p = toHull(ship, ship.pivot, from);
  const dx = p.x - ship.pivot.x,
    dy = p.y - ship.pivot.y;
  const long = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  return { x: dx / long, y: dy / long };
}
/** Seconds these guns take to get through some layers when nothing stops them. */
const secondsFor = (layers: readonly number[], guns: readonly Gun[]) =>
  layers.reduce((sum, hp) => sum + hp / Math.max(0.01, guns.reduce((n, g) => n + (g.up ? Math.min(g.damage, hp) / g.reload : 0), 0)), 0);

function forceOf(ship: ShipView, foe: ShipView, t: Tuning): Force {
  const list = Object.entries(ship.modules).map(([id, m]) => ({ id: Number(id), ...m, def: defOf(m.type), hp: (m.health * defOf(m.type).integrity) / 100 }));
  const works = list.filter((m) => m.health >= 30);
  const crew = works.reduce((n, m) => n + (m.def.bots ?? 0), 0);
  const reactors = works.filter((m) => m.def.reactor).length;
  // Bots that stay free to carry things, a pilot and the reactors come first. See core/crew.
  let posts = crew - Math.max(2, Math.floor(crew * 0.35)) - 1 - reactors;
  const guns: Gun[] = [];
  const of = new Map<number, Gun>();
  const shields: (Shield & { x: number; y: number; r: number })[] = [];
  const interceptors: number[] = [];
  for (const m of works) {
    const { weapon, shield } = m.def;
    if (!weapon && !shield) continue;
    posts -= m.def.posts!.length;
    if (posts < 0) break;
    if (weapon?.damage) {
      const gun = { damage: weapon.damage, reload: weapon.reload, beam: weapon.kind === 'beam', timer: 0, up: true };
      guns.push(gun);
      of.set(m.id, gun);
    } else if (weapon) interceptors.push(0);
    else {
      const { x, y, w, h } = boxOf(m);
      shields.push({ energy: m.def.energy!.store, most: m.def.energy!.store, each: shield!.energyPerDamage, x: x + w / 2, y: y + h / 2, r: shield!.radius / CELL });
    }
  }
  const at = gridOf(ship);
  const { x: ux, y: uy } = sideOf(ship, foe);
  const byId = new Map(list.map((m) => [m.id, m]));
  const mark = (id: number, gun: Gun | null): Mark => {
    const m = byId.get(id)!;
    const { x, y, w, h } = boxOf(m);
    const before = layersTo(ship, at, id, ux, uy);
    // A shield covers the place where a shot lands: the outermost module that still stands.
    const first = byId.get(before[0] ?? id)!;
    const b = boxOf(first);
    void x, y, w, h;
    return {
      gun,
      module: id,
      layers: [...before.map((o) => byId.get(o)!.hp), Math.max(1, m.hp - m.def.integrity * WORKS)],
      shields: shields.filter((s) => (s.x - b.x - b.w / 2) ** 2 + (s.y - b.y - b.h / 2) ** 2 <= s.r * s.r),
    };
  };
  const marks = [...of].map(([id, gun]) => mark(id, gun));
  const cabin = works.find((m) => m.type === 'command');
  if (cabin) marks.push(mark(cabin.id, null));
  const range = Math.max(0, ...works.map((m) => (m.def.weapon?.damage ? m.def.weapon.range / CELL : 0)));
  return { guns, marks, shields, interceptors, pool: reactors * 1500 * t.stored, output: reactors * 45, delay: Math.max(0, t.open - range * t.reach) };
}

/** The order in which guns fall silent soonest: the cabin alone, or one gun after the other. Returns marks still to do. */
function orderOf(target: Force, guns: readonly Gun[]): Mark[] {
  const open = target.marks.filter((m) => m.gun?.up !== false);
  const cabin = open.find((m) => !m.gun);
  const rest = open.filter((m) => m.gun).map((m) => ({ m, time: secondsFor(m.layers, guns), hits: m.gun!.damage / m.gun!.reload }));
  rest.sort((a, b) => b.hits / b.time - a.hits / a.time);
  let at = 0,
    harm = 0;
  for (const r of rest) {
    at += r.time;
    harm += r.hits * at;
  }
  const all = rest.reduce((n, r) => n + r.hits, 0);
  if (cabin && (!rest.length || secondsFor(cabin.layers, guns) * all <= harm)) return [cabin];
  return rest.map((r) => r.m);
}

export interface Forecast {
  /** From -1, they win without a scratch, to 1, we do. 0 when nobody does. */
  score: number;
  seconds: number;
  /** The module of theirs to go for first, and what is in front of it. */
  aim: number | null;
}
export function foresee(we: ShipView, they: ShipView, t: Tuning = TUNING): Forecast {
  const a = forceOf(we, they, t),
    b = forceOf(they, we, t);
  const plan = [orderOf(b, a.guns), orderOf(a, b.guns)];
  const aim = plan[0][0]?.module ?? null;
  const sides = [a, b];
  const work = plan.map((marks) => marks.reduce((n, m) => n + m.layers.reduce((x, y) => x + y, 0), 0));
  const done = [0, 0];
  const over = [false, false];
  let step = 0;
  for (; step < t.steps && !over[0] && !over[1]; step++) {
    const now = step / 2;
    for (const f of sides) {
      f.pool += f.output;
      for (const s of f.shields) {
        const n = Math.min(t.haul / 2, s.most - s.energy, f.pool);
        s.energy += n;
        f.pool -= n;
      }
      for (let i = 0; i < f.interceptors.length; i++) f.interceptors[i] -= 0.5;
    }
    // Both fire before either suffers.
    const hits = [0, 1].map((i) => {
      const { guns, delay } = sides[i];
      if (now < delay) return [];
      return guns.filter((g) => {
        if (!g.up) return false;
        g.timer -= 0.5;
        if (g.timer > 0) return false;
        g.timer = g.reload;
        return true;
      });
    });
    for (const i of [0, 1]) {
      const foe = sides[1 - i];
      for (const gun of hits[i]) {
        const [mark] = plan[i];
        if (!mark) break;
        if (!gun.beam) {
          const free = foe.interceptors.findIndex((n) => n <= 0);
          if (free >= 0) {
            foe.interceptors[free] = 1.5;
            continue;
          }
        }
        let { damage } = gun;
        for (const s of mark.shields) {
          const n = Math.min(damage, s.energy / s.each);
          s.energy -= n * s.each;
          damage -= n;
        }
        if (damage <= 0) continue;
        const hit = Math.min(damage, mark.layers[0]);
        mark.layers[0] -= hit;
        done[i] += hit;
        if (mark.layers[0] > 0) continue;
        mark.layers.shift();
        if (mark.layers.length) continue;
        plan[i].shift();
        if (mark.gun) mark.gun.up = false;
        if (!mark.gun || !plan[i].length) over[1 - i] = true;
        else plan[i] = orderOf(foe, sides[i].guns);
      }
    }
  }
  const left = [1 - done[1] / Math.max(1, work[1]), 1 - done[0] / Math.max(1, work[0])].map((n) => Math.max(0.02, n));
  if (!sides[0].guns.length && !sides[1].guns.length) return { score: 0, seconds: step / 2, aim };
  const score = over[0] === over[1] ? (over[0] ? 0 : Math.max(-0.2, Math.min(0.2, left[0] - left[1]))) : over[1] ? left[0] : -left[1];
  return { score, seconds: step / 2, aim };
}
