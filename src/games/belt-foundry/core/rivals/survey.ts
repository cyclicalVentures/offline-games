import {
  BOT_RANGE,
  GOODS,
  RAW,
  RECIPES,
  addStock,
  bomOf,
  distance,
  expand,
  units,
  type Command,
  type Good,
  type MadeGood,
  type OwnShipView,
  type RivalDifficulty,
  type Stock,
  type View,
} from '../../shared';
import { newPurse, type Purse } from './purse';
import { choose, newGoal, type Goal } from './goals';
import { designOf, fit, type Fit, type Step } from './growth';
import { GUARD, STEEL, coreOfGuard, wantsGuard } from './guard';
import { look, type Sight } from './sights';
import { AMMO, STRONG, armed, firepower, inTheOpen, progress, type War } from './war';
import type { Haul } from './worth';

/** Ore it wants to have a use for before it stops planning further ahead. */
const AHEAD = 160;
/** How long it stays wary after it met somebody armed or was shot at. */
const WARY = 6000;

/** What a rival remembers between two looks. Plain JSON, like the rest of the state. */
export interface Mind {
  /** Which kind of rival this is. The first kind, in `first`, has no mark. */
  brain: 2;
  /** Earliest retry for a Courier trip, absent on single-ship starts. */
  courierNext?: number;
  /** Its main ship. */
  ship: number;
  /** What it is after, and the armed ships of others it saw. */
  goal: Goal;
  sights: Record<number, Sight>;
  /** What each of its ships is at, by the name in its list of branches. */
  duty: { main: string; second: string };
  errand: { kind: 'idle' | 'mine' | 'scout' | 'depot' | 'home' | 'aside' | 'gather' | 'watch' | 'claim'; target: number; since: number };
  /** Rocks that were no use, and the tick when they are worth another look. */
  skip: Record<number, number>;
  /** A place for the next step was blocked this many times. */
  blocked: number;
  /** Ore a rock was last seen with. */
  left: Record<number, Stock>;
  /** Strength of all modules together when it last looked, to notice an attack. */
  strength: number;
  fled: number;
  /** When it last left the reach of the quasar to have its rooms mended. */
  mends?: number;
  /** The most strength that all rooms of its ship ever had together. */
  full?: number;
  /** Ore its storage rooms turn away for now. */
  refuse: Good[];
  /** It does not think about the depot again before this tick, and has offered what it can spare on this visit. */
  shut: number;
  offered: boolean;
  /**
   * Ore in the rock it is at, or loose goods around it, when it last got on, and when that was. At a rock also the cells
   * that were left then, and when the ore last got less. A mind from before rules 39 has no such two. See `getsOn`.
   */
  gain: { ore: number; tick: number; solid?: number; fed?: number };
  /** The fight it is in, and the tick before which it starts no other. */
  war: War | null;
  peace: number;
  /** When each company last shot at it, and up to when it has read the news. */
  feuds: Record<number, number>;
  /** What it knows of the goods of whoever it robbed, by company, and the most it has seen of each ship, in ore. */
  hauls: Record<number, Haul>;
  sizes: Record<number, number>;
  /** When it last saw an armed ship where fighting is allowed. */
  met: number;
  heard: number;
  /** Second ships it has laid out, places it tried for the present one, and when it did. */
  guards: number;
  tries: number;
  laid: number;
  /** What it took apart for its materials and will not build again, as `type x y`. */
  scrapped: string[];
  /** Since when its ship cannot get about and lacks something for that, or 0. Not there in a mind from before 0.16. */
  stuck?: number;
  /** Since when it has been getting goods together for one, or 0. */
  wish: number;
  /** No use looking for loose goods before this tick. */
  picked: number;
  /** What it brought to a station to sell although it has a use for it later on. */
  offers?: Stock;
  /** Flights to an exchange in a row that did not get it alongside. Not there without any. */
  missed?: number;
  /** When a room last came apart for the sake of its airlock. Not there without one. */
  apart?: number;
  /** Orders it can still give. */
  purse: Purse;
}
/** After so many of those it thinks of something else for as many ticks. Trying again at every look would never end. */
export const MISSES = { most: 3, rest: 600 };
export const newMind = (): Mind => ({
  brain: 2,
  ship: 0,
  goal: newGoal(),
  sights: {},
  duty: { main: '', second: '' },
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
  war: null,
  peace: 0,
  feuds: {},
  hauls: {},
  sizes: {},
  met: -1e9,
  heard: 0,
  guards: 0,
  tries: 0,
  laid: -1e9,
  scrapped: [],
  stuck: 0,
  wish: 0,
  picked: 0,
  purse: newPurse(),
});

