import { RAW, type ModuleType, type OwnShipView, type RivalDifficulty, type View } from '../../shared';
import { FRONTS, oreIn, shipWith } from './design';
import { GROWTH, WORKS, fit, planFor, type Step } from './growth';
import { needed } from './sights';
import type { Mind } from './survey';
import { ahead, progress } from './war';

/**
 * What a rival is after, from what it sees and remembers. Every goal gets points from 0 to 1000, and the one with the
 * most says what is built next. The limits below are fixed: no amount of points gets a rival past them, so nobody
 * stops racing to arm for ever.
 */
export type GoalKind = 'project' | 'industry' | 'ore' | 'defence' | 'raid';
export interface Goal {
  kind: GoalKind;
  since: number;
  /** When it last thought about it. */
  tick: number;
  /** The front it wants, how many steps of that come first, and after how many of the other steps. */
  front: number;
  early: number;
  after: number;
  /** The company it means to stop, or null. */
  prey: number | null;
}
export const newGoal = (): Goal => ({ kind: 'industry', since: 0, tick: -1e9, front: CALM, early: EARLY, after: AFTER, prey: null });

/** The front it builds without any reason. The first steps of that come once there are bots and energy for them. */
const CALM = 4;
const EARLY = 3;
const AFTER = 8;
/** Guns and shields need parts from the second kind of fabricator, which comes with this step. */
const MACHINES = 5;
/** Ticks between two thoughts, and points by which another goal has to be better. */
const AGAIN = 100;
const MARGIN = 80;
/** Guns, shields and armor are at most this share of all the ore in its ship, also when it has every reason to arm. */
const ARMS = 1 / 3;
/** Whoever shot at it is an enemy for this long, and it thinks this long of having been shot at just now. */
const HOT = 9000;
const JUST = 3000;

const tally = (modules: readonly { type: ModuleType }[]) => {
  const n: Partial<Record<ModuleType, number>> = {};
  for (const { type } of modules) n[type] = (n[type] ?? 0) + 1;
  return n;
};
const FRONT_TYPES = ['cannon', 'heavyCannon', 'shield', 'interceptor', 'plating'] as const;
const counts = FRONTS.map((_, i) => tally(shipWith(i)));
/** The strongest front of which a ship has everything, or -1. */
export function frontOf(ship: OwnShipView): number {
  const has = tally(Object.values(ship.modules));
  for (let i = FRONTS.length - 1; i >= 0; i--) if (FRONT_TYPES.every((t) => (has[t] ?? 0) >= (counts[i][t] ?? 0))) return i;
  return -1;
}
const ARMING = new Set<ModuleType>(['cannon', 'heavyCannon', 'beam', 'heavyBeam', 'shield', 'heavyShield', 'interceptor', 'plating', 'wedge']);
const oreOf = (list: readonly { type: ModuleType }[], test: (t: ModuleType) => boolean = () => true) => list.reduce((n, { type }) => (test(type) ? n + oreIn(type) : n), 0);
const PLAIN = planFor([]);
/** The steps before the project that a ship has, in a row. */
const worksOf = (ship: OwnShipView) => {
  const now = Object.values(ship.modules).map((m, i) => ({ type: m.type, x: m.x, y: m.y, rot: m.rot, id: i }));
  const { missing } = fit(now, PLAIN);
  const next = missing.find(({ modules }) => modules.some((m) => m.type !== 'corridor'));
  return next ? Math.min(WORKS, PLAIN.findIndex((s) => s.name === next.step.name)) : WORKS;
};

/** Thinks again every ten seconds, and says which plan its main ship follows. */
export function choose(view: View, mind: Mind, ship: OwnShipView, difficulty: RivalDifficulty = 'standard'): Step[] {
  const { goal } = mind;
  const { tick, corps, seat } = view;
  if (tick - goal.tick >= AGAIN) {
    const modules = Object.values(ship.modules);
    const works = worksOf(ship);
    const have = frontOf(ship);
    // Somebody with better guns is a reason to arm once they have used them. Before that, everybody would arm against everybody.
    const need = Math.min(FRONTS.length - 1, needed(view, mind, (owner) => tick - (mind.feuds[owner] ?? -1e9) < HOT));
    const shot = tick - Math.max(-1e9, ...Object.values(mind.feuds));
    const mine = progress(corps[seat]);
    // Whoever is furthest of those that have to be stopped, as long as it does not know them to be much too strong.
    const beats = (owner: number) => Object.values(mind.sights).every((s) => s.owner !== owner || s.need === null || s.need <= have + (progress(corps[owner]) >= 2 ? 2 : 0));
    const [prey = null] = (difficulty === 'relaxed' ? [] : Object.keys(corps))
      .map(Number)
      .filter((i) => ahead(view, i) && beats(i))
      .sort((a, b) => progress(corps[b]) - progress(corps[a]) || a - b);
    const building = modules.some((m) => PLAIN.slice(WORKS).some((s) => s.name === m.type));
    const points: Record<GoalKind, number> = {
      industry: works < WORKS ? 600 : 0,
      project: works < WORKS ? 100 : 500 + Math.round(100 * mine),
      // Something it needs is in no rock it knows of.
      ore: works === WORKS && RAW.some((g) => !Object.values(view.rocks).some((r) => r.ores.includes(g))) ? 650 : 0,
      // Once it builds the project, whoever finishes that first has won, and two heavy guns take as long as the warp core.
      defence: need > have && !building ? 420 + 40 * (need - have) + (shot < JUST ? 300 : 0) : 0,
      raid: prey !== null && have >= 0 ? 560 + Math.round(60 * progress(corps[prey])) : 0,
    };
    const best = (Object.keys(points) as GoalKind[]).reduce((a, b) => (points[b] > points[a] ? b : a));
    if (points[best] > points[goal.kind] + MARGIN || !points[goal.kind]) Object.assign(goal, { kind: best, since: tick });
    Object.assign(goal, { tick, prey });
    // What it has already it never takes back, and what it loses its bots build again.
    goal.front = building ? Math.max(have, 0) : Math.max(need, have, CALM);
    // Keep an existing bow intact. A quiet Expert yard can defer heavy armour
    // until the ship has seen armed competition or been attacked.
    if (difficulty === 'relaxed') goal.front = Math.max(have, 0, Math.min(1, need));
    if (difficulty === 'expert' && !building && shot >= HOT && tick - mind.met >= JUST) goal.front = Math.max(have, need, 1);
    if (goal.kind === 'defence') {
      // As many steps as are not too much for a ship of this size.
      const { steps } = FRONTS[goal.front];
      let arms = oreOf(FIRST, (t) => ARMING.has(t));
      const rest = oreOf(modules, (t) => !ARMING.has(t));
      goal.after = Math.max(MACHINES, works);
      goal.early = 0;
      for (const step of steps) {
        arms += oreOf(step.modules, (t) => ARMING.has(t));
        if (arms > (arms + rest) * ARMS) break;
        goal.early++;
      }
    } else Object.assign(goal, { early: Math.min(EARLY, FRONTS[goal.front].steps.length), after: AFTER });
  }
  return planFor(FRONTS[goal.front].steps, goal.after, goal.early);
}
const FIRST = GROWTH[0].modules;
