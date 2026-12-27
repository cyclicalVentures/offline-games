import { cellNumber, cellsOf, type DesignPart, type ModuleType, type OwnShipView, type Placed, type Rot } from '../../shared';

export const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
export const down = (x: number, from: number, to: number) =>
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
 * thrusters are at the back. The thruster that brakes is at the front, near the middle, so that it hardly turns the ship.
 * The two cells before its nozzle stay empty for good. Armor only comes after them.
 *
 * The first step is the ship everybody starts with, moved about. That costs four pieces of corridor.
 */
export const GROWTH: readonly Step[] = [
  {
    name: 'the first ship',
    modules: [
      ...down(-4, -3, 3), ...across(0, -3, 1), ...down(2, -1, 3),
      put('command', -3, -2), put('quarters', -1, -2), put('reactor', 0, 1),
      put('smallStorage', -3, 1), put('smallStorage', -3, -4),
      put('thruster', -6, -3, 2), put('thruster', -6, 3, 2), put('thruster', 3, 1),
      put('beam', 3, -1), put('airlock', 3, 0), put('drill', 3, 3), put('wedge', 4, 2),
    ],
  },
  { name: 'first fabricator', modules: [put('fab1', -3, 3)] },
  { name: 'second fabricator', modules: [...down(-4, 4, 5), put('fab1', -3, 5)] },
  { name: 'more storage', modules: [put('largeStorage', -8, -2)] },
  // The full holds slow the starter down. Both main nozzles can go on while the factory still lacks wafers or polymer.
  { name: 'more thrust', modules: [put('corridor', -4, -4), put('thruster', -6, -4, 2), put('thruster', -6, 4, 2)] },
  { name: 'fabricator II', modules: [put('fab2', -7, 0)] },
  { name: 'second reactor', modules: [...down(2, -3, -2), put('reactor', 0, -4)] },
  { name: 'more bunks', modules: [...across(-5, -4, 2), put('corridor', 2, -4), put('quarters', -4, -7)] },
  // Far from the middle they turn the ship as well as they brake it. A big one would hardly get round without them.
  { name: 'front thrusters', modules: [put('corridor', 2, -6), ...down(2, 4, 7), put('thruster', 3, -6), put('thruster', 3, 7)] },
  { name: 'second drill', modules: [put('drill', 3, -4)] },
  { name: 'third storage', modules: [...down(-4, 6, 7), put('smallStorage', -3, 7)] },
  { name: 'a radar', modules: [put('radar', -5, 2)] },
  { name: 'fabricator III', modules: [put('fab3', -1, 3, 1)] },
  { name: 'a gun', modules: [put('cannon', 3, -2)] },
  // It stands behind three pieces of armor.
  { name: 'a shield', modules: [put('shield', 3, 2), put('wedge', 5, 2), put('wedge', 6, 2)] },
  { name: 'warpGnc', modules: [put('warpGnc', -1, -7)] },
  { name: 'manifold', modules: [put('manifold', -8, -6)] },
  { name: 'warpCore', modules: [put('warpCore', -7, 5)] },
];
/** Two guns get through a shield, one hardly does. */
export const SECOND_GUN: Step = { name: 'second gun', modules: [...down(2, 4, 5), put('cannon', 3, 5)] };
/** Everything up to the project, without guns and shields, and the project itself. */
const PLAIN = GROWTH.filter((s) => s.name !== 'a gun' && s.name !== 'a shield');
/** How many of those steps come before the project. */
export const WORKS = PLAIN.findIndex((s) => s.name === 'warpGnc');
/**
 * The plan with a front of guns, shields and armor in it. The first `early` steps of that come after `after` of the
 * others, and the rest right before the project. Two steps may both name a piece of corridor. It is there once.
 */
export function planFor(front: readonly Step[], after = WORKS, early = 0): Step[] {
  return onceEach([...PLAIN.slice(0, after), ...front.slice(0, early), ...PLAIN.slice(after, WORKS), ...front.slice(early), ...PLAIN.slice(WORKS)]);
}
function onceEach(steps: readonly Step[]): Step[] {
  const there = new Set<string>();
  return steps.map((step) => ({
    ...step,
    modules: step.modules.filter((m) => {
      const key = `${m.type} ${m.x} ${m.y}`;
      if (m.type !== 'corridor') return true;
      return !there.has(key) && !!there.add(key);
    }),
  }));
}

const same = (a: Placed, b: Placed) => a.type === b.type && a.x === b.x && a.y === b.y;
/** Everything that stands after some steps. */
export function shipAfter(steps: readonly Step[]): Placed[] {
  const gone = steps.flatMap(({ instead = [] }) => instead);
  return steps.flatMap(({ modules }) => modules).filter((m) => !gone.some((g) => same(g, m)));
}

/** A ship as it stands and as it is planned. */
export const designOf = (ship: OwnShipView): DesignPart[] =>
  [...Object.entries(ship.modules), ...Object.entries(ship.ghosts)].map(([key, m]) => {
    const { type, x, y, rot } = { ...m, ...('moveTo' in m ? m.moveTo : null) };
    return { id: Number(key), type, x, y, rot };
  });

/**
 * Where ships from before have storage rooms of a size that nobody can build any more, and what stands in the same place
 * in the plan of today. They keep those rooms.
 */
