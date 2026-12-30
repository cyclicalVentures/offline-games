import { distance, isProject } from '../shared';
import { STEEL } from './bag';
import { defOf, hullOf, planOf, shotEnergy, working } from './hull';
import { BRACE, ENGAGED, RANK } from './rules';
import type { Bot, Hull, Part, State } from './state';

/** Bots standing at their posts, by part. Counted once at the start of every step. */
const counts = new WeakMap<State, { tick: number; at: Map<number, number> }>();
export function countPosts(state: State) {
  const at = new Map<number, number>();
  for (const corp of state.corps)
    for (const { job } of corp.bots)
      if (job?.task === 'operate' && job.step === 'working' && 'part' in job.to)
        at.set(job.to.part, (at.get(job.to.part) ?? 0) + 1);
  counts.set(state, { tick: state.tick, at });
}
export function staffed(state: State, part: Part): number {
  let known = counts.get(state);
  if (known?.tick !== state.tick) {
    countPosts(state);
    known = counts.get(state)!;
  }
  return known.at.get(part.id) ?? 0;
}
/** The same minimum applies when scheduling operators and running the room. */
export function fewest(part: Part) {
  const def = defOf(part);
  return def.minimumCrew ?? def.posts?.length ?? 0;
}
/** Whole, switched on and with enough bots at its posts. A bot on its way does not count. */
export const manned = (state: State, part: Part) => working(part) && staffed(state, part) >= fewest(part);
/** Manned and with energy left in its store. */
export const operating = (state: State, part: Part) => manned(state, part) && part.energy > 0 && !part.fab?.work?.paused;

export const inFight = (state: State, hull: Hull) =>
  hull.target !== null || (!!hull.provoked && state.tick - hull.provoked.tick < ENGAGED);
/** Its shields are wanted: in a fight, and wherever bolts from the quasar can strike, before the first one does. */
export const braced = (state: State, hull: Hull) => {
  const { quasar } = state.world;
  return inFight(state, hull) || (!!quasar && distance(hull.x, hull.y, quasar.x, quasar.y) < quasar.reach + BRACE);
};
/** The ship takes orders: someone sits at a working command module that has energy. */
export const piloted = (state: State, hull: Hull) => planOf(hull).commands.some((c) => operating(state, c));

/** Bots at a post must not be sent away from these for anything else. */
export const vital = (part: Part) => part.type === 'command' || !!defOf(part).reactor;

/** Base value of starting productive work, before the player's priority. */
export const PRODUCTION = 1000;

/** How much a module needs its operators now. Null when they would have nothing to do. */
export function staffScore(state: State, hull: Hull, part: Part): number | null {
  if (!working(part)) return null;
  if (part.fab?.queue?.paused || part.fab?.work?.paused) return null;
  const def = defOf(part);
  const rank = RANK[part.priority];
  if (part.type === 'command') return 5000;
  if (def.reactor) return 4000 + rank;
  if (def.weapon || def.shield) {
    if (!(def.shield ? braced : inFight)(state, hull)) return null;
    // An empty gun has no use for its operator until somebody brings what it needs.
    const steel = def.weapon?.steel ?? 0;
    return part.energy >= (def.weapon ? shotEnergy(part.type) : 1) && (!steel || part.input![STEEL] >= steel) ? 3500 + rank : 1000 + rank;
  }
  if (isProject(part.type)) return 3000 + rank;
  if (def.sight) return 600 + rank;
  const has = part.energy > 0;
  if (def.drill) return has && (part.dig || part.busy > state.tick) ? PRODUCTION + rank : null;
  if (def.fab) return has && (part.fab!.left > 0 || part.busy > state.tick) ? PRODUCTION + rank : null;
  return 500 + rank;
}

/** Bots that live on a hull. */
export const crewOf = (state: State, hull: Hull): Bot[] =>
  state.corps[hull.owner].bots.filter((b) => b.home === hull.id);
export const homeOf = (state: State, bot: Bot) => hullOf(state, bot.home);
