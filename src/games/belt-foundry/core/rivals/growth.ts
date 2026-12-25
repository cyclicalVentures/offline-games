import type { ModuleType, Placed, Rot } from '../../shared';

const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
const down = (x: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', x, from + i));
const across = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

export interface Step {
  name: string;
  modules: Placed[];
}
/**
 * How a rival's first ship grows, in this order. Everything hangs on the
 * starter: factories below it, bunks, storage and power above it, thrusters
 * along the back, guns and drills in front.
 */
export const GROWTH: readonly Step[] = [
  { name: 'first fabricator', modules: [put('corridor', -5, 3), put('fab1', -4, 3)] },
  { name: 'second fabricator', modules: [put('fab1', -2, 3)] },
  { name: 'more storage', modules: [put('storage', -4, -4)] },
  { name: 'fabricator II', modules: [...down(-5, 4, 6), put('fab2', -4, 6)] },
  { name: 'more thrust', modules: [put('corridor', -5, -3), put('thruster', -7, -3, 2), put('thruster', -7, 3, 2)] },
  { name: 'second reactor', modules: [put('reactor', -1, -4)] },
  { name: 'more bunks', modules: [...across(-5, -4, 1), put('quarters', -4, -7)] },
  { name: 'second drill', modules: [put('drill', 1, -4)] },
  { name: 'third storage', modules: [put('storage', -1, -7)] },
  { name: 'a radar', modules: [put('radar', 2, -7)] },
  { name: 'fabricator III', modules: [...across(5, -4, 1), put('fab3', -1, 6)] },
  { name: 'a gun', modules: [put('cannon', 2, -5)] },
  { name: 'a shield', modules: [put('shield', 2, -6)] },
  { name: 'warpGnc', modules: [put('warpGnc', -4, -9)] },
  { name: 'manifold', modules: [put('manifold', -1, -9)] },
  { name: 'warpCore', modules: [...down(-5, 7, 8), put('warpCore', -4, 8)] },
];
/** Added before the project once there is armed company about. Two guns get through a shield, one hardly does. */
export const SECOND_GUN: Step = { name: 'second gun', modules: [put('cannon', 0, 3)] };
