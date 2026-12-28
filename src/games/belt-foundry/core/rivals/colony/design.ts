import { COLONY_PRICES, COLONY_STARTER, addStock, bomOf, type ModuleType, type Placed, type Stock } from '../../../shared';
import { down, put, shipAfter, type Step } from '../growth';
import { foundBy } from './packages';

/**
 * How the ship of a colony rival can grow. It begins with the ship that everybody has, and nothing of that ever has to move
 * but the light beam. One corridor runs along the back between the engines and the reactors. Another one runs up from the
 * bow, and that is where people live, away from the drills. A third one goes below the airlock, with the machines and holds.
 *
 * Every step is a legal ship on top of the steps it needs, in whatever order the others come. Which of them come, and
 * whether at all, is worked out in `yard.ts` from what they earn.
 */
export interface Option extends Step {
  needs: readonly string[];
}
const across = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));
/** Up from the bow, past the beam, which moves one cell to the right for it. */
const UP = down(1, -7, -2);
const BACK_UP = down(-5, -6, -3);
const BACK_DOWN = down(-5, 3, 5);
/** The sole airlock must keep working while bots fetch parts at the depot. Leave its exit clear. */
const LOW = [...BACK_DOWN, ...across(5, -4, 0)];
/** Between the beds and the generators. */
const deck = (from: number, to: number) => across(-7, from, to);

const option = (name: string, needs: readonly string[], modules: Placed[], instead?: Placed[]): Option => ({ name, needs, modules, ...(instead && { instead }) });

/** Everything comes aboard through the airlock, also what a new one is made of. So this much of what no ore gives it stays aboard, in case it loses its only one. */
export const LOCK: Stock = { polymer: bomOf('airlock').polymer };
export const FIRST: Step = { name: 'the first ship', modules: [...COLONY_STARTER.modules] };
export const OPTIONS: readonly Option[] = [
  option('more storage', [], [...LOW, put('largeStorage', 1, 4)]),
  option('first fabricator', [], [...BACK_DOWN.slice(0, 2), put('fab1', -4, 3)]),
  option('second fabricator', ['first fabricator'], [...LOW, put('fab1', -2, 3)]),
  option('fabricator II', [], [...LOW, ...down(0, 6, 7), put('fab2', -3, 6)]),
  // A pair on opposite sides of the centre of mass, built entirely with Fab I parts.
  option('an engine', [], [...BACK_UP.slice(2), BACK_DOWN[0], put('thruster', -7, -3, 2), put('thruster', -7, 3, 2), put('reactor', -4, -4)]),
  option('second engine', ['an engine', 'more bunks'], [...down(-5, 4, 6), put('mediumThruster', -8, 4, 2), put('reactor', -7, 6)]),
  option('more bunks', [], [...BACK_UP, put('quarters', -4, -6)]),
  option('third crew', ['more bunks'], [...deck(-5, -2), put('quarters', -4, -9)]),
  option('second drill', ['more bunks'], [...LOW, ...down(0, 6, 7), put('drill', 1, 6)]),
  option('big hold', ['more storage'], [...LOW, ...down(0, 6, 9), put('largeStorage', 1, 8)]),
  // Four beds and air for four. People eat out of the holds and cannot wash. After three minutes of that they are nearly as well as
  // with the rooms below, which cost three times as much. Those take all of this as it is and go on from there.
  option('berths', [], [...UP, put('beam', 2, -2), ...deck(2, 5), put('cabin', 2, -6), put('cabin', 4, -6), put('oxygen', 2, -9), put('oxygen', 4, -9)], [put('beam', 1, -2)]),
  // With one crew or one reactor nobody would get there alive: air for eight and the engines need all of the energy.
  option('more berths', ['an engine', 'more bunks', 'berths'], [...deck(6, 9), put('cabin', 6, -6), put('cabin', 8, -6), put('oxygen', 6, -9), put('oxygen', 8, -9)]),
  option('a counter', ['berths'], [put('cafeteria', -2, -4), put('bathroom', -1, -5)]),
  // Four beds with air for four, one counter and one bathroom. With only one crew nobody has the time to bring the engines
  // their energy, and then a trip takes twice as long.
  option(
    'cabins',
    ['an engine', 'more bunks'],
    [...UP, put('beam', 2, -2), put('cafeteria', -2, -4), put('bathroom', -1, -5), ...deck(2, 5), put('cabin', 2, -6), put('cabin', 4, -6), put('oxygen', 2, -9), put('oxygen', 4, -9)],
    [put('beam', 1, -2)],
  ),
  // The air of every four people takes the energy of half a reactor, and somebody has to bring that too.
  option('more cabins', ['cabins'], [...deck(6, 9), put('cabin', 6, -6), put('cabin', 8, -6), put('oxygen', 6, -9), put('oxygen', 8, -9), put('bathroom', -1, -6), ...deck(-1, 0), put('reactor', -1, -9)]),
  option('a liner', ['more cabins', 'second engine', 'third crew'], [...deck(10, 13), put('cabin', 10, -6), put('cabin', 12, -6), put('oxygen', 10, -9), put('oxygen', 12, -9)]),
  option('rec hall', ['more cabins'], [...LOW, ...down(0, 6, 10), put('recHall', 1, 10)]),
  // Two more thrusters that brake. They also help to turn a ship that got long.
  option('brakes', [], [...UP.slice(3), put('beam', 2, -2), put('thruster', 2, -3), put('thruster', 2, -4)], [put('beam', 1, -2)]),
  // Whoever is chased shows its back. The gun turns all the way round.
  option('a gun', [], [...BACK_UP.slice(1), put('cannon', -7, -5, 2)]),
  option('a shield', ['a gun'], [...BACK_UP, put('shield', -6, -6, 2)]),
];
/** A step of the plan, or one that was found, which stands on nothing but the ship that it was found for. */
export function optionBy(name: string): Option | undefined {
  const step = foundBy(name);
  return step ? { ...step, needs: [] } : OPTIONS.find((o) => o.name === name);
}

