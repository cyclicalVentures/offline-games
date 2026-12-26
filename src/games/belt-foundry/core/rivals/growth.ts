import type { DesignPart, ModuleType, OwnShipView, Placed, Rot } from '../../shared';

const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
const down = (x: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', x, from + i));
const across = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

export interface Step {
  name: string;
  modules: Placed[];
  /** Places from earlier steps that this one gives up. What stands there goes to one of the new places. */
  instead?: Placed[];
}
/**
 * How a rival's first ship grows, in this order. Two long corridors run up and down the ship with the rooms
 * between them. Guns and drills stand along the front one with the shield in their middle, and right behind it
 * the reactors, so that bots have short ways in a fight. The command module is further in. Factories, bunks and
 * thrusters are at the back.
 *
 * The first step is the ship everybody starts with, moved about. That costs four pieces of corridor.
 */
export const GROWTH: readonly Step[] = [
  {
    name: 'the first ship',
    modules: [
      ...down(-4, -3, 3), ...across(0, -3, 1), ...down(2, -1, 2),
      put('command', -3, -2), put('quarters', -1, -2), put('reactor', 0, 1), put('storage', -3, 1),
      put('thruster', -6, -3, 2), put('thruster', -6, 3, 2),
      put('beam', 3, -1), put('airlock', 3, 0), put('drill', 3, 2),
      put('wedge', 3, 1), put('wedge', 4, 1), put('wedge', 5, 1),
    ],
  },
  { name: 'first fabricator', modules: [put('fab1', -3, 3)] },
  { name: 'second fabricator', modules: [...down(-4, 4, 5), put('fab1', -3, 5)] },
  { name: 'more storage', modules: [put('storage', -7, -2)] },
  { name: 'fabricator II', modules: [put('fab2', -7, 0)] },
  { name: 'more thrust', modules: [put('corridor', -4, -4), put('thruster', -6, -4, 2), put('thruster', -6, 4, 2)] },
  { name: 'second reactor', modules: [...down(2, -3, -2), put('reactor', 0, -4)] },
  { name: 'more bunks', modules: [...across(-5, -4, 2), put('corridor', 2, -4), put('quarters', -3, -7)] },
  { name: 'second drill', modules: [put('drill', 3, -4)] },
  { name: 'third storage', modules: [put('storage', -3, -4)] },
  { name: 'a radar', modules: [put('radar', -5, 2)] },
  { name: 'fabricator III', modules: [put('corridor', 2, 3), put('fab3', -1, 3)] },
  { name: 'a gun', modules: [put('cannon', 3, -2)] },
  // It stands behind the armor plating instead of behind nothing.
  { name: 'a shield', modules: [put('shield', 3, 1), put('wedge', 6, 1)], instead: [put('wedge', 3, 1)] },
  { name: 'warpGnc', modules: [put('warpGnc', 0, -7)] },
  { name: 'manifold', modules: [put('manifold', -8, -6)] },
  { name: 'warpCore', modules: [put('warpCore', -7, 5)] },
];
/** Added before the project once there is armed company about. Two guns get through a shield, one hardly does. */
export const SECOND_GUN: Step = { name: 'second gun', modules: [put('corridor', 2, 4), put('cannon', 3, 4)] };

const same = (a: Placed, b: Placed) => a.type === b.type && a.x === b.x && a.y === b.y;
/** Everything that stands after some steps. */
export const shipAfter = (steps: readonly Step[]): Placed[] =>
  steps.reduce<Placed[]>((ship, { modules, instead = [] }) => [...ship.filter((m) => !instead.some((i) => same(i, m))), ...modules], []);

/** A ship as it stands and as it is planned. */
export const designOf = (ship: OwnShipView): DesignPart[] =>
  [...Object.entries(ship.modules), ...Object.entries(ship.ghosts)].map(([key, m]) => {
    const { type, x, y, rot } = { ...m, ...('moveTo' in m ? m.moveTo : null) };
    return { id: Number(key), type, x, y, rot };
  });

/** How far a ship has come with a plan. */
export interface Fit {
  /** What it has, each thing where the plan wants it. */
  design: DesignPart[];
  /** Something stands elsewhere now. */
  astray: boolean;
  /** What is still to be built, by step. Without what only moves. */
  missing: { step: Step; modules: Placed[] }[];
}
/**
 * Holds a ship against a plan, whichever ship it is: one that grew by this plan, the one everybody starts with, or a
 * second ship that has to go on as the main one. `without` names places as `type x y` that stay empty for good.
 */
export function fit(ship: readonly DesignPart[], steps: readonly Step[], without: readonly string[] = []): Fit {
  const left = new Map<ModuleType, DesignPart[]>();
  for (const m of ship) left.set(m.type, [...(left.get(m.type) ?? []), m]);
  const count = new Map([...left].map(([type, list]) => [type, list.length]));
  const wanted = (step: Step) => step.modules.filter((m) => !without.includes(`${m.type} ${m.x} ${m.y}`));
  // A step has begun as soon as there is anything of it, corridors aside.
  const begun = new Set<Step>();
  for (const step of steps) {
    const more = new Map<ModuleType, number>();
    for (const m of wanted(step)) if (m.type !== 'corridor') more.set(m.type, (more.get(m.type) ?? 0) + 1);
    for (const m of step.instead ?? []) more.set(m.type, (more.get(m.type) ?? 0) - 1);
    for (const [type, n] of more) {
      const has = Math.min(n, count.get(type) ?? 0);
      if (has <= 0) continue;
      begun.add(step);
      count.set(type, count.get(type)! - has);
    }
  }
  const gone = steps.flatMap((step) => (begun.has(step) ? (step.instead ?? []) : []));
  const places = steps.flatMap((step) =>
    wanted(step)
      .filter((m) => !begun.has(step) || !gone.some((g) => same(g, m)))
      .map((m) => ({ step, m, part: null as DesignPart | null })),
  );
  const take = (place: (typeof places)[number], test: (part: DesignPart) => boolean) => {
    const list = left.get(place.m.type);
    const i = list?.findIndex(test) ?? -1;
    if (i >= 0) [place.part] = list!.splice(i, 1);
  };
  // First whatever is in its place already, then the rest in the order of the plan.
  for (const p of places) take(p, (part) => part.x === p.m.x && part.y === p.m.y && part.rot === p.m.rot);
  for (const p of places) if (!p.part && begun.has(p.step)) take(p, () => true);
  const design = places.flatMap(({ m, part }) => (part ? [{ ...m, id: part.id }] : []));
  // What the plan has no place for stays where it is, as long as nothing else goes there.
  const over = [...left.values()].flat();
  return {
    design: [...design, ...over],
    astray: places.some(({ m, part }) => part && (part.x !== m.x || part.y !== m.y || part.rot !== m.rot)),
    missing: steps.flatMap((step) => {
      const modules = places.filter((p) => p.step === step && !p.part).map((p) => p.m);
      if (!begun.has(step))
        for (const { type } of step.instead ?? []) modules.splice(modules.findIndex((m) => m.type === type) >>> 0, 1);
      return modules.length ? [{ step, modules }] : [];
    }),
  };
}
/** The design with one more step in it, or only with everything in its place. */
export const withStep = (ship: readonly DesignPart[], steps: readonly Step[], more: readonly Placed[], without: readonly string[]) =>
  fit([...ship, ...more.map((m) => ({ ...m, id: null }))], steps, without).design;
