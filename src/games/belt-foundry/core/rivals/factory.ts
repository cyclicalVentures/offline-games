import {
  GOODS,
  MADE,
  MODULES,
  RAW,
  RECIPES,
  addStock,
  bomOf,
  changeTime,
  expand,
  inspect,
  isProject,
  ticks,
  units,
  type Command,
  type DesignPart,
  type Good,
  type MadeGood,
  type ModuleDef,
  type ModuleType,
  type OwnShipView,
  type Stock,
} from '../../shared';
import { MOVED, MOVED_GUARD, type Relocation } from './growth';
import { bills, type Survey } from './survey';

/** Switches, stance and collecting, whenever they are not as they should be. */
export function settings(s: Survey): Command[] {
  const { ship, id, mind } = s;
  const list: Command[] = [];
  mind.refuse = RAW.filter((g) => turnedAway(s, g));
  const allow = mind.refuse.length ? GOODS.filter((g) => !mind.refuse.includes(g)) : null;
  for (const [module, m] of Object.entries(ship.modules)) {
    if (m.storage && String(m.storage.allow) !== String(allow))
      list.push({ type: 'setStorage', ship: id, module: Number(module), allow });
    if (!m.on) list.push({ type: 'setActive', ship: id, module: Number(module), on: true });
  }
  if (!ship.collect) list.push({ type: 'setCollect', ship: id, on: true });
  if (ship.stance !== 'defend') list.push({ type: 'setStance', ship: id, stance: 'defend' });
  return list;
}
/** Ore it has enough of, or that would take the room of ore it needs first. */
function turnedAway({ view, mind, stock, soon, wants, whole, slots }: Survey, good: Good): boolean {
  const already = mind.refuse.includes(good);
  // With room to spare it keeps some to sell, if anybody buys that.
  if (!whole[good]) {
    const most = slots >= 10 && view.market[good].bids.length ? 60 : 20;
    return stock[good] > (already ? most - 15 : most);
  }
  if (soon[good]) return false;
  if (already) return slots < 9;
  return stock[good] >= 20 && slots < (wants[good] ? 4 : 6);
}

/**
 * Gives every fabricator the most useful thing it has the ingredients for. Where another recipe takes time to set up, it
 * stays with the one it has as long as that is of use, and changes only for work that is worth the wait.
 */
