import {
  CELL,
  GOODS,
  MADE,
  MODULES,
  RAW,
  RECIPES,
  addStock,
  bomOf,
  distance,
  expand,
  flightTime,
  headingTo,
  units,
  type Command,
  type DesignPart,
  type Good,
  type MadeGood,
  type ModuleDef,
  type OwnShipView,
  type RockView,
  type Stock,
  type View,
} from '../../shared';
import { perform } from '../orders';
import { viewFor } from '../seat';
import type { State } from '../state';
import { GROWTH, type Step } from './growth';

/**
 * Rivals play by the same rules as everybody else. They get the view of their
 * own seat, fog and all, and answer with the same commands a player gives. There
 * is one kind of rival and it has no advantage of any sort.
 */

/** Ticks between two looks at the view. */
const LOOK = 20;
/** Ore it wants to have a use for before it stops planning further ahead. */
const AHEAD = 160;
/** Units a drill cuts a second out of ordinary rock, for guessing how long a stop takes. */
const CUTS = 1.6;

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
  gain: { ore: 0, tick: 0 },
});

export function runRivals(state: State) {
  for (const corp of state.corps) {
    if (corp.human || corp.conceded || (state.tick + corp.seat * 7) % LOOK) continue;
    const mind = (corp.mind ??= newMind()) as Mind;
    for (const command of decide(viewFor(state, corp.seat), mind)) {
      const answer = perform(state, corp.seat, command);
      if (command.type === 'refit' && !answer.ok && answer.code === 'obstructed') mind.blocked++;
      if (command.type === 'refit' && answer.ok) mind.blocked = 0;
    }
  }
}

interface Survey {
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
  /** Some ore the project needs is in no rock it knows of. */
  unknown: boolean;
}

/** All of a rival's judgement: its own view, its own memory, and nothing else. */
export function decide(view: View, mind: Mind): Command[] {
  const s = survey(view, mind);
  if (!s) return [];
  return [...settings(s), ...recipes(s), ...build(s), ...travel(s)];
}

function survey(view: View, mind: Mind): Survey | null {
  const own = Object.entries(view.ships).filter((e): e is [string, OwnShipView] => e[1].own && !e[1].derelict);
  if (!own.length) return null;
  const size = (ship: OwnShipView) => Object.keys(ship.modules).length;
  const [key, ship] = own.reduce((a, b) => (Number(b[0]) === mind.ship || size(b[1]) > size(a[1]) + 6 ? b : a));
  const id = (mind.ship = Number(key));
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
  const { raw } = expand(all, stock);
  const unknown = RAW.some((g) => raw[g] && !Object.values(view.rocks).some((r) => r.ores.includes(g)));
  return { view, mind, id, ship, stock, slots, steps: steps.slice(0, count), wants, soon, unknown };
}

/** Switches, stance and collecting, whenever they are not as they should be. */
function settings({ ship, id, stock, slots, wants }: Survey): Command[] {
  const list: Command[] = [];
  // When space runs out it leaves ore outside that it has no use for.
  const refused = RAW.filter((g) => !wants[g] && stock[g] > 20 && slots < 8);
  const allow = refused.length ? GOODS.filter((g) => !(refused as readonly Good[]).includes(g)) : null;
  for (const [module, m] of Object.entries(ship.modules))
    if (m.storage && String(m.storage.allow) !== String(allow) && (allow || slots > 10))
      list.push({ type: 'setStorage', ship: id, module: Number(module), allow });
  if (!ship.collect) list.push({ type: 'setCollect', ship: id, on: true });
  if (ship.stance !== 'defend') list.push({ type: 'setStance', ship: id, stance: 'defend' });
  for (const [module, m] of Object.entries(ship.modules))
    if (!m.on) list.push({ type: 'setActive', ship: id, module: Number(module), on: true });
  return list;
}

/** Bills of the first steps added up, one more step each time. */
function* bills(steps: Survey['steps']): Generator<{ all: Stock; before: Stock }> {
  let before: Stock = {};
  for (const { bill } of steps) {
    const all = addStock({ ...before }, bill);
    yield { all, before };
    before = all;
  }
}

