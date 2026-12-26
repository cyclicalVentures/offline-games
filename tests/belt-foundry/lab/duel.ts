import {
  CELL,
  MODULES,
  TURN,
  distance,
  isBeam,
  isProtected,
  wrapHeading,
  type Command,
  type ModuleDef,
  type Placed,
  type Stock,
  type View,
} from '../../../src/games/belt-foundry/shared';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../../src/games/belt-foundry/core/bag';
import { hurt } from '../../../src/games/belt-foundry/core/damage';
import { planOf, shotEnergy, steerable, working } from '../../../src/games/belt-foundry/core/hull';
import { assemble } from '../../../src/games/belt-foundry/core/match';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { blockedAt, shapeOf } from '../../../src/games/belt-foundry/core/physics';
import { oreIn } from '../../../src/games/belt-foundry/core/rocks';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { staffed } from '../../../src/games/belt-foundry/core/staff';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { Scene } from '../scene';
import { cost } from './ships';

/** One fight between two ships in a place that a seed picks on a real map. Both sides give ordinary orders from their own view. */

/** Numbers that a seed leads to. Only for setting fights up, never part of the game. */
export function dice(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Leads one ship. It gets the view of its seat every 20 ticks, like a rival, and answers with commands. */
export interface Captain {
  (view: View, me: number, them: number): Command[];
}
export interface Side {
  modules: readonly Placed[];
  captain: () => Captain;
  cargo?: Stock;
  /** Share of its modules that are damaged already, or 0. */
  worn?: number;
}
export interface SideReport {
  /** Shots fired, and what the working guns could have fired since the first one of this side. */
  shots: number;
  possible: number;
  /** Shots that hit, were stopped by a shield, an interceptor or something in between, or went past. */
  hits: number;
  shielded: number;
  intercepted: number;
  blocked: number;
  missed: number;
  /** Damage its shots did to modules, and that its own shields took. */
  dealt: number;
  soaked: number;
  /** Shots of this side that hit a module other than the one aimed at. */
  strays: number;
  /** Units of steel and of energy that went into guns and shields. */
  steel: number;
  energy: number;
  /** Share of posts at guns and shields with a bot at it, of all ticks of the fight in which the module worked. */
  posts: number;
  /** Share of the fight in which a gun had no energy or no steel for a shot, or a shield was empty. */
  dry: number;
  bots: number;
  botsLost: number;
  lost: number;
  /** Value of what is gone, in credits: modules shot away, and the share of strength the others lost. */
  value: number;
  /** Seconds until the first shot, the first hit on the other side and the first own module gone, or -1. */
  first: number;
  firstHit: number;
  firstLost: number;
  left: number;
}
export interface DuelReport {
  seed: number;
  swap: boolean;
  far: number;
  winner: 'a' | 'b' | 'none';
  /** It ended because this side is silent, got away, or nobody won in time. */
  how: 'guns' | 'cabin' | 'away' | 'time' | 'both';
  seconds: number;
  sides: [SideReport, SideReport];
  audit: number;
}
export interface DuelPlan {
  seed: number;
  a: Side;
  b: Side;
  /** The ships swap seat, place and heading. */
  swap?: boolean;
  /** Only the seats swap, to see what those do by themselves. */
  seats?: boolean;
  minutes?: number;
}
const defOf = (type: Placed['type']) => MODULES[type] as ModuleDef;
const able = (hull: Hull | undefined, state: State): 'yes' | 'guns' | 'cabin' => {
  if (!hull || !state.hulls.includes(hull) || !steerable(hull)) return 'cabin';
  return planOf(hull).guns.some(working) ? 'yes' : 'guns';
};
export const blank = (): SideReport => ({
  shots: 0,
  possible: 0,
  hits: 0,
  shielded: 0,
  intercepted: 0,
  blocked: 0,
  missed: 0,
  dealt: 0,
  soaked: 0,
  strays: 0,
  steel: 0,
  energy: 0,
  posts: 0,
  dry: 0,
  bots: 0,
  botsLost: 0,
  lost: 0,
  value: 0,
  first: -1,
  firstHit: -1,
  firstLost: -1,
  left: 0,
});

/** Watches a ship through a fight. Also used in whole matches. */
export class Watch {
  readonly report = blank();
  private known: Map<number, { type: Placed['type']; hp: number }>;
  private readonly whole: number;
  private seen = new Map<number, string>();
  private wanted = 0;
  private stood = 0;
  private looks = 0;
  private empty = 0;
  constructor(
    readonly state: State,
    readonly hull: Hull,
    private readonly begin = state.tick,
  ) {
    this.known = new Map(hull.parts.map((p) => [p.id, { type: p.type, hp: p.hp }]));
    this.whole = hull.parts.reduce((n, p) => n + p.hp, 0);
    this.report.bots = state.corps[hull.owner].bots.filter((b) => b.home === hull.id).length;
  }
  /** Call after every tick. */
  tick() {
    const { state, hull, report: r } = this;
    const now = (state.tick - this.begin) / 10;
    for (const s of state.shots) {
      if (s.weapon === 'interceptor' || s.from.hull !== hull.id) continue;
      const w = defOf(s.weapon).weapon!;
      // A beam is one shot for as long as it shines. Here every tick of it counts as its share of a full one.
      const beam = isBeam(s.weapon);
      const was = this.seen.get(s.id);
      if (beam && was === String(s.lands)) continue;
      const n = beam ? 0.1 / w.reload : 1;
      if (beam || was === undefined) {
        r.shots += n;
        r.steel += w.steel * n;
        r.energy += w.energy * n;
        if (r.first < 0) r.first = now;
      }
      if (!beam && was === s.result) continue;
      this.seen.set(s.id, beam ? String(s.lands) : s.result);
      if (s.result === 'flying') continue;
      if (s.result === 'hit') {
        r.hits += n;
        if (r.firstHit < 0) r.firstHit = now;
        if (s.struck && s.struck.part !== s.target.part) r.strays += n;
      } else if (s.result === 'shielded') r.shielded += n;
      else if (s.result === 'intercepted') r.intercepted += n;
      else if (s.result === 'blocked') r.blocked += n;
      else r.missed += n;
    }
    const alive = state.hulls.includes(hull);
    const parts = new Map(alive ? hull.parts.map((p) => [p.id, p]) : []);
    for (const [id, was] of this.known) {
      const part = parts.get(id);
      if (part) continue;
      this.known.delete(id);
      r.lost++;
      r.value += cost(was.type);
      if (r.firstLost < 0) r.firstLost = now;
    }
    if (!alive) return;
    const { guns, shields } = planOf(hull);
    if (r.first >= 0) for (const gun of guns) if (working(gun)) r.possible += 0.1 / defOf(gun.type).weapon!.reload;
    if (state.tick % 5) return;
    for (const part of [...guns, ...shields]) {
      if (!working(part)) continue;
      const { posts, weapon, shield } = defOf(part.type);
      this.wanted += posts!.length;
      this.stood += Math.min(posts!.length, staffed(state, part));
      this.looks++;
      const short = weapon ? part.energy < shotEnergy(part.type) || (weapon.steel > 0 && (part.input?.reduce((a, b) => a + b, 0) ?? 0) < weapon.steel) : part.energy < shield!.energyPerDamage * 20;
      if (short) this.empty++;
    }
  }
  end(): SideReport {
    const { state, hull, report: r } = this;
    const alive = state.hulls.includes(hull);
    let left = 0;
    if (alive)
      for (const p of hull.parts) {
        left += p.hp;
        const full = defOf(p.type).integrity;
        if (this.known.has(p.id)) r.value += (cost(p.type) * (full - p.hp)) / full;
      }
    r.left = left / this.whole;
    r.botsLost = r.bots - (alive ? state.corps[hull.owner].bots.filter((b) => b.home === hull.id).length : 0);
    r.posts = this.stood / Math.max(1, this.wanted);
    r.dry = this.empty / Math.max(1, this.looks);
    return r;
  }
}

/** Takes the ships everybody starts with off the map, and what is in them out of the books. */
function clear(scene: Scene, hull: Hull) {
  const { state } = scene;
  scene.strip(hull);
  for (const part of hull.parts) {
    pour(state.ledger.start, part.made, -1);
    scene.drain(part);
  }
  state.hulls = state.hulls.filter((h) => h !== hull);
  state.corps[hull.owner].bots = state.corps[hull.owner].bots.filter((b) => b.home !== hull.id);
}

/** Two ships on a real map, near rocks, with nobody else about. */
export function setUp({ seed, a, b, swap = false, seats = false }: DuelPlan) {
  const roll = dice(seed);
  const scene = new Scene({ players: 2, seed: 1 + (seed % 97), empty: false });
  const { state } = scene;
  for (const hull of [...state.hulls]) clear(scene, hull);
  const far = Math.round((35 + 70 * roll()) * CELL);
  const angle = Math.floor(roll() * TURN);
  const turned = [0, 1].map(() => Math.floor((roll() + roll() - 1) * TURN * 0.5));
  const rocks = state.rocks.filter((r) => !isProtected(state.world, r));
  const poses = { x: 0, y: 0 };
  const sides = [a, b];
  // Place one belongs to seat 0 unless they swap.
  const seatOf = (side: number) => (swap !== seats ? 1 - side : side);
  const placeOf = (side: number) => (swap ? 1 - side : side);
  const hulls = sides.map(({ modules, cargo = { steel: 120 } }, side) => {
    const hull = assemble(state, seatOf(side), 'Duel', modules, cargo);
    for (const part of hull.parts) pour(state.ledger.start, part.made);
    pour(state.ledger.start, bag(cargo));
    Object.assign(hull, { stance: 'defend', collect: false });
    return hull;
  });
  for (let i = 0; ; i++) {
    if (i > 400) throw Error('No room for seed ' + seed);
    const rock = rocks[Math.floor(roll() * rocks.length)];
    const way = roll() * 2 * Math.PI,
      off = (18 + 45 * roll()) * CELL;
    poses.x = Math.round(rock.x + Math.cos(way) * off);
    poses.y = Math.round(rock.y + Math.sin(way) * off);
    const half = far / 2,
      ux = Math.cos((angle * 2 * Math.PI) / TURN),
      uy = Math.sin((angle * 2 * Math.PI) / TURN);
    const spots = [-1, 1].map((s) => ({ x: Math.round(poses.x + ux * half * s), y: Math.round(poses.y + uy * half * s) }));
    if (spots.some((s) => isProtected(state.world, s) || distance(s.x, s.y, 0, 0) > state.world.radius * 0.95)) continue;
    hulls.forEach((hull, side) => {
      const place = placeOf(side);
      // Facing the other one, and then turned away by as much as the dice say.
      Object.assign(hull, spots[place], { heading: wrapHeading(angle + (place ? TURN / 2 : 0) + turned[place]) });
    });
    if (hulls.every((h) => !blockedAt(state, h, shapeOf(h)))) break;
  }
  sides.forEach(({ worn = 0 }, side) => {
    const hull = hulls[side];
    if (worn) for (const part of [...hull.parts]) if (roll() < worn && roll() < 0.9) hurt(state, hull, part, Math.floor(part.hp * roll() * 0.65), hull);
  });
  // Rocks out of reach only take time.
  const near = state.rocks.filter((r) => distance(r.x, r.y, poses.x, poses.y) <= 260 * CELL);
  for (const rock of state.rocks) if (!near.includes(rock)) pour(state.ledger.start, oreIn(rock), -1);
  state.rocks = near;
  state.arrivals = [];
  return { scene, state, hulls, far };
}

export function duel(plan: DuelPlan): DuelReport {
  const { state, hulls, far } = setUp(plan);
  const { seed, a, b, swap = false, minutes = 4 } = plan;
  const captains = [a.captain(), b.captain()];
  // Everybody finds their post first. Without a pilot a ship sees only 45 cells far, and a fight would be off
  // before it began for the ship whose pilot has the longer way.
  for (let i = 0; i < 60; i++) step(state);
  const begin = state.tick;
  const watches = hulls.map((h) => new Watch(state, h, begin));
  let down: [number, number] = [0, 0];
  let winner: DuelReport['winner'] = 'none',
    how: DuelReport['how'] = 'time';
  while (state.tick - begin < minutes * 600) {
    hulls.forEach((hull, i) => {
      // The same rhythm as in core/rivals: one look every 20 ticks, seats a little apart.
      if ((state.tick + hull.owner * 7) % 20 || !state.hulls.includes(hull)) return;
      for (const command of captains[i](viewFor(state, hull.owner), hull.id, hulls[1 - i].id)) perform(state, hull.owner, command);
    });
    const shields = hulls.map((h) => new Map(planOf(h).shields.map((p) => [p, p.energy])));
    const hp = hulls.map((h) => h.parts.reduce((n, p) => n + p.hp, 0));
    step(state);
    watches.forEach((w, i) => {
      w.tick();
      const lost = hp[i] - hulls[i].parts.reduce((n, p) => n + p.hp, 0);
      if (lost > 0) watches[1 - i].report.dealt += lost;
    });
    // Bots may bring a packet in the same tick, so this is a little less than what shields really took.
    shields.forEach((list, i) => {
      for (const [part, was] of list) if (part.energy < was) watches[i].report.soaked += (was - part.energy) / defOf(part.type).shield!.energyPerDamage;
    });
    const states = hulls.map((h) => able(h, state));
    down = down.map((n, i) => (states[i] === 'yes' ? 0 : n + 1)) as [number, number];
    if (down[0] >= 50 || down[1] >= 50) {
      const both = down[0] >= 50 === down[1] >= 50;
      winner = both ? 'none' : down[0] >= 50 ? 'b' : 'a';
      how = both ? 'both' : (states[down[0] >= 50 ? 0 : 1] as 'guns' | 'cabin');
      break;
    }
    if (state.tick % 10) continue;
    const apart = distance(hulls[0].x, hulls[0].y, hulls[1].x, hulls[1].y);
    const safe = hulls.map((h) => isProtected(state.world, h));
    const gone = apart > 150 * CELL || safe[0] || safe[1];
    if (!gone || states[0] !== 'yes' || states[1] !== 'yes') continue;
    // Whoever is on the way to its own start, or there, is the one that broke off. Following somebody is not.
    const fights = hulls.map((h) => {
      const end = h.route.at(-1);
      return !(end?.kind === 'move' && isProtected(state.world, end));
    });
    const left = safe[0] !== safe[1] ? (safe[0] ? 0 : 1) : fights[0] !== fights[1] ? (fights[0] ? 1 : 0) : -1;
    winner = left < 0 ? 'none' : left ? 'a' : 'b';
    how = 'away';
    break;
  }
  return {
    seed,
    swap,
    far: far / CELL,
    winner,
    how,
    seconds: (state.tick - begin) / 10,
    sides: watches.map((w) => w.end()) as [SideReport, SideReport],
    audit: problems(state).length,
  };
}