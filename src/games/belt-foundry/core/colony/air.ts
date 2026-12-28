import { BARREL, LIFE, TICK_RATE, ticks } from '../../shared';
import { defOf, planOf, sip, sound } from '../hull';
import type { Hull, Part, State } from '../state';
import { recordGoods } from '../throughput';
import { WATER } from './folk';
import type { Person } from './state';

/** Shares of a barrel for the air that one person breathes in a tick. */
export const waterOf = (part: Part) => Math.round((defOf(part).air!.water * BARREL) / (60 * TICK_RATE));
const hasWater = (part: Part) => part.input![WATER] > 0 || part.room!.opened >= waterOf(part);
/** Whether a generator makes air right now if there is somebody to breathe it. */
export const makesAir = (part: Part) => part.on && sound(part) && part.energy > 0 && hasWater(part);
/** People that the generators of a ship are made for, and the most air it keeps, in ticks of one person's breath. */
export const madeFor = (hull: Hull) => planOf(hull).airs.reduce((n, part) => n + (sound(part) ? defOf(part).air!.people : 0), 0);
export const roomForAir = (hull: Hull) => madeFor(hull) * ticks(LIFE.reserve);

/** Opens a barrel when the open one does not have that much left. From then on it is gone from the goods of the match. */
export function pourOut(state: State, hull: Hull, part: Part, shares: number): boolean {
  const room = part.room!;
  while (room.opened < shares && part.input![WATER] > 0) {
    part.input![WATER]--;
    state.ledger.consumed[WATER]++;
    recordGoods(state, hull, 'used', WATER, 1);
    room.opened += BARREL;
  }
  if (room.opened < shares) return false;
  room.opened -= shares;
  return true;
}

/**
 * A tick of air for a whole ship. The generators make what is breathed, those first that need the least water, and fill up
 * the reserve with what they can do beyond that. Returns who gets a breath. When there is not enough for all, those who
 * need it most come first.
 */
export function breathe(state: State, hull: Hull, people: readonly Person[]): ReadonlySet<Person> {
  const { airs } = planOf(hull);
  if (!airs.length && !hull.air) return NOBODY;
  let air = hull.air ?? 0;
  let wanted = people.length + Math.max(0, roomForAir(hull) - air);
  for (const part of airs.length > 1 ? [...airs].sort((a, b) => waterOf(a) - waterOf(b) || a.id - b.id) : airs) {
    const room = part.room!;
    const { people: most, use } = defOf(part).air!;
    let n = wanted && makesAir(part) ? Math.min(most, wanted) : 0;
    while (n && !pourOut(state, hull, part, n * waterOf(part))) n--;
    if (n) sip(state, hull, part, n * use);
    if (n !== (room.making ?? 0)) room.making = n;
    wanted -= n;
    air += n;
  }
  const lucky = share(people, air);
  hull.air = air - lucky.size;
  if (!hull.air && !airs.length) delete hull.air;
  return lucky;
}
const NOBODY: ReadonlySet<Person> = new Set();
/** The first breaths go to whoever has the least left. */
export function share(people: readonly Person[], air: number): ReadonlySet<Person> {
  if (air >= people.length) return new Set(people);
  return new Set([...people].sort((a, b) => a.needs.oxygen - b.needs.oxygen || a.id - b.id).slice(0, air));
}