const same = (a: Placed, b: Placed) => a.type === b.type && a.x === b.x && a.y === b.y;
/** Plans that it worked out already. They are always the same, and only looked at. */
const PLANS = new Map<string, readonly Step[]>();
/** The ship with these steps on it, in this order. Two steps may both name a piece of corridor or the new place of the beam. It is there once. */
export function planOf(names: readonly string[]): readonly Step[] {
  const key = names.join('+');
  let plan = PLANS.get(key);
  if (!plan) {
    plan = laidOut(names);
    if (PLANS.size >= MOST_PLANS) PLANS.clear();
    PLANS.set(key, plan);
  }
  return plan;
}
const MOST_PLANS = 200;
/** What such a plan is once it stands. */
const SHIPS = new WeakMap<readonly Step[], readonly Placed[]>();
export function shipOf(names: readonly string[]): readonly Placed[] {
  const plan = planOf(names);
  let ship = SHIPS.get(plan);
  if (!ship) SHIPS.set(plan, (ship = shipAfter(plan)));
  return ship;
}
function laidOut(names: readonly string[]): Step[] {
  const there: Placed[] = [];
  return [FIRST, ...[...new Set(names)].flatMap((name) => optionBy(name) ?? [])].map((step) => {
    const modules = step.modules.filter((m) => !there.some((t) => same(t, m)));
    // It has given that place up already.
    const instead = 'instead' in step && step.instead ? step.instead.filter((m) => there.some((t) => same(t, m)) && step.modules.some((n) => n.type === m.type && modules.includes(n))) : undefined;
    there.push(...modules);
    return { name: step.name, modules, ...(instead?.length && { instead }) };
  });
}
/** Some steps and everything they still need, in the order in which it has to come. */
export function bundle(names: readonly string[], has: ReadonlySet<string>): string[] {
  const list: string[] = [];
  const add = (n: string) => {
    if (has.has(n) || list.includes(n)) return;
    optionBy(n)!.needs.forEach(add);
    list.push(n);
  };
  names.forEach(add);
  return list;
}
/**
 * What it thinks about building next: every step with all that it needs, and some that are only good together. Whoever flies
 * to the colony wants to be back soon.
 */
export const CHOICES: readonly (readonly string[])[] = [
  ...OPTIONS.map((o) => [o.name]),
  // Engines first: nobody wants to dig for the rest with a ship that can hardly move.
  ['an engine', 'berths'],
  ['first fabricator', 'berths'],
  ['first fabricator', 'an engine', 'berths'],
  ['more berths', 'second engine'],
  ['cabins', 'second engine'],
  ['more cabins', 'second engine'],
  ['more cabins', 'second engine', 'third crew'],
  ['more storage', 'second engine'],
  ['first fabricator', 'more storage'],
];
const PRICES = { bom: { warpCore: {}, manifold: {}, warpGnc: {} }, prices: COLONY_PRICES };
export const billOf = (modules: readonly { type: ModuleType }[]): Stock => modules.reduce((sum, m) => addStock(sum, bomOf(m.type, PRICES)), {} as Stock);
/** Steps that people and engines need. Rooms that are found stay away from their places. */
const KEPT = OPTIONS.filter((o) => ['an engine', 'more bunks', 'berths', 'more berths', 'cabins', 'more cabins'].includes(o.name));
/** What of those is still to come. */
export const placesOf = (done: ReadonlySet<string>): Placed[] => KEPT.flatMap((o) => (done.has(o.name) ? [] : o.modules));
