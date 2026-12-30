import { GOODS, PACKET, isProject, type Blocker, type Status, type Supply } from '../shared';
import { BATCHES, BINS, KINDS, SHELF, STEEL } from './bag';
import { bestStore, freeIn, sources, storeFrom, takeable, type Claims } from './claims';
import { grows } from './colony/farms';
import { lineAt } from './storing';
import { covered, drillLine } from './combat';
import { drillOrder } from './drill-attack';
import { defOf, hullOf, planOf, shotEnergy, sound, steerable, working } from './hull';
import { hasInputs, hasSpace, haveOf, backlog } from './industry';
import { carriedIn, gets, serviceOf } from './moves';
import { isRock } from './physics';
import { PILES_KEPT } from './rules';
import { braced, crewOf, fewest, inFight, operating, staffScore, staffed } from './staff';
import { stored } from './store';
import type { Hull, Part, State } from './state';

/** Only a fully repaired room can be shown as movable in the builder. */
export const health = (part: Part) => Math.max(1, Math.floor((part.hp * 100) / defOf(part).integrity));

/** Whether anyone who lives on the hull gets to a part, along corridors or across a gap. */
export function reachable(hull: Hull, part: Part): boolean {
  const goals = serviceOf(hull, part);
  if (!goals.length) return false;
  const homes = planOf(hull).quarters;
  if (!homes.length) return true;
  return homes.some((q) => gets(hull, q, goals));
}
/** Whether bots can carry something from one part to another. */
export const linked = (hull: Hull, from: Part, to: Part) => gets(hull, from, serviceOf(hull, to));

/** Where the next packet of energy for a part is. */
export function energySupply(hull: Hull, part: Part, claims: Claims): Supply {
  if (claims.packetsIn.get(part.id)) return 'coming';
  const { reactors, batteries } = planOf(hull);
  // Nobody moves energy from one battery room to another.
  const full = [...(defOf(part).battery ? [] : batteries), ...reactors].filter((r) => r.energy >= PACKET);
  if (!full.length) return 'none';
  return full.some((r) => linked(hull, r, part)) ? 'waiting' : 'noRoute';
}
/** Where more of a good for a part is. */
export function goodSupply(hull: Hull, part: Part, good: number, claims: Claims): Supply {
  if (claims.into.get(part.id)?.[good]) return 'coming';
  const having = sources(hull).filter((p) => p !== part && takeable(p, good) > 0);
  if (!having.length) return 'none';
  return having.some((p) => linked(hull, p, part)) ? 'waiting' : 'noRoute';
}

