import { MODULES, buildableIn, inspect, isHall, type ModuleDef, type ModuleType, type Placed } from '../../../shared';
import type { Chance } from './chance';
import { nameOf } from './packages';
import { placeFor } from './places';
import { strainOf } from './read';
import type { Strain, Strains } from './season';

/**
 * Ships that nobody has drawn. A ship to be is only a list of rooms on top of what stands. It begins with one or two rooms against
 * whatever holds the ship up, and goes on from there: a room more, a bigger one instead of a small one, one less, twice as many, or half of one list with
 * half of another. Air for beds, reactors and bunks are put in as far as such a ship needs them. Which rooms there are and what each of
 * them is good for is read from the catalogue, so a new kind of room is tried out like all the others. The places are looked for at the end.
 */

const defOf = (type: ModuleType) => MODULES[type] as ModuleDef;
/** Rooms on a list at most, with those that were put in. */
const MOST = 14;
/** People that a generator has air for count in full only if every bed has some. */
const LIT = 0.95;
const FED = 0.9;

type Role = Strain | 'guard';
function rolesOf(type: ModuleType): Role[] {
  const def = defOf(type);
  if (def.reactor) return ['power'];
  if (def.berths) return ['beds'];
  if (def.storage) return ['hold'];
  if (def.thrust && !def.thrust.side) return ['fly'];
  if (def.drill) return ['dig'];
  if (def.fab) return ['make'];
  if (def.bots && type !== 'command') return ['hands'];
  if (def.service) return ['care'];
  if (def.weapon || def.shield) return ['guard'];
  return [];
}
/** The catalogue by what a ship can be short of. */
const ROLES = (() => {
  const roles: Partial<Record<Role, ModuleType[]>> = {};
  for (const type of buildableIn('colony')) for (const role of rolesOf(type)) (roles[role] ??= []).push(type);
  return roles;
})();
const roleOf = (type: ModuleType): Role | null => (Object.keys(ROLES) as Role[]).find((role) => ROLES[role]!.includes(type)) ?? null;
/** The cheapest machine there is. */
export const MACHINE: ModuleType = 'fab1';
export const kindsOf = (role: Role): readonly ModuleType[] => ROLES[role] ?? [];
/** Small engines come in pairs, one on each side. */
const together = (type: ModuleType) => (defOf(type).thrust && defOf(type).w * defOf(type).h < 6 ? 2 : 1);

const some = (type: ModuleType): Placed => ({ type, x: 0, y: 0, rot: defOf(type).thrust ? 2 : 0 });
/** The list with everything that it takes to run: air for every bed, reactors as long as there is too little energy, and bunks as long as nobody has a hand free. Those come first. */
export function complete(ship: readonly Placed[], rooms: readonly ModuleType[]): ModuleType[] {
  const own = rooms.filter((type) => !defOf(type).air);
  const help: ModuleType[] = [];
  const air: ModuleType[] = [];
  const all = [...ship, ...own.map(some)];
  const count = (of: (def: ModuleDef) => number) => all.reduce((n, { type }) => n + of(defOf(type)), 0);
  if (own.some((type) => defOf(type).berths))
    while (count((d) => d.air?.people ?? 0) < count((d) => d.berths ?? 0) && own.length + air.length < MOST) air.push('oxygen'), all.push(some('oxygen'));
  const before = strainOf(ship);
  const digs = own.some((type) => defOf(type).drill);
  while (own.length + air.length + help.length < MOST) {
    const now = strainOf(all);
    const dark = now.power < Math.min(LIT, before.power) || now.push < Math.min(LIT, before.push);
    const next = dark ? (now.makes <= now.brings ? 'reactor' : 'quarters') : digs && now.gathers < now.drills * FED ? 'quarters' : null;
    if (!next) break;
    help.push(next);
    all.push(some(next));
  }
  return [...help, ...air, ...own];
}
/** A list without what `complete` would put in again. */
const bare = (rooms: readonly ModuleType[]) => rooms.filter((type) => !defOf(type).air);

/** Something against one of the strains, the heavier ones more often. */
function against(strains: Strains, afraid: boolean, luck: Chance): ModuleType[] {
  const role = luck.weighed<Role>({ ...strains, guard: afraid ? 0.3 : 0 });
  const type = role && luck.one(kindsOf(role));
  return type ? Array<ModuleType>(together(type)).fill(type) : [];
}
/** Another list out of some that are there already. */
export function invent(pool: readonly (readonly ModuleType[])[], strains: Strains, afraid: boolean, luck: Chance): ModuleType[] {
  const parent = bare(luck.one(pool) ?? []);
  const how = parent.length ? luck.weighed({ fresh: 0.25, more: 0.35, other: 0.12, less: 0.12, twice: 0.08, both: pool.length > 1 ? 0.12 : 0 }) : 'fresh';
  switch (how) {
    case 'more':
      return [...parent, ...against(strains, afraid, luck)];
    case 'other': {
      // A bigger or a smaller one that does the same.
      const at = Math.floor(luck.roll() * parent.length);
      const role = roleOf(parent[at]);
      const type = role && luck.one(kindsOf(role).filter((t) => t !== parent[at]));
      return type ? parent.map((t, i) => (i === at ? type : t)) : parent;
    }
    case 'less': {
      const at = Math.floor(luck.roll() * parent.length);
      return parent.filter((_, i) => i !== at);
    }
    case 'twice':
      return [...parent, ...parent];
    case 'both': {
      const other = bare(luck.one(pool.filter((p) => bare(p).join() !== parent.join())) ?? []);
      return [...parent.filter(() => luck.roll() < 0.6), ...other.filter(() => luck.roll() < 0.6)];
    }
    default: {
      const rooms = against(strains, afraid, luck);
      return luck.roll() < 0.5 ? rooms : [...rooms, ...against(strains, afraid, luck)];
    }
  }
}
/**
 * Places for all of them on that ship, as steps that can be built one after the other: whatever the others need to run first, and beds together with the air
 * for them. Null when there is no place for one of them.
 */
export function layOut(ship: readonly Placed[], rooms: readonly ModuleType[]): string[] | null {
  const all = [...ship];
  const steps: Placed[][] = [];
  const airs = rooms.filter((type) => defOf(type).air);
  // The first machine makes the parts for everything after it.
  const first = ship.some(({ type }) => defOf(type).fab) ? [] : rooms.filter((type) => defOf(type).fab).slice(0, 1);
  const rest = [...first, ...rooms.filter((type, i) => !defOf(type).air && !(first.length && i === rooms.indexOf(first[0])))];
  const add = (type: ModuleType): Placed[] | null => {
    const more = placeFor(all, type, [], true);
    if (more) all.push(...more);
    return more;
  };
  for (const type of rest) {
    const step: Placed[] = [];
    if (defOf(type).berths && airs.length) {
      const air = add(airs.pop()!);
      if (!air) return null;
      step.push(...air);
    }
    const room = add(type);
    if (!room) return null;
    step.push(...room);
    steps.push(step);
  }
  for (const type of airs) {
    const more = add(type);
    if (!more) return null;
    steps.push(more);
  }
  return inspect(all).buildable ? steps.map(nameOf) : null;
}
/** Rooms of a list of steps, without corridors, by kind. */
export const mixOf = (modules: readonly { type: ModuleType }[]): string => {
  const counts = new Map<string, number>();
  for (const m of modules) if (!isHall(m as Placed)) counts.set(m.type, (counts.get(m.type) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([t, n]) => (n > 1 ? `${n} ${t}` : t)).join(', ');
};
