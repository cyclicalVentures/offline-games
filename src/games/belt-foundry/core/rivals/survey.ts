import {
  GOODS,
  RAW,
  RECIPES,
  addStock,
  bomOf,
  distance,
  expand,
  units,
  type Good,
  type MadeGood,
  type OwnShipView,
  type Stock,
  type View,
} from '../../shared';
import { GROWTH, type Step } from './growth';

/** Ore it wants to have a use for before it stops planning further ahead. */
const AHEAD = 160;

/** What a rival remembers between two looks. Plain JSON, like the rest of the state. */
export interface Mind {
  /** Its main ship. */
  ship: number;
  errand: { kind: 'idle' | 'mine' | 'scout' | 'depot' | 'home' | 'aside'; target: number; since: number };
  /** Rocks that were no use, and the tick when they are worth another look. */
  skip: Record<number, number>;
  /** A place for the next step was blocked this many times. */
  blocked: number;
  /** Ore a rock was last seen with. */
  left: Record<number, Stock>;
  /** Strength of all modules together when it last looked, to notice an attack. */
  strength: number;
  fled: number;
  /** Ore its storage rooms turn away for now. */
  refuse: Good[];
  /** It does not think about the depot again before this tick, and has offered what it can spare on this visit. */
  shut: number;
  offered: boolean;
  /** Ore aboard when it last grew at this rock, and when that was. */
  gain: { ore: number; tick: number };
}
export const newMind = (): Mind => ({
  ship: 0,
  errand: { kind: 'idle', target: 0, since: 0 },
  skip: {},
  blocked: 0,
  left: {},
  strength: 0,
  fled: -1e9,
  refuse: [],
  shut: 0,
  offered: false,
  gain: { ore: 0, tick: 0 },
});


/** What it knows when it decides. */
export interface Survey {
  view: View;
  mind: Mind;
  id: number;
  ship: OwnShipView;
  /** Everything of its own that is aboard, also loaded in machines, in hands or half made. */
  stock: Record<Good, number>;
  /** Free slots in the storage rooms. */
  slots: number;
  /** What is still to be built, first things first, with the bill for each. */
  steps: { step: Step; bill: Stock }[];
  /** Ore still to be found for the steps it works on now, and for the first two of them. */
  wants: Stock;
  soon: Stock;
  /** Ore still to be found for everything that is left to build. */
  whole: Stock;
  /** What it has and will never need. */
  spare: Stock;
  /** Ores it needs that are in no rock it knows of. */
  scarce: Good[];
}

export function survey(view: View, mind: Mind): Survey | null {
  const own = Object.entries(view.ships).filter((e): e is [string, OwnShipView] => e[1].own && !e[1].derelict);
  if (!own.length) return null;
  const size = (ship: OwnShipView) => Object.keys(ship.modules).length;
  const [key, ship] = own.reduce((a, b) => (Number(b[0]) === mind.ship || size(b[1]) > size(a[1]) + 6 ? b : a));
  const id = Number(key);
  // Another ship than before, perhaps because the old one is gone. It starts afresh.
  if (id !== mind.ship) {
    const { skip, left, shut } = mind;
    Object.assign(mind, newMind(), { ship: id, skip, left, shut });
  }
  const stock = Object.fromEntries(GOODS.map((g) => [g, ship.cargo.stock[g] ?? 0])) as Record<Good, number>;
  const add = (more: Stock | undefined, times = 1) => {
    for (const g of GOODS) if (more?.[g]) stock[g] += more[g]! * times;
  };
  for (const m of Object.values(ship.modules)) {
    add(m.output);
    if (!m.fab) continue;
    add(m.input?.stock);
    if (m.fab.batch && m.fab.good) stock[m.fab.good] += RECIPES[m.fab.good].output;
  }
  for (const bot of Object.values(view.bots))
    if (bot.home.ship === id && bot.carrying && bot.carrying !== 'energy' && bot.task !== 'build')
      stock[bot.carrying.good] += bot.carrying.n;
  const there = new Set(
    [...Object.values(ship.modules), ...Object.values(ship.ghosts)].map((m) => `${m.type} ${m.x} ${m.y}`),
  );
  const steps = GROWTH.flatMap((step) => {
    const modules = step.modules.filter((m) => !there.has(`${m.type} ${m.x} ${m.y}`));
    if (!modules.length) return [];
    const bill = modules.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), {} as Stock);
    return [{ step: { ...step, modules }, bill }];
  });
  // What was planned or damaged before comes first.
  if (units(ship.shortfall)) steps.unshift({ step: { name: 'repairs', modules: [] }, bill: ship.shortfall });
  for (const [rock, r] of Object.entries(view.rocks)) if (r.stock) mind.left[Number(rock)] = r.stock;
  const slots = ship.cargo.slots - ship.cargo.used;
  // It works on as many steps at once as there is room for the goods.
  let count = 0,
    wants: Stock = {},
    soon: Stock = {};
  for (const { all } of bills(steps)) {
    const { raw } = expand(all, stock);
    if (count >= 2 && units(raw) > Math.min(AHEAD, slots * 12)) break;
    wants = raw;
    if (count < 2) soon = raw;
    count++;
  }
  const all = steps.reduce((sum, { bill }) => addStock(sum, bill), {} as Stock);
  const { raw: whole, batches } = expand(all, stock);
  for (const [good, n] of Object.entries(batches) as [MadeGood, number][]) addStock(all, RECIPES[good].inputs, n);
  // Steel is never spare as a whole: guns and repairs need some.
  addStock(all, { steel: 40 });
  const spare: Stock = {};
  for (const g of GOODS) if (stock[g] > (all[g] ?? 0)) spare[g] = stock[g] - (all[g] ?? 0);
  const scarce = RAW.filter((g) => whole[g] && !Object.values(view.rocks).some((r) => r.ores.includes(g)));
  return { view, mind, id, ship, stock, slots, steps: steps.slice(0, count), wants, soon, whole, spare, scarce };
}

/** Bills of the first steps added up, one more step each time. */
export function* bills(steps: Survey['steps']): Generator<{ all: Stock; before: Stock }> {
  let before: Stock = {};
  for (const { bill } of steps) {
    const all = addStock({ ...before }, bill);
    yield { all, before };
    before = all;
  }
}
export const far = (a: { x: number; y: number }, b: { x: number; y: number }) => distance(a.x, a.y, b.x, b.y);