/** Gives every fabricator the most useful thing it has the ingredients for. */
function recipes(s: Survey): Command[] {
  const { ship, id, stock, steps } = s;
  const list: Command[] = [];
  const fabs = Object.entries(ship.modules)
    .flatMap(([module, m]) => (m.fab ? [{ module: Number(module), fab: m.fab, tier: (MODULES[m.type] as ModuleDef).fab!.tier }] : []))
    .sort((a, b) => b.tier - a.tier || a.module - b.module);
  const free = { ...stock };
  const working: Partial<Record<MadeGood, number>> = {};
  const idle = fabs.filter(({ fab }) => {
    // A running batch is never thrown away.
    if (!fab.batch || !fab.good) return true;
    working[fab.good] = (working[fab.good] ?? 0) + 1;
    return false;
  });
  const plans = [...bills(steps)].map(({ all, before }) => ({ before, batches: expand(all, stock).batches }));
  for (const { module, fab, tier } of idle) {
    let pick: { good: MadeGood; batches: number } | null = null;
    for (const { before, batches } of plans) {
      for (let i = MADE.length - 1; i >= 0 && !pick; i--) {
        const good = MADE[i];
        const recipe = RECIPES[good];
        const left = batches[good] ?? 0;
        if (recipe.tier > tier || left <= (working[good] ?? 0)) continue;
        const ready = (Object.entries(recipe.inputs) as [Good, number][]).every(
          ([g, n]) => free[g] - (before[g] ?? 0) >= n,
        );
        if (ready) pick = { good, batches: left };
      }
      if (pick) break;
    }
    if (!pick) {
      // Nothing to do. Parts that wait in it for another batch are needed elsewhere.
      if (fab.good && !plans.some(({ batches }) => batches[fab.good!]))
        list.push({ type: 'setRecipe', ship: id, module, good: null, limit: null });
      continue;
    }
    const { good, batches } = pick;
    working[good] = (working[good] ?? 0) + 1;
    addStock(free, RECIPES[good].inputs, -1);
    const limit = stock[good] + batches * RECIPES[good].output;
    if (fab.good !== good || fab.limit === null || Math.abs(fab.limit - limit) > RECIPES[good].output)
      list.push({ type: 'setRecipe', ship: id, module, good, limit });
  }
  return list;
}

/** Adds the next step as soon as everything for it is aboard. */
function build({ view, ship, id, steps, mind }: Survey): Command[] {
  const [next] = steps;
  if (!next?.step.modules.length || !ship.still) return [];
  const has = (Object.entries(next.bill) as [Good, number][]).every(
    ([g, n]) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) >= n,
  );
  if (!has) return [];
  void view;
  void mind;
  const old = [...Object.entries(ship.modules), ...Object.entries(ship.ghosts)].map(
    ([key, { type, x, y, rot }]): DesignPart => ({ id: Number(key), type, x, y, rot }),
  );
  return [{ type: 'refit', ship: id, modules: [...old, ...next.step.modules.map((m) => ({ ...m, id: null }))] }];
}

