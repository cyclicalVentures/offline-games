import { ticks } from '../../shared';
import { defOf, planOf } from '../hull';
import { notify } from '../notices';
import { stored } from '../store';
import type { Hull, State } from '../state';
import { makesAir } from './air';
import { FOOD, WATER } from './folk';
import type { Person } from './state';

/** Units of a good that people of a ship can use: in the storage rooms and at the counters. */
function having(hull: Hull, good: number): number {
  let n = 0;
  const { stores, services, airs } = planOf(hull);
  for (const part of stores) n += stored(part, good);
  for (const part of [...services, ...airs]) n += part.input?.[good] ?? 0;
  return n;
}
/** What a person uses in a minute, with a meal, a drink and a wash each day of two minutes. */
const FOOD_EACH = 1;
const DRINK_EACH = 0.75;

/** Whole minutes that food and water last for so many people, the water for their air included. */
export function minutesLeft(hull: Hull, people: number): { food: number | null; water: number | null } {
  // The better generators run first, so that is how the water is reckoned.
  let left = people;
  let breath = 0;
  for (const part of [...planOf(hull).airs].sort((a, b) => defOf(a).air!.water - defOf(b).air!.water)) {
    const n = makesAir(part) ? Math.min(left, defOf(part).air!.people) : 0;
    left -= n;
    breath += n * defOf(part).air!.water;
  }
  const lasts = (good: number, each: number) => (each > 0 ? Math.floor(having(hull, good) / each) : null);
  return { food: lasts(FOOD, people * FOOD_EACH), water: lasts(WATER, people * DRINK_EACH + breath) };
}

const AGAIN = ticks(120);
/** Tells the owner of a ship with people on it that the air lasts for less than ten seconds, or food or water for less than two minutes. */
export function warn(state: State, hull: Hull, here: readonly Person[]) {
  if ((hull.air ?? 0) < here.length * ticks(10) && here.some((p) => p.suit === null))
    notify(state, hull.owner, { code: 'supplyLow', urgent: true, ship: hull.id }, 600);
  const { food, water } = minutesLeft(hull, here.length);
  for (const [good, minutes] of [[WATER, water], [FOOD, food]] as const) {
    if (minutes === null || minutes >= 2) continue;
    const told = state.corps[hull.owner]?.notices.some((n) => n.code === 'supplyLow' && n.ship === hull.id && n.good === good && state.tick - n.tick < AGAIN);
    // Without water there is no air either. Without food there is time to buy some.
    if (!told) notify(state, hull.owner, { code: 'supplyLow', urgent: good === WATER, ship: hull.id, good });
  }
}
