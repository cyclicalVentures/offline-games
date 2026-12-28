import { RECIPES, units, type Good, type MadeGood, type Stock } from './goods';
import { doorsOf, hallwaysOf, inspect, objection, type DesignPart } from './layout';
import { MODULES, type ModuleDef, type ModuleType } from './modules';
import { SALVAGE_PRICES, bomOf } from './project';
import type { ModuleId, ShipId } from './units';
import type { OwnModuleView, OwnShipView, View } from './view';

/**
 * A ship without a working airlock. Its bots cannot fetch anything from an exchange, from another ship or from outside, so whatever a new
 * airlock is made of has to be aboard already. What lies at an exchange is of no use to it, however near that is. These are the ways that the
 * rules leave for it. Nothing here changes anything, and it knows no more than the player does.
 */

/** Below this health in percent a room does not work. */
const WORKS = 30;
const works = (m: OwnModuleView) => m.health >= WORKS && !m.leaving;

/** No airlock of it works, or the last one is about to be taken apart. A ship that is still being built is another matter. */
export const isShut = ({ modules, activity, emergency }: Pick<OwnShipView, 'modules' | 'activity' | 'emergency'>) =>
  activity !== 'foundation' && !emergency && !Object.values(modules).some((m) => m.type === 'airlock' && works(m));

export type WayOut =
  /** Take this room apart. All that is left of its parts goes into the storage rooms. */
  | { kind: 'apart'; module: ModuleId; type: ModuleType; gives: Stock }
  /** A fabricator of its own can make it from what is aboard. */
  | { kind: 'make'; module: ModuleId; good: MadeGood }
  /** Another ship of its owner lies beside it, has an airlock and can hand it over. */
  | { kind: 'transfer'; ship: ShipId; goods: Stock };

export interface ShutIn {
  /**
   * Parts that are not free aboard: for a new airlock and the corridors that lead to it, or as many as a broken one takes to work again. With none
   * lacking its bots do the rest.
   */
  lacks: Stock;
  /** A broken airlock is still there, or one is planned in a place that the bots can get to. */
  planned: boolean;
  /**
   * The smallest design that has it: every room, that airlock, and of all other plans only what it hangs on. The game takes this as a `refit`, and
   * also without any one room of `ways`. After damage it often does not take the whole design, for some plans may hang on nothing.
   */
  plan: DesignPart[];
  /** No slot is free. Parts of a room that find no place float away, and nothing gets them back in. */
  full: boolean;
  /** What helps against the lack, best first: ways that give all of it, then those that give a part. */
  ways: WayOut[];
  /** What all of those together do not give. With any of it the ship cannot free itself, and taking rooms apart is of no use. */
  beyond: Stock;
}

/** No ship flies without these. */
const VITAL: ReadonlySet<ModuleType> = new Set<ModuleType>(['command', 'reactor', 'quarters', 'smallBotBay']);
/** What it can do without, least important first. */
const SPARE: readonly ModuleType[] = ['plating', 'wedge', 'bathroom', 'cannon', 'shield', 'cafeteria', 'beam', 'drill', 'recHall', 'greenhouse', 'fab2', 'cabin', 'smallBotBay', 'quarters'];

const free = ({ cargo }: OwnShipView, g: Good) => Math.max(0, (cargo.stock[g] ?? 0) - (cargo.held[g] ?? 0));
const goodsOf = (stock: Stock) => (Object.entries(stock) as [Good, number][]).filter(([, n]) => n > 0);

/** What a room has lost of its parts at this health: up to half of them, and always of what it has most of. It is gone before it loses more. */
function goneOf(bill: Stock, health: number): Stock {
  const left = { ...bill };
  const gone: Stock = {};
  for (let n = Math.floor((units(bill) * (100 - health)) / 200); n > 0; n--) {
    const [g] = goodsOf(left).reduce((most, next) => (next[1] > most[1] ? next : most));
    left[g]!--;
    gone[g] = (gone[g] ?? 0) + 1;
  }
  return gone;
}

