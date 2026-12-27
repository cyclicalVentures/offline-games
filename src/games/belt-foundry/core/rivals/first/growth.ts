import type { ModuleType, Placed, Rot } from '../../../shared';

export const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
export const down = (x: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', x, from + i));
export const across = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

export interface Step {
  name: string;
  modules: Placed[];
}
/**
 * How a rival's first ship grows, in this order. Everything hangs on the
 * starter: factories below it, bunks, storage and power above it, thrusters
 * along the back, guns and drills in front. Rooms only have doors to corridors,
 * so each step brings the corridors it needs.
 */
export const GROWTH: readonly Step[] = [
  { name: 'first fabricator', modules: [put('corridor', -5, 3), put('fab1', -4, 3)] },
  { name: 'second fabricator', modules: [...down(-5, 4, 5), ...across(5, -4, -2), put('fab1', -2, 3)] },
  { name: 'more storage', modules: [put('corridor', -5, -3), put('storage', -4, -4)] },
  { name: 'fabricator II', modules: [put('fab2', -4, 6)] },
  { name: 'more thrust', modules: [put('thruster', -7, -3, 2), put('thruster', -7, 3, 2)] },
  { name: 'second reactor', modules: [...down(-5, -5, -4), ...across(-5, -4, 1), put('reactor', -1, -4)] },
  { name: 'more bunks', modules: [put('quarters', -4, -7)] },
  { name: 'second drill', modules: [put('drill', 1, -4)] },
  { name: 'third storage', modules: [put('storage', -1, -7)] },
  { name: 'a radar', modules: [put('radar', -6, -5)] },
  { name: 'fabricator III', modules: [...across(5, -1, 1), put('fab3', -1, 6)] },
  { name: 'a gun', modules: [put('cannon', 2, -5)] },
  { name: 'a shield', modules: [put('shield', -6, 0)] },
  { name: 'warpGnc', modules: [...down(-5, -8, -6), put('warpGnc', -4, -9)] },
  { name: 'manifold', modules: [put('manifold', -9, -8)] },
  { name: 'warpCore', modules: [...down(-5, 6, 8), put('warpCore', -4, 8)] },
];
/** Added before the project once there is armed company about. Two guns get through a shield, one hardly does. */
export const SECOND_GUN: Step = { name: 'second gun', modules: [put('corridor', 0, 4), put('cannon', 0, 3)] };

/**
 * Where rivals put things before rooms had doors to corridors only. In a saved
 * match they stand there still, without a door. The rival moves them.
 */
export interface Relocation {
  type: ModuleType;
  from: readonly [x: number, y: number];
  to: readonly [x: number, y: number, rot: Rot];
  /** Corridors the new place needs. */
  halls: Placed[];
}
export const MOVED: readonly Relocation[] = [
  { type: 'radar', from: [2, -7], to: [-6, -5, 0], halls: down(-5, -5, -3) },
  { type: 'shield', from: [2, -6], to: [-6, 0, 0], halls: [] },
  { type: 'manifold', from: [-1, -9], to: [-9, -8, 0], halls: down(-5, -8, -3) },
];
/** The same for its second ship. */
export const MOVED_GUARD: readonly Relocation[] = [
  { type: 'cannon', from: [0, 3], to: [-7, 4, 2], halls: down(-5, 3, 4) },
];
