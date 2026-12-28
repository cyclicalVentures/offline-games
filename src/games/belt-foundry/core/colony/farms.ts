import { BARREL, TICK_RATE } from '../../shared';
import { SHELF, indexOf } from '../bag';
import { defOf, planOf, sip, working } from '../hull';
import type { Hull, Part, State } from '../state';
import { countIn } from '../tally';
import { recordGoods } from '../throughput';

const { food: FOOD, water: WATER } = indexOf;
const MINUTE = 60 * TICK_RATE;

/** Greenhouses grow food out of the water that bots bring. This file belongs to the goods lane. */
export function runFarms(state: State) {
  for (const hull of state.hulls) for (const part of planOf(hull).farms) if (working(part)) grow(state, hull, part);
}
/** Whether a greenhouse has what it takes to go on: space for one more unit, water and energy. */
export const grows = (part: Part) =>
  working(part) && part.energy > 0 && part.output![FOOD] < SHELF[part.type]![FOOD] && (part.room!.opened > 0 || part.input![WATER] > 0);

function grow(state: State, hull: Hull, part: Part) {
  if (!grows(part)) return;
  const { farm, energy } = defOf(part);
  const room = part.room!;
  const water = (farm!.water * BARREL) / MINUTE;
  if (room.opened < water && part.input![WATER]) {
    // Whole barrels only, so that the ledger never has to know about a part of one.
    part.input![WATER]--;
    state.ledger.consumed[WATER]++;
    recordGoods(state, hull, 'used', WATER, 1);
    room.opened += BARREL;
  }
  if (room.opened < water || !sip(state, hull, part, energy!.use)) return;
  room.opened -= water;
  room.grown += (farm!.food * BARREL) / MINUTE;
  if (room.grown < BARREL) return;
  room.grown -= BARREL;
  part.output![FOOD]++;
  state.ledger.produced[FOOD]++;
  recordGoods(state, hull, 'made', FOOD, 1);
  countIn(state.corps[hull.owner], 'made', FOOD, 1);
}