/** Ship and plans fit together. Whether there is an airlock is another matter. */
const fits = (design: readonly DesignPart[], project: View['project'], before = design) =>
  !objection({ issues: inspect(design, project).issues.filter(({ code }) => code !== 'noAirlock') }, design, before);
/** Whether bots get along corridors from one kind of room to others. */
const joins = (design: readonly DesignPart[], ...kinds: ((part: DesignPart) => boolean)[]) =>
  hallwaysOf(design, doorsOf(design)).some(({ rooms }) => kinds.every((is) => rooms.some((i) => is(design[i]))));
const isLock = ({ type }: DesignPart) => type === 'airlock';
const isHome = ({ type }: DesignPart) => !!MODULES[type].bots;

/**
 * Which of these plans an airlock hangs on. An empty list if it hangs on the ship itself, and null if they do not help. `design` is the ship with
 * that airlock.
 */
export function linksFor(design: readonly DesignPart[], plans: readonly DesignPart[], project: View['project']): DesignPart[] | null {
  const good = (some: readonly DesignPart[]) => fits([...design, ...some], project) && joins([...design, ...some], isHome, isLock);
  if (good([])) return [];
  const ship = design.filter((part) => !isLock(part));
  const hangs = (some: readonly DesignPart[]) => !inspect([...ship, ...some], project).issues.some(({ code }) => code === 'detached' || code === 'overlap');
  let taken: DesignPart[] = [];
  // Outwards from the ship, one after the other.
  for (let grows = true; grows && !good(taken); ) {
    grows = false;
    for (const part of plans)
      if (!taken.includes(part) && hangs([...taken, part])) {
        taken.push(part);
        grows = true;
      }
  }
  if (!good(taken)) return null;
  for (const part of [...taken].reverse()) {
    const less = taken.filter((other) => other !== part);
    if (good(less)) taken = less;
  }
  return taken;
}

