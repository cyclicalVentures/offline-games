import { CARRY, GOODS, MODULES, stackSize, type ModuleDef } from '../shared';
import { KINDS, bag, total, type Bag } from './bag';
import type { Part, Stacks } from './state';

/**
 * Storage rooms keep goods in stacks of one kind each. The fullest stack of a
 * kind fills up first and the emptiest one is taken from first, so a kind never
 * has more than one stack that is not full.
 */
const shape = (part: Part) => (MODULES[part.type] as ModuleDef).storage!;
/** Units of a good in one full stack. Food and water take more room than the rest. */
const STACKS = GOODS.map(stackSize);
const full = (size: number, good: number) => Math.min(size, STACKS[good]);

export const stored = (part: Part, good: number) => {
  let n = 0;
  if (part.store) for (const stack of part.store) if (stack?.[0] === good) n += stack[1];
  return n;
};
export function contents(part: Part, into: Bag = bag()): Bag {
  if (part.store) for (const stack of part.store) if (stack) into[stack[0]] += stack[1];
  return into;
}
/** Whether bots get at what is in it. Only the lift of high-density storage can keep them from it. */
export function opens(part: Part): boolean {
  const { lift } = shape(part);
  return !lift || (part.on && part.energy >= lift.energy);
}
export const accepts = (part: Part, good: number) => !part.allow || part.allow.includes(good);

/** Units of one good that still fit, after everything in `coming` has arrived. */
export function roomFor(part: Part, good: number, coming?: Bag): number {
  if (!part.store || !accepts(part, good)) return 0;
  const { slots, size } = shape(part);
  const most = full(size, good);
  if (!coming) {
    let free = 0;
    for (const stack of part.store) if (!stack) free += most;
      else if (stack[0] === good) free += most - stack[1];
    return free;
  }
  const have = contents(part);
  let used = 0;
  for (let g = 0; g < KINDS; g++) if (g !== good) used += Math.ceil((have[g] + coming[g]) / full(size, g));
  return Math.max(0, (slots - used) * most - have[good] - coming[good]);
}
/** Puts in what fits and returns how much that was. The filter does not matter here. */
export function put(part: Part, good: number, n: number): number {
  const size = full(shape(part).size, good);
  const store = part.store!;
  let left = n;
  for (const stack of store)
    if (left && stack?.[0] === good) {
      const more = Math.min(left, size - stack[1]);
      stack[1] += more;
      left -= more;
    }
  for (let i = 0; i < store.length && left; i++)
    if (!store[i]) {
      const more = Math.min(left, size);
      store[i] = [good, more];
      left -= more;
    }
  return n - left;
}
/** Takes out up to `n` and returns how much there was. */
export function take(part: Part, good: number, n: number): number {
  const store = part.store!;
  let left = n;
  while (left > 0) {
    let least = -1;
    for (let i = store.length - 1; i >= 0; i--)
      if (store[i]?.[0] === good && (least < 0 || store[i]![1] < store[least]![1])) least = i;
    if (least < 0) break;
    const stack = store[least]!;
    const got = Math.min(left, stack[1]);
    stack[1] -= got;
    left -= got;
    if (!stack[1]) store[least] = null;
  }
  return n - left;
}
export const emptyStacks = (part: Part): Stacks => Array.from({ length: shape(part).slots }, () => null);
/** The stack a bot walks up to for a good: where it takes from, or where it puts it. */
export function stackOf(part: Part, good: number, taking: boolean): number {
  const store = part.store!;
  let best = -1;
  store.forEach((stack, i) => {
    if (stack?.[0] === good && (best < 0 || (taking ? stack[1] < store[best]![1] : false))) best = i;
  });
  if (best >= 0) return best;
  const free = store.findIndex((stack) => !stack);
  return free >= 0 ? free : 0;
}
/** The stack that `take` or `put` begins with. The lift goes to its level. */
export function slotFor(part: Part, good: number, taking: boolean): number {
  const store = part.store!;
  if (!taking) {
    const most = full(shape(part).size, good);
    const open = store.findIndex((stack) => stack?.[0] === good && stack[1] < most);
    return Math.max(0, open >= 0 ? open : store.findIndex((stack) => !stack));
  }
  let least = -1;
  store.forEach((stack, i) => {
    if (stack?.[0] === good && (least < 0 || stack[1] <= store[least]![1])) least = i;
  });
  return Math.max(0, least);
}
export const usedSlots = (part: Part) => part.store?.reduce((n, stack) => n + (stack ? 1 : 0), 0) ?? 0;

/** Whole bot loads in a pile of goods, for judging how much work it is. */
export const loads = (b: Bag) => Math.ceil(total(b) / CARRY);