/** What it knows when it decides. */
export interface Survey {
  difficulty?: RivalDifficulty;
  /** Only while replaying saved orders. Never part of a view or a saved mind. */
  replay38?: boolean;
  view: View;
  mind: Mind;
  id: number;
  ship: OwnShipView;
  courier?: { id: number; ship: OwnShipView } | null;
  /** Its second ship once that flies, and the one it is still building. */
  guard: { id: number; ship: OwnShipView } | null;
  site: { id: number; ship: OwnShipView } | null;
  /** Everything of its own that is aboard, also loaded in machines, in hands or half made. */
  stock: Record<Good, number>;
  /** Free slots in the storage rooms. */
  slots: number;
  /** The plan for its main ship, and how far that has come. */
  plan: readonly Step[];
  fit: Fit;
  /** What is still to be built, first things first, with the bill for each. */
  steps: { step: Step; bill: Stock }[];
  /** Two modules of the project stand. What can wait until the third does as well is not planned any more. */
  last: boolean;
  /** Ore still to be found for the steps it works on now, and for the first two of them. */
  wants: Stock;
  soon: Stock;
  /** The bills of those steps, as one list each. */
  now: Stock;
  first: Stock;
  /** Ore still to be found for everything that is left to build. */
  whole: Stock;
  /** What it has and will never need, and what it could still use of every good. */
  spare: Stock;
  use: Stock;
  /** Ores it needs that are in no rock it knows of. */
  scarce: Good[];
}

const EXTRA = new Set<string>(['plating', 'wedge', 'interceptor', 'radar']);
/** What it can do without until the project is finished: armor and the like, and every drill but one. */
export const canWait = ({ type }: { type: string }, { modules }: OwnShipView) => EXTRA.has(type) || (type === 'drill' && Object.values(modules).some((m) => m.type === 'drill'));

/** The issued Courier has its own job. A captured ship or a Warden can still escort the miner.
 * A lone surviving Courier is still a ship. With no fleet marker old selections stay identical. */
export function fleetOf(view: View, mind: Mind) {
  const mine = Object.entries(view.ships).filter((e): e is [string, OwnShipView] => e[1].own && !e[1].derelict && e[1].activity !== 'foundation');
  // Without a crew a ship does nothing any more, however big it is, as long as there is another one that has some.
  const manned = mine.filter(([, ship]) => ship.crew.bots);
  const own = manned.length ? manned : mine;
  if (!own.length) return null;
  const issued = manned.find(([, h]) => h.courier);
  const others = own.filter(([, h]) => !h.courier);
  const candidates = others.length ? others : own;
  const size = (ship: OwnShipView) => Object.keys(ship.modules).length;
  const [key, ship] = candidates.reduce((a, b) => (Number(b[0]) === mind.ship || size(b[1]) > size(a[1]) + 6 ? b : a));
  const id = Number(key);
  const other = others.find(([k]) => Number(k) !== id);
  const guard = other ? { id: Number(other[0]), ship: other[1] } : null;
  const courier = issued && Number(issued[0]) !== id ? { id: Number(issued[0]), ship: issued[1] } : null;
  return { id, ship, guard, courier };
}

