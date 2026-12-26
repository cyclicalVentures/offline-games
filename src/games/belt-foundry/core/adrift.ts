import { BOT_RANGE, PACKET, bomOf, type ModuleType } from '../shared';
import { bag } from './bag';
import { atDepot, neighbours, sources, takeable } from './claims';
import { FAR, stepsBetween } from './floor';
import { planOf, sound, steerable } from './hull';
import { lockGap } from './moves';
import { crewOf, piloted } from './staff';
import { reachable } from './status';
import type { Hull, Part, State } from './state';

/**
 * Whether a ship can still fly, or its own bots can get it going again with what is in their reach. That takes bots, a
 * helm, and something that makes energy, with a way for bots between them. What the player has only switched off counts as there.
 */
export function goesOn(state: State, hull: Hull): boolean {
  if (piloted(state, hull)) return true;
  const crew = crewOf(state, hull);
  if (!steerable(hull) || !crew.length) return false;
  const plan = planOf(hull);
  const usable = (part: Part) => sound(part) && reachable(hull, part);
  const goods = bag();
  const add = (part: Part) => goods.forEach((_, g) => (goods[g] += takeable(part, g)));
  sources(hull).filter((part) => reachable(hull, part)).forEach(add);
  for (const { good, n } of crew) if (good !== null) goods[good] += n;
  const has = (type: ModuleType) => bag(bomOf(type, state.project)).every((n, g) => n <= goods[g]);
  if (plan.airlocks.some(usable)) {
    // At the depot it can buy what is missing.
    if (atDepot(state, hull)) return true;
    neighbours(state, hull).flatMap(sources).forEach(add);
    for (const pile of state.piles) if (lockGap(hull, pile) <= BOT_RANGE) goods[pile.good] += pile.n;
  } else if (has('airlock')) return true;
  const helms = plan.commands.filter(usable);
  const power = [...plan.reactors, ...plan.batteries.filter((p) => p.energy >= PACKET)].filter(sound);
  const joined = (c: Part) => power.some((p) => usable(p) && stepsBetween(hull, p, c) < FAR);
  if (helms.some((c) => c.energy > 0 || joined(c))) return true;
  // Otherwise a gap has to be closed, or a new reactor built.
  return has('reactor') || (has('corridor') && power.length > 0);
}

/** Has everything it needs to fly, and nothing of it is to be taken apart. */
export const complete = (hull: Hull) => {
  const { commands, reactors, quarters } = planOf(hull);
  return [commands, reactors, quarters].every((list) => list.some((p) => sound(p) && !p.leaving));
};
