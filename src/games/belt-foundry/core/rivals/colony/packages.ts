import { MODULES, type ModuleDef, type ModuleType, type Placed, type Rot } from '../../../shared';
import type { Step } from '../growth';

/**
 * Rooms that stand in no plan. A rival that makes up its own ships finds places for them on the ship that it has, see `shapes.ts`. They are a step
 * like any other. Its name says what stands where, so a list of names is all that a save needs.
 */

const FOUND = '@';
const ROOM = /^(\w+):(-?\d+),(-?\d+),([0-3])$/;
export const isFound = (name: string) => name.startsWith(FOUND);
export const nameOf = (modules: readonly Placed[]) => FOUND + modules.map(({ type, x, y, rot }) => `${type}:${x},${y},${rot}`).join('|');
/** Steps by such a name. They never change. */
const FINDS = new Map<string, Step | null>();
const MOST = 200;
export function foundBy(name: string): Step | null {
  if (!isFound(name)) return null;
  let step = FINDS.get(name);
  if (step === undefined) {
    const modules = name.slice(1).split('|').map((code): Placed | null => {
      const [, type, x, y, rot] = ROOM.exec(code) ?? [];
      return type && Object.hasOwn(MODULES, type) ? { type: type as ModuleType, x: Number(x), y: Number(y), rot: Number(rot) as Rot } : null;
    });
    step = modules.includes(null) ? null : { name, modules: modules as Placed[] };
    if (FINDS.size >= MOST) FINDS.clear();
    FINDS.set(name, step);
  }
  return step;
}

const defOf = (type: ModuleType) => MODULES[type] as ModuleDef;
/** Guns and shields earn nothing. They are only of use to a ship that is shot at. */
export const isGuard = (name: string): boolean => name === 'a gun' || name === 'a shield' || !!foundBy(name)?.modules.some(({ type }) => defOf(type).weapon || defOf(type).shield);
