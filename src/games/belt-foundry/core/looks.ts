import { BOT_RANGE, PACKET } from '../shared';
import { STEEL, total } from './bag';
import { defOf, energyRoom, planOf } from './hull';
import { calm } from './moves';
import { braced, inFight, staffScore } from './staff';
import { TOGETHER } from './rules';
import { opens, usedSlots } from './store';
import { replaying42, type Bot, type Corp, type Hull, type State } from './state';

/** Ticks after which a hull is looked at again even if nothing seems to have changed. */
export const SAFETY = 10;

/** Nothing to do and nothing in its hands. */
export const isFree = (bot: Bot) => !bot.job && !bot.n && !bot.packet;

// The neutral yards have their own state but share the match world.
const oldLooks = new WeakSet<State['world']>();
export function withBatch65<T>({ world }: State, play: () => T): T {
  if (oldLooks.has(world)) return play();
  oldLooks.add(world);
  try { return play(); } finally { oldLooks.delete(world); }
}

/**
 * One number for everything that makes new work for a hull's bots: who is free,
 * what ran low, came out of a machine, got damaged, was ordered or floats
 * beside it. The jobs are only worked out again when it changes. A bot that
 * just does its job changes nothing for the others, so that is left out.
 * Whatever this misses, such as a depot that comes into reach, waits for the
 * look that comes anyway.
 */
export function signOf(state: State, corp: Corp, hull: Hull, crew: readonly Bot[]): number {
  const plan = planOf(hull);
  let sign = 17;
  const mix = (n: number | boolean) => {
    sign = (Math.imul(sign, 31) + Number(n)) | 0;
  };
  let free = 0,
    packets = 0;
  for (const bot of crew) {
    const { job } = bot;
    if (isFree(bot)) free++;
    else if (job?.task === 'energy' && (job.step === 'toSource' || job.step === 'loading')) packets--;
  }
  mix(hull.revision);
  mix(hull.claim ?? -1);
  mix(free);
  for (const part of plan.posts) mix(staffScore(state, hull, part) ?? -1);
  if (!free) {
    // Operators can change posts even when no bot is idle. Wake on a
    // batch starting, stopping or losing power, never on each tick of
    // progress. Haulers in flight remain outside the operator pool.
    if (plan.fabs.length && !oldLooks.has(state.world)) {
      for (const part of plan.fabs) if (part.fab!.left) {
        mix(part.id);
        mix(!!part.energy);
      }
    }
    return sign;
  }
  const still = calm(hull);
  mix(still);
  mix(hull.route.length > 0);
  mix(inFight(state, hull));
  mix(braced(state, hull));
  mix(hull.collect);
  for (const part of hull.parts) {
    mix(part.hp);
    mix(part.priority.length + (part.on ? 16 : 0) + (part.leaving ? 32 : 0));
  }
  for (const part of plan.powered) {
    mix(part.energy > 0);
    // Changes when it has space for one more packet.
    mix(Math.floor((defOf(part).energy!.store - part.energy) / PACKET));
  }
  // Packets nobody is on the way to fetch. Many or very many makes no difference.
  for (const part of plan.reactors) packets += Math.floor(part.energy / PACKET);
  mix(Math.max(0, Math.min(TOGETHER + 1, packets)));
  for (const part of plan.batteries) {
    mix(Math.min(TOGETHER + 1, Math.floor(part.energy / PACKET)));
    mix(Math.min(TOGETHER + 1, Math.floor((energyRoom(part) - part.energy) / PACKET)));
  }
  for (const part of plan.fabs) {
    const { good, limit, left, gives } = part.fab!;
    mix(good ?? -1);
    mix(limit ?? -1);
    mix((left ? 1 : 0) + (gives ? 2 : 0));
    mix(total(part.output!));
  }
  for (const list of [plan.guns, plan.interceptors]) for (const part of list) if (part.input) mix(part.input[STEEL]);
  for (const part of plan.stores) {
    mix(usedSlots(part));
    if (part.allow) for (const good of part.allow) mix(good);
    if (part.first) mix(true);
    if (!opens(part)) mix(false);
  }
  // Rooms with bins and shelves of their own, which only a colony match has.
  for (const list of [plan.airs, plan.services, plan.farms])
    for (const part of list) {
      if (part.input) part.input.forEach((n, g) => n && mix(g * 64 + n));
      if (part.output) mix(total(part.output));
    }
  for (const ghost of hull.ghosts) {
    mix(ghost.id);
    mix(ghost.priority.length);
    mix(total(ghost.made));
  }
  for (const { id, left } of corp.transfers) {
    mix(id);
    mix(total(left));
  }
  if (still) {
    const { stock, held } = state.accounts[corp.seat];
    for (const here of [...stock, ...held]) mix(total(here));
    if (hull.collect || (!replaying42(state) && hull.ghosts.some(g => !g.lost))) {
      const reach = BOT_RANGE + plan.radius;
      for (const pile of state.piles)
        if (Math.abs(pile.x - hull.x) <= reach && Math.abs(pile.y - hull.y) <= reach) mix(pile.id * 64 + pile.n);
    }
  }
  return sign;
}