export function recipes(s: Survey): Command[] {
  const { ship, id, stock, steps } = s;
  const list: Command[] = [];
  const fabs = Object.entries(ship.modules)
    .flatMap(([module, m]) => (m.fab ? [{ module: Number(module), fab: m.fab, tier: (MODULES[m.type] as ModuleDef).fab!.tier }] : []))
    .sort((a, b) => b.tier - a.tier || a.module - b.module);
  const free = { ...stock };
  const working: Partial<Record<MadeGood, number>> = {};
  const idle = fabs.filter(({ fab }) => {
    // A running batch is never thrown away, nor is the time that went into setting it up.
    if (!fab.good || !(fab.batch || fab.changing)) return true;
    working[fab.good] = (working[fab.good] ?? 0) + 1;
    if (!fab.batch) addStock(free, RECIPES[fab.good].inputs, -1);
    return false;
  });
  const plans = [...bills(steps)].map(({ all, before }) => ({ before, batches: expand(all, stock).batches }));
  for (const { module, fab, tier } of idle) {
    let pick: { good: MadeGood; batches: number } | null = null;
    const wait = (good: MadeGood) => changeTime(fab, good);
    for (const { before, batches } of plans) {
      const useful = MADE.filter((good) => {
        const { tier: least, inputs, seconds } = RECIPES[good];
        const left = (batches[good] ?? 0) - (working[good] ?? 0);
        if (least > tier || left <= 0) return false;
        const ready = Math.min(...(Object.entries(inputs) as [Good, number][]).map(([g, n]) => Math.floor((free[g] - (before[g] ?? 0)) / n)));
        if (ready <= 0) return false;
        const others = fabs.some((o) => o.module !== module && o.tier >= least && changeTime(o.fab, good) < wait(good));
        return !others || Math.min(left, ready) * ticks(seconds) >= wait(good);
      }).reverse();
      if (!useful.length) continue;
      const [first] = useful;
      const stay = fab.set && useful.includes(fab.set) && wait(first) && (RECIPES[first].tier < tier || RECIPES[fab.set].tier === tier);
      const good = stay ? fab.set! : first;
      pick = { good, batches: batches[good]! };
      break;
    }
    if (!pick) {
      // Nothing it could finish now. Parts that wait in it are of more use to another machine.
      if (fab.good)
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

/** What it can do without at the very end, least important first. */
const TRIM: readonly ModuleType[] = ['plating', 'wedge', 'radar', 'shield', 'drill', 'cannon'];
/** It takes something apart for the last few units of ore, not for hundreds. */
const FEW = 60;

/**
 * Only the project is left, and it lacks a little ore that is in no rock it knows.
 * Then it stops and takes parts off its ship that hold what it needs. Null when
 * there is no call for that.
 */
export function scrap({ view, mind, ship, id, steps, use, wants, whole, scarce, site }: Survey): Command[] | null {
  const [next] = steps;
  if (!next || !isProject(next.step.name as ModuleType) || site) return null;
  if (!scarce.length || RAW.some((g) => wants[g] && !scarce.includes(g)) || units(whole) > FEW) return null;
  if (Object.keys(ship.ghosts).length) return null;
  const all = Object.entries(ship.modules).map(([key, { type, x, y, rot, health }]) => ({ id: Number(key), type, x, y, rot, health }));
  const drills = all.filter((m) => m.type === 'drill');
  for (const type of TRIM)
    for (const part of all) {
      if (part.type !== type || (type === 'drill' && drills.length < 2)) continue;
      const bom = bomOf(type, view.project);
      // Something in it is short, or is made from the ore that is.
      const helps = (Object.keys(bom) as Good[]).some((g) => use[g] && scarce.some((ore) => expand({ [g]: 12 }).raw[ore]));
      if (!helps) continue;
      const rest = all.filter((m) => m !== part).map(({ health, ...m }): DesignPart => (void health, m));
      if (!inspect(rest, view.project).buildable) continue;
      if (!ship.still) return ship.route.length ? [{ type: 'stop', ship: id }] : [];
      mind.scrapped.push(`${part.type} ${part.x} ${part.y}`);
      // It did this itself, nobody shot at it.
      mind.strength = 0;
      return [{ type: 'refit', ship: id, modules: rest }];
    }
  return null;
}

/** The ship as it stands and as it is planned. */
const designOf = (ship: OwnShipView): DesignPart[] =>
  [...Object.entries(ship.modules), ...Object.entries(ship.ghosts)].map(([key, m]) => {
    const { type, x, y, rot } = { ...m, ...('moveTo' in m ? m.moveTo : null) };
    return { id: Number(key), type, x, y, rot };
  });
/** Whether goods aboard, which nobody else counts on, pay a bill. */
const affords = (ship: OwnShipView, bill: Stock) =>
  (Object.entries(bill) as [Good, number][]).every(([g, n]) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) >= n);

/**
 * In a match from before rooms had doors to corridors only, some rooms of a rival have no
 * door any more. It moves them beside a corridor, one at a time, like a player would.
 */
export function tidy({ view, ship, id, guard }: Survey): Command[] | null {
  const move = (own: OwnShipView, key: number, list: readonly Relocation[]): Command[] | null => {
    if (!own.still) return null;
    const design = designOf(own);
    for (const { type, from, to, halls } of list) {
      const part = design.find((m) => m.type === type && m.x === from[0] && m.y === from[1]);
      // One with damage stays where it is until it is repaired.
      if (!part || (own.modules[part.id!]?.health ?? 100) < 100) continue;
      const more = halls.filter((h) => !design.some((m) => m.type === h.type && m.x === h.x && m.y === h.y));
      if (!affords(own, more.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), {} as Stock))) continue;
      const modules = [...design.map((m) => (m === part ? { ...m, x: to[0], y: to[1], rot: to[2] } : m)), ...more.map((m) => ({ ...m, id: null }))];
      if (inspect(modules, view.project).buildable) return [{ type: 'refit', ship: key, modules }];
    }
    return null;
  };
  return move(ship, id, MOVED) ?? (guard && move(guard.ship, guard.id, MOVED_GUARD));
}

/** Adds the next step as soon as everything for it is aboard. */
export function build({ ship, id, steps }: Survey): Command[] {
  const [next] = steps;
  if (!next?.step.modules.length || !ship.still) return [];
  if (!affords(ship, next.bill)) return [];
  return [{ type: 'refit', ship: id, modules: [...designOf(ship), ...next.step.modules.map((m) => ({ ...m, id: null }))] }];
}