/** Where the ship goes: to ore it needs, to places nobody has seen, or home when somebody shoots. */
function travel(s: Survey): Command[] {
  const { view, mind, ship, id } = s;
  const { tick } = view;
  const go = (kind: Mind['errand']['kind'], target: number, command: Command | null): Command[] => {
    mind.errand = { kind, target, since: tick };
    mind.gain = { ore: 0, tick };
    return command ? [command] : [];
  };
  const home = view.map.zones[view.seat];
  const strength = Object.values(ship.modules).reduce((n, m) => n + (m.health * MODULES[m.type].integrity) / 100, 0);
  const hit = strength < mind.strength - 30;
  mind.strength = strength;
  const safe = distance(ship.x, ship.y, home.x, home.y) < home.radius * 0.8;
  if (hit && !safe && tick - mind.fled > 600) {
    mind.fled = tick;
    return go('home', 0, { type: 'move', ship: id, x: Math.round(home.x), y: Math.round(home.y), heading: null, queue: false });
  }
  const { errand } = mind;
  if (errand.kind === 'home' && ship.route.length) return [];
  if (errand.kind === 'aside' && ship.route.length) return [];

  // Something is in the way of the next step.
  if (mind.blocked >= 2) {
    mind.blocked = 0;
    const [near] = Object.values(view.rocks).sort((a, b) => far(ship, a) - far(ship, b));
    const away = near ? Math.max(1, far(ship, near)) : 1;
    const back = 30 * CELL;
    const x = ship.x + ((ship.x - (near?.x ?? 0)) / away) * back,
      y = ship.y + ((ship.y - (near?.y ?? 0)) / away) * back;
    return go('aside', 0, { type: 'move', ship: id, x: Math.round(x), y: Math.round(y), heading: ship.heading, queue: false });
  }

  const { wants } = s;
  if (errand.kind === 'mine') {
    const rock = view.rocks[errand.target] as RockView | undefined;
    const holds = (g: Good) => mind.left[errand.target]?.[g] ?? (rock!.ores.includes(g) ? 1 : 0);
    const useful = !!rock && RAW.some((g) => wants[g] && holds(g));
    // Ore it wants has to come in while it is there. If not, something is wrong with this rock.
    const ore = RAW.reduce((n, g) => n + (wants[g] || s.stock[g] > mind.gain.ore ? s.stock[g] : 0), 0);
    if (ship.activity !== 'mining' || ore > mind.gain.ore) mind.gain = { ore, tick };
    const idle = tick - mind.gain.tick > 450;
    if (useful && s.slots > 1 && ship.route.length && !idle) return [];
    if (rock && (!ship.route.length || idle)) mind.skip[errand.target] = tick + 3000;
  }
  if (errand.kind === 'scout' && ship.route.length && tick - errand.since < 1800) return [];
  if (s.slots <= 1 && units(ship.cargo.stock)) return dump(s, wants);
  if (!units(wants) && !s.unknown) return [];
  const rock = units(wants) ? bestRock(s) : null;
  if (rock !== null) {
    if (errand.kind === 'mine' && errand.target === rock && ship.route.length) return [];
    return go('mine', rock, { type: 'mine', ship: id, rock, queue: false });
  }
  const spot = unseen(s);
  if (!spot) return [];
  return go('scout', 0, { type: 'move', ship: id, ...spot, heading: headingTo(spot.x - ship.x, spot.y - ship.y), queue: false });
}
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => distance(a.x, a.y, b.x, b.y);

function bestRock({ view, mind, ship, wants, soon }: Survey): number | null {
  let best: number | null = null,
    most = 0;
  for (const [key, rock] of Object.entries(view.rocks)) {
    const id = Number(key);
    if ((mind.skip[id] ?? 0) > view.tick || rock.kind !== 'asteroid') continue;
    // Out of sight it only knows what it saw last, and else guesses by size.
    const solid = rock.cells.reduce((sum, row) => sum + row.replace(/\./g, '').length, 0);
    const inside = rock.stock ?? mind.left[id];
    let value = 0,
      amount = 0;
    for (const g of rock.ores) {
      const there = inside ? (inside[g] ?? 0) : (solid * 1.8) / rock.ores.length;
      const take = Math.min(there, wants[g] ?? 0);
      amount += take;
      value += take + 3 * Math.min(there, soon[g] ?? 0);
    }
    if (!value) continue;
    const trip = flightTime(ship.handling, far(ship, rock)) ?? 1e4;
    const score = value / (trip + 10 + amount / CUTS);
    if (score > most) {
      most = score;
      best = id;
    }
  }
  return best;
}

/** The nearest place it has not seen yet, not too close to the edge. */
function unseen({ view, ship }: Survey): { x: number; y: number } | null {
  const { fog, radius } = view.map;
  let best: { x: number; y: number } | null = null,
    least = Infinity;
  fog.seen.forEach((line, row) => {
    for (let column = 0; column < line.length; column++) {
      if (line[column] === '1') continue;
      const x = -radius + (column + 0.5) * fog.tile,
        y = -radius + (row + 0.5) * fog.tile;
      const out = distance(0, 0, x, y) / radius;
      if (out > 0.88 || out < 0.2) continue;
      const cost = distance(ship.x, ship.y, x, y);
      if (cost < least) {
        least = cost;
        best = { x: Math.round(x), y: Math.round(y) };
      }
    }
  });
  return best;
}

/** Everything is full: lets go of what it has far too much of. */
function dump({ ship, id }: Survey, wants: Stock): Command[] {
  let worst: Good | null = null,
    most = 40;
  for (const g of RAW) {
    const extra = (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0);
    if (!wants[g] && extra > most) {
      most = extra;
      worst = g;
    }
  }
  return worst ? [{ type: 'jettison', ship: id, goods: { [worst]: 20 } }] : [];
}