/** What keeps a ship of yours shut in, or null when it is not. */
export function shutIn(view: View, id: ShipId): ShutIn | null {
  const ship = view.ships[id];
  if (!ship?.own || !isShut(ship)) return null;
  const { project } = view;
  const rooms = Object.entries(ship.modules).map(([key, m]) => ({ id: Number(key), m }));
  const hull: DesignPart[] = rooms.filter(({ m }) => !m.leaving).map(({ id, m }) => ({ id, type: m.type, ...(m.moveTo ?? { x: m.x, y: m.y, rot: m.rot }) }));
  const ghosts = Object.entries(ship.ghosts).map(([key, { type, x, y, rot }]): DesignPart => ({ id: Number(key), type, x, y, rot }));
  // Corridors, and what no ship may be without.
  const props = ghosts.filter(({ type }) => type === 'corridor' || (VITAL.has(type) && !hull.some((part) => part.type === type)));
  const wanted = (parts: readonly DesignPart[]) => {
    const all: Stock = {};
    for (const part of parts) {
      const { wanting, incoming } = ship.ghosts[part.id!];
      for (const [g, n] of goodsOf(wanting)) all[g] = (all[g] ?? 0) + n - (incoming[g] ?? 0);
    }
    return all;
  };
  const locks = rooms.filter(({ m }) => m.type === 'airlock' && !m.leaving);
  const health = Math.max(0, ...locks.map(({ m }) => m.health));
  let plan: DesignPart[] | null = null;
  let want: Stock = {};
  if (locks.length) {
    const links = linksFor(hull, props, project);
    if (links) [plan, want] = [[...hull, ...links], wanted(links)];
  }
  if (!plan)
    for (const lock of ghosts.filter(isLock)) {
      const links = linksFor([...hull, lock], props, project);
      const all = links && wanted([lock, ...links]);
      if (all && (!plan || units(all) < units(want))) [plan, want] = [[...hull, lock, ...links!], all];
    }
  const planned = !!plan;
  if (!plan) [plan, want] = [hull, { ...bomOf('airlock', project) }];
  const lacks: Stock = {};
  for (const [g, n] of goodsOf(want)) if (n > free(ship, g)) lacks[g] = n - free(ship, g);
  if (planned && !plan.some((part) => isLock(part) && ship.ghosts[part.id!])) {
    // It works again long before it is whole, so a plate or two may do, and often work alone.
    const bill = bomOf('airlock', project);
    const gone = goneOf(bill, health);
    const left = (g: Good) => Math.max(0, free(ship, g) - (want[g] ?? 0));
    let need = units(gone) - Math.floor((units(bill) * (100 - WORKS)) / 200) - goodsOf(gone).reduce((sum, [g, n]) => sum + Math.min(n, left(g)), 0);
    for (const [g, n] of goodsOf(gone)) {
      const more = Math.min(need, n - left(g), ship.shortfall[g] ?? 0);
      if (more <= 0) continue;
      lacks[g] = (lacks[g] ?? 0) + more;
      need -= more;
    }
  }
  const short = goodsOf(lacks);
  const ways: WayOut[] = [];
  // Another ship is the quickest, and costs nothing.
  for (const key of ship.near.ships) {
    const other = view.ships[key];
    if (!other?.own || isShut(other) || other.activity === 'foundation' || !other.still || !ship.still) continue;
    const goods = Object.fromEntries(short.map(([g, n]) => [g, Math.min(n, free(other, g))]).filter(([, n]) => n)) as Stock;
    if (goodsOf(goods).length) ways.push({ kind: 'transfer', ship: key, goods });
  }
  if (short.length) {
    const working = ({ id }: DesignPart) => id !== null && !!ship.modules[id] && works(ship.modules[id]);
    const stores = (part: DesignPart) => !!(MODULES[part.type] as ModuleDef).storage && working(part);
    // Afterwards bots still have to get from where they live to the storage rooms and to the airlock.
    const goes = (rest: DesignPart[]) =>
      fits(rest, project, plan) && joins(rest, (part) => isHome(part) && working(part), stores, ...(rest.some(isLock) ? [isLock] : []));
    for (const type of SPARE)
      for (const { id, m } of rooms) {
        if (m.type !== type || m.leaving) continue;
        // Nobody loses a bed that they are in.
        if (type === 'cabin' && ship.life?.taken) continue;
        // Damage sheds whole parts, usually steel first. A percentage of each material
        // would disagree with both the editor and the actual salvage.
        const current = (project.prices ?? 0) >= SALVAGE_PRICES;
        const gives = Object.fromEntries(goodsOf(bomOf(type, project)).map(([g, n]) =>
          [g, current ? n - (m.lacks?.[g] ?? 0) : Math.floor((n * m.health) / 100)])) as Stock;
        if (!short.some(([g]) => gives[g])) continue;
        if (goes(plan.filter((part) => part.id !== id))) ways.push({ kind: 'apart', module: id, type, gives });
      }
    for (const [g] of short) {
      const recipe = RECIPES[g as MadeGood];
      const able = recipe && rooms.find(({ m }) => m.fab && works(m) && m.fab.tier >= recipe.tier && goodsOf(recipe.inputs).every(([i, n]) => free(ship, i) + (m.input?.stock[i] ?? 0) >= n));
      if (able) ways.push({ kind: 'make', module: able.id, good: g as MadeGood });
    }
  }
  // A machine goes on for as long as it has something to work with, but this counts one batch.
  const given = (way: WayOut): Stock => (way.kind === 'apart' ? way.gives : way.kind === 'transfer' ? way.goods : { [way.good]: RECIPES[way.good].output });
  const all = (way: WayOut) => short.every(([g, n]) => (given(way)[g] ?? 0) >= n);
  const beyond: Stock = {};
  for (const [g, n] of short) {
    const left = n - ways.reduce((sum, way) => sum + (given(way)[g] ?? 0), 0);
    if (left > 0) beyond[g] = left;
  }
  return { lacks, planned, plan, full: ship.cargo.used >= ship.cargo.slots, ways: [...ways.filter(all), ...ways.filter((way) => !all(way))], beyond };
}