export function survey(view: View, mind: Mind, difficulty: RivalDifficulty = 'standard'): Survey | null {
  // A rival from before it kept these has nothing to remember.
  mind.hauls ??= {};
  mind.sizes ??= {};
  const fleet = fleetOf(view, mind);
  if (!fleet) return null;
  const { id, ship, guard, courier } = fleet;
  // Another ship than before, perhaps because the old one is gone. It starts afresh.
  if (id !== mind.ship) {
    const { skip, left, shut, feuds, hauls, sizes, met, heard, peace, guards, laid, sights, purse } = mind;
    Object.assign(mind, newMind(), { ship: id, skip, left, shut, feuds, hauls, sizes, met, heard, peace, guards, laid, sights, purse });
  }
  // Out of reach of its bots a half built ship is nothing to wait for.
  const found = Object.entries(view.ships).find(
    (e): e is [string, OwnShipView] =>
      e[1].own && e[1].activity === 'foundation' && units(e[1].shortfall) > 0 && far(ship, e[1]) < BOT_RANGE + ship.radius,
  );
  const site = found ? { id: Number(found[0]), ship: found[1] } : null;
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
  if (Object.entries(view.ships).some(([k, o]) => !o.own && !o.derelict && armed(o) && inTheOpen(view, Number(k)))) mind.met = view.tick;
  // Whoever was shot at or met somebody armed lately wants more than one gun.
  const wary = view.tick - Math.max(mind.met, ...Object.values(mind.feuds)) < WARY;
  const lost = RAW.filter((g) => !Object.values(view.rocks).some((r) => r.ores.includes(g)));
  /** Extras never cost ore that the project could run out of, as far as it knows. */
  const affordable = (bill: Stock, rest: Stock = {}) => {
    const { raw } = expand(addStock({ ...rest }, bill), stock);
    const needs = expand(bill, stock).raw;
    return RAW.every((g) => !needs[g] || known(view, mind, g) >= raw[g]!);
  };
  look(view, mind);
  const plan = choose(view, mind, ship, difficulty);
  const fitted = fit(designOf(ship), plan, mind.scrapped);
  const last = progress(view.corps[view.seat]) >= 2;
  const missing = last
    ? fitted.missing.map(({ step, modules }) => ({ step, modules: modules.filter((m) => !canWait(m, ship)) })).filter(({ modules }) => modules.length)
    : fitted.missing;
  const steps = missing.map(({ step, modules }) => ({
    step: { ...step, modules },
    bill: modules.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), {} as Stock),
  }));
  // A second ship when there is a reason for one, and first of all what a half built one still lacks: its core, then the rest.
  const second = (core: Stock, rest: Stock) => {
    if (units(rest)) steps.unshift({ step: { name: 'rest of the second ship', modules: [] }, bill: rest });
    if (units(core)) steps.unshift({ step: { name: 'second ship', modules: [] }, bill: core });
  };
  if (site) {
    const core: Stock = {},
      rest: Stock = {};
    for (const ghost of Object.values(site.ship.ghosts)) {
      const bill = ghost.core ? core : rest;
      addStock(bill, ghost.wanting);
      addStock(bill, ghost.incoming, -1);
    }
    second(core, rest);
  } else if (guard && Object.keys(guard.ship.ghosts).length) second({}, guard.ship.shortfall);
  else if (!guard && wantsGuard(view, mind, ship)) {
    const bill = GUARD.modules.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), { steel: AMMO } as Stock);
    if (affordable(bill, steps.reduce((sum, more) => addStock(sum, more.bill), {} as Stock))) {
      const core = coreOfGuard(view.project);
      second(core, addStock({ ...bill }, core, -1));
      mind.wish ||= view.tick;
      // It takes too long. The project cannot wait for it.
      if (view.tick - mind.wish > 1800) Object.assign(mind, { laid: view.tick, wish: 0 });
    }
  } else mind.wish = 0;
  // Guns are no use without steel, so there is always some for a while after a meeting, before a raid, and as soon as it has more than one.
  // The ship that does the fighting gets it.
  const loads = (guard ?? { ship }).ship.cargo.stock.steel ?? 0;
  const more = guard ? STEEL - loads : AMMO;
  if ((wary || mind.goal.kind === 'raid' || firepower(ship) >= STRONG) && loads < AMMO && armed(ship) && affordable({ steel: more }))
    steps.unshift({ step: { name: 'steel for the guns', modules: [] }, bill: { steel: more } });
  // What was planned or damaged before comes first.
  if (units(ship.shortfall)) steps.unshift({ step: { name: 'repairs', modules: [] }, bill: ship.shortfall });
  for (const [rock, r] of Object.entries(view.rocks)) if (r.stock) mind.left[Number(rock)] = r.stock;
  const slots = ship.cargo.slots - ship.cargo.used;
  // Relaxed prepares the next two refits. It still knows the full bill, so
  // it won't sell scarce parts that the project will need later.
  let count = 0,
    wants: Stock = {},
    soon: Stock = {},
    now: Stock = {},
    first: Stock = {};
  for (const { all } of bills(steps)) {
    if (difficulty === 'relaxed' && count >= 2) break;
    const { raw } = expand(all, stock);
    if (count >= 2 && units(raw) > Math.min(AHEAD, slots * 12)) break;
    [wants, now] = [raw, all];
    if (count < 2) [soon, first] = [raw, all];
    count++;
  }
  const all = steps.reduce((sum, { bill }) => addStock(sum, bill), {} as Stock);
  const { raw: whole, batches } = expand(all, stock);
  for (const [good, n] of Object.entries(batches) as [MadeGood, number][]) addStock(all, RECIPES[good].inputs, n);
  // Steel is never spare as a whole: guns and repairs need some.
  addStock(all, { steel: 40 });
  const spare: Stock = {},
    use: Stock = {};
  for (const g of GOODS) {
    const more = (all[g] ?? 0) - stock[g];
    if (more < 0) spare[g] = -more;
    else if (more > 0) use[g] = more;
  }
  const scarce = lost.filter((g) => whole[g]);
  return { view, mind, difficulty, id, ship, guard, courier, site, stock, slots, plan, fit: fitted, steps: steps.slice(0, count), last, wants, soon, now, first, whole, spare, use, scarce };
}

