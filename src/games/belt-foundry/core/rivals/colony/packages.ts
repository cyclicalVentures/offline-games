import { MODULES, inspect, type ModuleDef, type ModuleType, type Placed, type Rot } from '../../../shared';
import type { Step } from '../growth';
import { placesFor } from './places';
import { strainOf } from './read';

/**
 * Rooms that stand in no plan. A rival thinks of packages of rooms against whatever holds its ship up: drills, hands, energy, holds,
 * engines, machines or guns. It finds places for them on the ship that it has, and adds the bunks and reactors that they take to
 * run. What they are worth is then worked out in `yard.ts`, just as for the steps of the plan. Most of them are worth nothing.
 *
 * Rooms that were found are a step like any other. Its name says what stands where, so a list of names is all that a save needs.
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
export interface Package {
  /** Steps of the plan that belong to it, if they do not stand yet. */
  steps?: readonly string[];
  rooms: readonly ModuleType[];
  /** Steps that have to stand before. */
  after?: readonly string[];
}
export const PACKAGES: readonly Package[] = [
  // To dig faster. A big drill cuts bare rock three times as fast as a small one, and reaches ore that others do not.
  { rooms: ['drill'] },
  { rooms: ['drill', 'drill'] },
  { rooms: ['bigDrill'] },
  { rooms: ['bigDrill', 'bigDrill'] },
  { rooms: ['bigDrill', 'mediumThruster'] },
  // To make more, or something better.
  { rooms: ['fab1'] },
  { rooms: ['fab2'] },
  { rooms: ['fab3'] },
  // To fly faster, by itself and with people.
  { rooms: ['thruster', 'thruster'] },
  { rooms: ['mediumThruster'] },
  { steps: ['berths'], rooms: ['mediumThruster'] },
  { steps: ['more berths'], rooms: ['mediumThruster'] },
  // To carry more.
  { rooms: ['quarters'] },
  { rooms: ['largeStorage'] },
  { rooms: ['denseStorage'] },
  // Two guns get through a shield, one hardly does.
  { rooms: ['cannon', 'shield'], after: ['a gun', 'a shield'] },
];

/** Bunks and reactors that a package brings at most. */
const HELP = 3;
/** As much of its energy a ship should have, and hands for as much of what its drills cut. */
const LIT = 0.95;
const FED = 0.9;
/**
 * The rooms with everything that they need to run: reactors while energy is short, or bunks if there is enough of it and nobody to bring it, and bunks while
 * its drills cut more than its bots carry.
 */
export function helped(ship: readonly Placed[], rooms: readonly ModuleType[]): ModuleType[] {
  const help: ModuleType[] = [];
  const all = [...ship, ...rooms.map((type) => ({ type, x: 0, y: 0, rot: defOf(type).thrust ? (2 as const) : (0 as const) }))];
  const before = strainOf(ship);
  const digs = rooms.some((type) => defOf(type).drill);
  while (help.length < HELP) {
    const now = strainOf(all);
    const dark = now.power < Math.min(LIT, before.power) || now.push < Math.min(LIT, before.push);
    const next = dark ? (now.makes <= now.brings ? 'reactor' : 'quarters') : digs && now.gathers < now.drills * FED ? 'quarters' : null;
    if (!next) break;
    help.push(next);
    all.push({ type: next, x: 0, y: 0, rot: 0 });
  }
  return [...help, ...rooms];
}
/** Names of steps with these rooms on that ship, each of them with the pieces of corridor that it takes. Null if there is no place for one of them. */
export function find(ship: readonly Placed[], rooms: readonly ModuleType[], later: readonly Placed[]): string[] | null {
  return placesFor(ship, helped(ship, rooms), later)?.map(nameOf) ?? null;
}
/** Whether such a ship can be built. */
const LEGAL = new WeakMap<readonly Placed[], boolean>();
export function isLegal(ship: readonly Placed[]): boolean {
  let ok = LEGAL.get(ship);
  if (ok === undefined) LEGAL.set(ship, (ok = inspect(ship).buildable));
  return ok;
}
/** Guns and shields earn nothing. They are only of use to a ship that is shot at. */
export const isGuard = (name: string): boolean => name === 'a gun' || name === 'a shield' || !!foundBy(name)?.modules.some(({ type }) => defOf(type).weapon || defOf(type).shield);
