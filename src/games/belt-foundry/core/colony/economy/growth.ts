import type { Town } from '../town-state';
import { add, stockOf, useAll, useUp, type Here } from './accounts';
import { BUILDING, EXPORTS, FARM, FOOD, HOME, KEEP, MINUTE, NEEDS, STRENGTH, WATER, WHOLE } from './numbers';
import { HOLD, SUPPLY } from './supply';

/** Those who are strong enough to work and have a bed. Only they make what the colony sells. */
export const workers = ({ people, strength, homes }: Pick<Town, 'people' | 'strength' | 'homes'>) =>
  Math.min(homes, Math.floor((people * strength) / WHOLE));

/** People eat and drink, farms grow, and bots build and make what the plan says. Out of goods that are really there. */
export function grow(here: Here) {
  live(here);
  farm(here);
  build(here);
  work(here);
}

/** Whole units out of what has been owed since the last one. What could not be had is not asked for twice, only felt. */
function draw(here: Here, need: 'food' | 'water', good: number) {
  const { owed, felt, people } = here.town;
  owed[need] += people * NEEDS[need];
  const want = Math.floor(owed[need] / MINUTE);
  if (!want) return;
  owed[need] -= want * MINUTE;
  felt[need][0] += want;
  felt[need][1] += want - useUp(here, good, want);
}
/** Ticks between two looks at how people are. */
const STEP = MINUTE / 10;
function live(here: Here) {
  const { state, town } = here;
  draw(here, 'food', FOOD);
  draw(here, 'water', WATER);
  if (state.tick % STEP || !town.people) return;
  /** How much of what people asked for was not there. */
  const lack = (need: 'food' | 'water', good: number) => {
    const [asked, missed] = town.felt[need];
    town.felt[need] = [0, 0];
    return asked ? missed / asked : stockOf(here, good) ? 0 : 1;
  };
  const harm = STRENGTH.hungry * lack('food', FOOD) + STRENGTH.thirsty * lack('water', WATER);
  const change = harm ? -Math.ceil(harm / 10) : STRENGTH.heals / 10;
  town.strength = Math.max(0, Math.min(WHOLE, town.strength + change));
}
/** Somebody moves in, as strong as they are. */
export function moveIn(town: Town, strength: number) {
  town.strength = Math.round((town.strength * town.people + strength) / (town.people + 1));
  town.people++;
}

/** Farms stand still when more food lies there than anybody will eat soon, or when there is no water for them. */
export const farmsRun = (here: Here) =>
  here.town.farms > 0 && stockOf(here, FOOD) < Math.max(60, here.town.people * 8) && stockOf(here, WATER) > 0;
function farm(here: Here) {
  const { town } = here;
  if (!farmsRun(here)) return;
  const { owed, farms } = town;
  // The water goes in first. Without it nothing grows.
  const drinks = farms * FARM.water;
  if (owed.farmWater + drinks >= MINUTE) {
    if (!useUp(here, WATER, 1)) return;
    owed.farmWater -= MINUTE;
  }
  owed.farmWater += drinks;
  owed.grown += farms * FARM.food;
  const n = Math.floor(owed.grown / MINUTE);
  if (!n) return;
  owed.grown -= n * MINUTE;
  add(here, FOOD, n);
}

function build(here: Here) {
  const { state, town } = here;
  for (const { what, done } of town.sites)
    if (done <= state.tick) {
      if (what === 'homes') town.homes++;
      else town.farms++;
    }
  if (town.sites.some((s) => s.done <= state.tick)) town.sites = town.sites.filter((s) => s.done > state.tick);
  const { plan } = town;
  if (!plan) return;
  const busy = (what: 'homes' | 'farm') => town.sites.filter((s) => s.what === what).length;
  while (plan.homes > 0 && busy('homes') < BUILDING.homes && useAll(here, HOME)) {
    plan.homes--;
    town.sites.push({ what: 'homes', done: state.tick + BUILDING.home });
  }
  while (plan.farms > 0 && busy('farm') < BUILDING.farms && useAll(here, FARM.bill)) {
    plan.farms--;
    town.sites.push({ what: 'farm', done: state.tick + BUILDING.farm });
  }
}

/** Water that has to stay for people, also for those on their way, and for farms. Only what is above that goes into something for sale. */
export const kept = (town: Town, good: number) => (SUPPLY.holds && good === WATER ? Math.max(KEEP.least, Math.ceil(HOLD.lead * thirstOf(town))) : keptBefore(town, good));
/** Barrels a minute for people, those on their way too, and for farms that feed them. */
const thirstOf = ({ people, farms, plan }: Town) => {
  const all = people + (plan?.coming ?? 0);
  return all * NEEDS.water + Math.min(farms * FARM.water, (all * NEEDS.food * FARM.water) / FARM.food);
};
const keptBefore = ({ people, farms, plan }: Town, good: number) =>
  good === WATER ? Math.max(KEEP.least, Math.ceil(KEEP.minutes * ((people + (plan?.coming ?? 0)) * NEEDS.water + farms * FARM.water))) : 0;
function work(here: Here) {
  const { town } = here;
  const people = workers(town);
  EXPORTS.forEach(({ good, inputs, work, most }, i) => {
    /** The next one, with what is left over of the work of this tick. */
    const begin = (done: number) => {
      const able = town.plan?.makes[i] && stockOf(here, good) < most && inputs.every(([g, n]) => stockOf(here, g) >= n + kept(town, g));
      town.work[i] = able && useAll(here, inputs) ? done : null;
    };
    if (town.work[i] === null && people) begin(0);
    const before = town.work[i];
    if (before === null) return;
    const done = before + people;
    if (done < work) {
      town.work[i] = done;
      return;
    }
    add(here, good, 1);
    town.made[i]++;
    begin(done - work);
  });
}