/** Bills of the first steps added up, one more step each time. */
export function* bills(steps: readonly { bill: Stock }[]): Generator<{ all: Stock; before: Stock }> {
  let before: Stock = {};
  for (const { bill } of steps) {
    const all = addStock({ ...before }, bill);
    yield { all, before };
    before = all;
  }
}
/** Units of an ore in all the rocks it knows, as they were when it last looked. */
function known(view: View, mind: Mind, good: Good): number {
  return Object.entries(view.rocks).reduce((sum, [id, r]) => sum + ((r.stock ?? mind.left[Number(id)])?.[good] ?? (r.ores.includes(good) ? 60 : 0)), 0);
}
/** Back to its own start, where nobody can shoot. */
export const homeward = ({ view }: Survey, ship: number): Command => {
  const { x, y } = view.map.zones[view.seat];
  return { type: 'move', ship, x: Math.round(x), y: Math.round(y), heading: null, queue: false };
};
export const isSafe = ({ view }: Survey, ship: { x: number; y: number }) => {
  const { x, y, radius } = view.map.zones[view.seat];
  return distance(ship.x, ship.y, x, y) < radius * 0.8;
};
/** The station that is the shortest way off. Everything that has to do with trade asks here where that is. */
export const station = ({ map }: View, from: { x: number; y: number }) => map.stations.reduce((a, b) => (far(from, b) < far(from, a) ? b : a));
export const far = (a: { x: number; y: number }, b: { x: number; y: number }) => distance(a.x, a.y, b.x, b.y);
