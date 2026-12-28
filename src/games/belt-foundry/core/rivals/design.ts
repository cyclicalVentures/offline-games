import { PRICES, ROOM_PRICES, bomOf, expand, perRecipes, units, type Good, type ModuleType, type Placed } from '../../shared';
import { GROWTH, SECOND_GUN, WORKS, down, planFor, put, shipAfter, type Step } from './growth';

/**
 * What the front of the main ship is made of. Every choice is a list of steps on the same hull, so each of them is a
 * legal ship at every moment, a rival can stop anywhere, and it can go on from a light front to a heavy one.
 */

const step = (name: string) => GROWTH.find((s) => s.name === name)!;
const wall = (type: ModuleType, x: number, from: number, to: number): Placed[] => Array.from({ length: to - from + 1 }, (_, i) => put(type, x, from + i));

const GUN: Step = { name: 'a gun', modules: [...down(2, -2, -2), ...step('a gun').modules] };
const SHIELD = step('a shield');
/** A wall in front of everything along the bow, one free cell away from the longest guns. It hangs on the armor of the shield. */
const ARMOR: Step = { name: 'armor', modules: wall('plating', 7, -3, 5) };
const MORE_ARMOR: Step = { name: 'more armor', modules: wall('plating', 8, -3, 5) };
const CATCHER: Step = { name: 'an interceptor', modules: [...down(2, -5, -2), put('interceptor', 3, -5)] };
/** The heavy ones take the place of a light one and of a drill, which moves on by one or two cells. */
const HEAVY_GUN: Step = {
  name: 'a heavy gun',
  modules: [...down(2, -4, -2), put('heavyCannon', 3, -3), put('drill', 3, -5)],
  instead: [put('drill', 3, -4), put('cannon', 3, -2)],
};
const SECOND_HEAVY: Step = {
  name: 'second heavy gun',
  modules: [...down(2, 4, 5), put('heavyCannon', 3, 3), put('drill', 3, 5)],
  instead: [put('drill', 3, 3)],
};
const BASE = [GUN, SHIELD, ARMOR] as const;

/** Fronts from the weakest to the strongest. All of them begin the same way, and each costs more ore than the one before. */
export const FRONTS: readonly { name: string; steps: readonly Step[] }[] = [
  { name: 'gun and shield', steps: BASE.slice(0, 2) },
  { name: 'armored', steps: BASE },
  { name: 'two guns', steps: [...BASE, SECOND_GUN] },
  { name: 'thick armor', steps: [...BASE, SECOND_GUN, MORE_ARMOR] },
  { name: 'interceptor', steps: [...BASE, SECOND_GUN, MORE_ARMOR, CATCHER] },
  { name: 'heavy and light', steps: [...BASE, SECOND_GUN, HEAVY_GUN] },
  { name: 'two heavy guns', steps: [...BASE, HEAVY_GUN, SECOND_HEAVY] },
  { name: 'heavy, thick armor', steps: [...BASE, HEAVY_GUN, SECOND_HEAVY, MORE_ARMOR] },
];
/** The main ship with one of these fronts, before the project. */
export const shipWith = (front: number): Placed[] => {
  const { steps } = FRONTS[front];
  return shipAfter(planFor(steps).slice(0, WORKS + steps.length));
};

/** Ore that goes into one of these. The project modules have another bill in every match, and count as nothing here. */
const ores = perRecipes(() => new Map<string, number>());
export function oreIn(type: ModuleType): number {
  const ore = ores();
  // Older rivals saw the heavier storage on other ships. Keep all their other estimates unchanged.
  const prices = type === 'denseStorage' ? ROOM_PRICES ?? PRICES : PRICES;
  const key = prices === PRICES ? type : type + prices;
  if (!ore.has(key)) {
    const bill = bomOf(type, { bom: { warpCore: {}, manifold: {}, warpGnc: {} }, prices });
    // Twelve of everything, so that no part of a batch gets lost.
    const many = Object.fromEntries((Object.entries(bill) as [Good, number][]).map(([g, n]) => [g, n * 12]));
    ore.set(key, units(expand(many, {}).raw) / 12);
  }
  return ore.get(key)!;
}
/** Ore in all of these, without the project. */
export const oreOf = (list: readonly { type: ModuleType }[]) => list.reduce((n, { type }) => n + oreIn(type), 0);