/** What a module is doing, and everything that keeps it from working, worst first. */
export function statusOf(state: State, hull: Hull, part: Part, claims: Claims): Status {
  const def = defOf(part);
  const blockers: Blocker[] = [];
  const active = !!(def.energy || def.reactor || def.posts);
  if (!sound(part)) blockers.push({ code: 'damaged', health: health(part) });
  if (!part.on) blockers.push({ code: 'off' });
  // Quarters without a door keep their own bots in.
  const shut = def.bots ? !planOf(hull).doors.some((d) => d.b === part) : !reachable(hull, part);
  if ((active || def.storage || def.battery || def.bots || part.type === 'airlock') && shut) blockers.push({ code: 'unreachable' });
  if (def.thrust && planOf(hull).choked.includes(part)) blockers.push({ code: 'choked', clear: def.clear! });
  if (def.thrust && !steerable(hull)) blockers.push({ code: 'noCommand' });

  if (def.posts && staffScore(state, hull, part) !== null) {
    const have = staffed(state, part);
    if (have < fewest(part)) {
      const known = claims.posts.get(part.id)?.length ?? 0;
      const crew = crewOf(state, hull).length;
      const bot =
        known > have ? 'coming' : !crew ? 'none' : reachable(hull, part) ? 'waiting' : 'noRoute';
      blockers.push({ code: 'noOperator', have, need: def.posts.length, bot });
    }
  }
  const recipe = part.fab ? part.fab.good : null;
  if (def.energy && (!part.fab || recipe !== null)) {
    // What one shot takes, or soaking up one point of damage. A little less than that is of no use.
    const need = Math.max(1, (def.weapon && shotEnergy(part.type)) ?? def.shield?.energyPerDamage ?? def.storage?.lift?.energy ?? 1);
    if (part.energy < need)
      blockers.push({ code: 'noEnergy', stored: part.energy, need, supply: energySupply(hull, part, claims) });
  }
  if (def.weapon?.steel && part.input![STEEL] < def.weapon.steel)
    blockers.push({
      code: 'noMaterial',
      good: 'steel',
      have: part.input![STEEL],
      need: def.weapon.steel,
      supply: goodSupply(hull, part, STEEL, claims),
    });

  const bins = BINS[part.type];
  if (bins)
    for (let g = 0; g < KINDS; g++) {
      if (!bins[g]) continue;
      // What one visit takes, or a barrel. One that is open already does for now.
      const need = Math.ceil(def.service?.uses[GOODS[g]] ?? 1);
      if (part.input![g] >= need || (GOODS[g] === 'water' && part.room?.opened)) continue;
      blockers.push({ code: 'noMaterial', good: GOODS[g], have: part.input![g], need, supply: goodSupply(hull, part, g, claims) });
    }
  const shelf = SHELF[part.type];
  if (shelf)
    for (let g = 0; g < KINDS; g++)
      if (shelf[g] && part.output![g] >= shelf[g]) blockers.push({ code: 'outputFull', good: GOODS[g], room: !!storeFrom(hull, claims, g, part) });

  // Reasons that are no trouble: there is simply nothing to do.
  const quiet: Blocker[] = [];
  let busy = false;
  if (part.fab) {
    const { limit, left } = part.fab;
    if (recipe === null) blockers.push({ code: 'noRecipe' });
    else if (left) busy = true;
    // It is being set up, and until then it lacks nothing.
    else if (part.fab.until && part.fab.until > state.tick) busy = false;
    else {
      const have = haveOf(state, hull, recipe);
      if (limit !== null && have >= limit) quiet.push({ code: 'stockTarget', good: GOODS[recipe], have, limit });
      if (!hasSpace(part))
        blockers.push({ code: 'outputFull', good: GOODS[recipe], room: !!storeFrom(hull, claims, recipe, part) });
      if (!quiet.length && !hasInputs(part)) {
        const { inputs } = BATCHES[recipe]!;
        for (let g = 0; g < KINDS; g++)
          if (part.input![g] < inputs[g])
            blockers.push({
              code: 'noMaterial',
              good: GOODS[g],
              have: part.input![g],
              need: inputs[g],
              supply: goodSupply(hull, part, g, claims),
            });
      }
      busy = !quiet.length && !blockers.length;
    }
  } else if (def.drill) {
    const order = drillOrder(state, hull);
    if (order) {
      const target = hull.target?.hull === order.target && hullOf(state, order.target!);
      const line = target && drillLine(state, hull, part, target, order.aim!);
      if (!line) quiet.push({ code: 'noTarget' });
      else if (line.cover) blockers.push(isRock(line.cover) ? { code: 'rockInWay', rock: line.cover.id } : { code: 'shipInWay', ship: line.cover.id });
      else busy = true;
    } else if (!part.dig) quiet.push({ code: 'noTarget' });
    else {
      const { loads, good } = part.timer ? backlog(state, hull) : { loads: 0, good: 0 };
      if (loads >= PILES_KEPT)
        blockers.push({ code: 'outputFull', good: GOODS[good], room: !!bestStore(hull, claims, good, carriedIn(hull)) });
      else busy = true;
    }
  } else if (def.weapon) {
    const cover = hull.target && covered(state, hull, part);
    if (cover) blockers.push(isRock(cover) ? { code: 'rockInWay', rock: cover.id } : { code: 'shipInWay', ship: cover.id });
    else if (hull.target) busy = true;
    else if (def.weapon.kind === 'interceptor' && inFight(state, hull)) busy = true;
    else quiet.push({ code: 'noTarget' });
  } else if (def.shield) busy = braced(state, hull);
  else if (def.thrust) busy = part.push > 0 || part.swing !== 0;
  else if (part.store && (part.allow || def.storage!.lift)) {
    const line = lineAt(state, state.corps[hull.owner], part);
    if (line?.waiting) quiet.push({ code: 'liftBusy', waiting: line.waiting });
    // Goods it should no longer hold, and nowhere to put them.
    for (let g = 0; part.allow && g < KINDS; g++)
      if (!part.allow.includes(g) && stored(part, g) && !storeFrom(hull, claims, g, part, part) && freeIn(claims, part, g))
        blockers.push({ code: 'outputFull', good: GOODS[g], room: false });
    busy = true;
  } else busy = true;

  const all = [...blockers, ...quiet];
  if (blockers.length) return { state: 'blocked', blockers: all };
  if (busy && active && def.posts && !operates(state, part)) busy = false;
  return { state: busy ? 'running' : 'ready', blockers: all };
}
const operates = (state: State, part: Part) =>
  defOf(part).reactor ? staffed(state, part) > 0 && working(part) : operating(state, part);
/** For everybody who can see the ship: whether a module is at work. */
export function looksBusy(state: State, hull: Hull, part: Part): boolean {
  const def = defOf(part);
  if (!working(part)) return false;
  if (def.reactor) return staffed(state, part) > 0;
  if (def.thrust) return part.push > 0 || part.swing !== 0;
  if (def.farm) return grows(part);
  if (part.type === 'automationCore') return !part.leaving && operating(state, part);
  if (def.gyro) return operating(state, part);
  if (!def.posts) return true;
  if (!operating(state, part)) return false;
  if (part.fab) return part.fab.left > 0;
  if (def.drill) return part.dig !== null || state.shots.some(s => s.from.part === part.id && s.lands === state.tick);
  if (def.shield) return braced(state, hull);
  if (def.weapon) return inFight(state, hull);
  return isProject(part.type) || !!def.sight;
}