const LONG_ROOMS: readonly { old: Placed; now: Placed }[] = [
  { old: put('storage', -3, 1), now: put('smallStorage', -3, 1) },
  { old: put('storage', -7, -2), now: put('largeStorage', -8, -2) },
  { old: put('storage', -3, -4), now: put('smallStorage', -3, -4) },
];
/** The plan for a ship that has some of the old rooms. */
function withOld(ship: readonly DesignPart[], steps: readonly Step[]): readonly Step[] {
  const rooms = ship.filter((m) => m.type === 'storage');
  if (!rooms.length) return steps;
  // The ones that stand in such a place first, then the others in the order of the plan.
  const there = LONG_ROOMS.filter(({ old }) => rooms.some((m) => same(m, old)));
  const kept = [...there, ...LONG_ROOMS.filter((r) => !there.includes(r))].slice(0, rooms.length);
  return steps.map((step) => ({ ...step, modules: step.modules.map((m) => kept.find(({ now }) => same(now, m))?.old ?? m) }));
}

/**
 * How the plan went until version 0.21.0, where it differs from today's: without brakes, with the shield where the brake
 * is now, and the bunks one cell further on. A ship that stands like that keeps its shape to the end. It gets its brakes
 * side by side at the end of the front corridor, below any gun or drill, which is as good and moves nothing.
 */
const BEFORE = new Map<string, Pick<Step, 'modules' | 'instead'>>([
  [
    'the first ship',
    {
      modules: [
        ...down(-4, -3, 3), ...across(0, -3, 1), ...down(2, -1, 2),
        put('command', -3, -2), put('quarters', -1, -2), put('reactor', 0, 1), put('smallStorage', -3, 1),
        put('thruster', -6, -3, 2), put('thruster', -6, 3, 2),
        put('beam', 3, -1), put('airlock', 3, 0), put('drill', 3, 2),
        put('wedge', 3, 1), put('wedge', 4, 1), put('wedge', 5, 1),
      ],
    },
  ],
  ['more bunks', { modules: [...across(-5, -4, 2), put('corridor', 2, -4), put('quarters', -3, -7)] }],
  ['front thrusters', { modules: [...down(2, 3, 7), put('thruster', 3, 6), put('thruster', 3, 7)] }],
  ['third storage', { modules: [put('smallStorage', -3, -4)] }],
  ['fabricator III', { modules: [put('corridor', 2, 3), put('fab3', -1, 3, 1)] }],
  ['a shield', { modules: [put('shield', 3, 1), put('wedge', 6, 1)], instead: [put('wedge', 3, 1)] }],
  ['second gun', { modules: [...down(2, 3, 4), put('cannon', 3, 4)] }],
  ['second heavy gun', { modules: [...down(2, 3, 4), put('heavyCannon', 3, 2), put('drill', 3, 4)], instead: [put('drill', 3, 2)] }],
  ['warpGnc', { modules: [put('warpGnc', 0, -7)] }],
]);
/** Positions unique to the 0.19–0.21 hulls, including an unaltered starter and a Warden.
 * A saved ship may have lost its drill or its shield. Check the rest of the bow and the upper deck too. */
const oldPlace = ({ type, x, y }: Placed) =>
  (type === 'storage' && x === -2 && y === 1) ||
  (type === 'quarters' && x === -3 && y === -7) ||
  (type === 'warpGnc' && x === 0 && y === -7) ||
  (type === 'wedge' && x >= 3 && y === 1) ||
  (x === 3 && ((type === 'shield' && y === 1) || (type === 'drill' && (y === 2 || y === 4)) || (type === 'heavyCannon' && y === 2)));
/** The plan in the shape that this ship was begun in. */
function shapeOf(ship: readonly DesignPart[], steps: readonly Step[]): readonly Step[] {
  // Only the plan of a Warp match has the project in it.
  if (!steps.some(({ name }) => name === 'warpGnc') || !ship.some(oldPlace)) return steps;
  return onceEach(steps.map((step) => ({ name: step.name, ...(BEFORE.get(step.name) ?? step) })));
}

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
export function fit(ship: readonly DesignPart[], plan: readonly Step[], without: readonly string[] = []): Fit {
  const steps = withOld(ship, shapeOf(ship, plan));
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
      .filter((m) => !gone.some((g) => same(g, m)))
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
  // What the plan has no place for stays where it is, until something of the plan stands there. Then it is taken apart.
  const taken = new Set(design.flatMap((m) => cellsOf(m).map((c) => cellNumber(c.x, c.y))));
  const over = [...left.values()].flat().filter((m) => !cellsOf(m).some((c) => taken.has(cellNumber(c.x, c.y))));
  const missing = steps.flatMap((step) => {
    const modules = places.filter((p) => p.step === step && !p.part).map((p) => p.m);
    if (!begun.has(step))
      for (const { type } of step.instead ?? []) modules.splice(modules.findIndex((m) => m.type === type) >>> 0, 1);
    return modules.length ? [{ step, modules }] : [];
  });
  // Pieces of corridor for something that stands already come first, or bots could not get to it.
  const onlyWays = ({ step, modules }: Fit['missing'][number]) => begun.has(step) && modules.every((m) => m.type === 'corridor');
  return {
    design: [...design, ...over],
    astray: places.some(({ m, part }) => part && (part.x !== m.x || part.y !== m.y || part.rot !== m.rot)),
    missing: [...missing.filter(onlyWays), ...missing.filter((m) => !onlyWays(m))],
  };
}
/** The design with one more step in it, or only with everything in its place. */
export const withStep = (ship: readonly DesignPart[], steps: readonly Step[], more: readonly Placed[], without: readonly string[]) =>
  fit([...ship, ...more.map((m) => ({ ...m, id: null }))], steps, without).design;
