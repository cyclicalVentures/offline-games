import {
  goodsIn,
  MADE,
  MODULES,
  RAW,
  RECIPES,
  addStock,
  batchSeconds,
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
  type FabGood,
  type MadeGood,
  type ModuleDef,
  type ModuleType,
  type OwnShipView,
  type Placed,
  type Stock,
} from '../../shared';
import { designOf, withStep } from './growth';
import { claimCost } from './recover';
import { bills, canWait, type Survey } from './survey';

/** Stance and collecting, once. */
export function settings({ ship, id }: Survey): Command[] {
  const list: Command[] = [];
  if (!ship.collect) list.push({ type: 'setCollect', ship: id, on: true });
  if (ship.stance !== 'defend') list.push({ type: 'setStance', ship: id, stance: 'defend' });
  return list;
}
/** What its storage rooms turn away. Every room has to be told by itself. */
export function filters(s: Survey): Command[] {
  const { ship, id, mind } = s;
  mind.refuse = RAW.filter((g) => turnedAway(s, g));
  const allow = mind.refuse.length ? goodsIn(s.view.mode).filter((g) => !mind.refuse.includes(g)) : null;
  const list: Command[] = [];
  for (const [module, m] of Object.entries(ship.modules))
    if (m.storage && String(m.storage.allow) !== String(allow)) list.push({ type: 'setStorage', ship: id, module: Number(module), allow });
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
export function recipes({ ship, id, stock, steps }: Pick<Survey, 'ship' | 'id' | 'stock'> & { steps: readonly { bill: Stock }[] }): Command[] {
  const list: Command[] = [];
  const fabs = Object.entries(ship.modules)
    .flatMap(([module, m]) => (m.fab ? [{ module: Number(module), fab: m.fab, tier: (MODULES[m.type] as ModuleDef).fab!.tier }] : []))
    .sort((a, b) => b.tier - a.tier || a.module - b.module);
  const free = { ...stock };
  const working: Partial<Record<FabGood, number>> = {};
  const idle = fabs.filter(({ fab }) => {
    // A running batch is never thrown away, nor is the time that went into setting it up.
    if (!fab.good || !(fab.batch || fab.changing)) return true;
    working[fab.good] = (working[fab.good] ?? 0) + 1;
    if (!fab.batch) addStock(free, RECIPES[fab.good].inputs, -1);
    return false;
  });
  // A later batch of steel must not use the last carbon while polymer for the current room waits for silica.
  let reserved: Stock = {};
  const plans = [...bills(steps)].map(({ all }) => {
    const before = reserved;
    const { batches } = expand(all, stock);
    reserved = { ...all };
    for (const [good, n] of Object.entries(batches) as [MadeGood, number][]) addStock(reserved, RECIPES[good].inputs, n);
    return { before, batches };
  });
  for (const { module, fab, tier } of idle) {
    let pick: { good: FabGood; batches: number } | null = null;
    const wait = (good: FabGood) => changeTime(fab, good);
    for (const { before, batches } of plans) {
      const useful: FabGood[] = MADE.filter((good) => {
        const { tier: least, inputs } = RECIPES[good];
        const left = (batches[good] ?? 0) - (working[good] ?? 0);
        if (least > tier || left <= 0) return false;
        const ready = Math.min(...(Object.entries(inputs) as [Good, number][]).map(([g, n]) => Math.floor((free[g] - (before[g] ?? 0)) / n)));
        if (ready <= 0) return false;
        const others = fabs.some((o) => o.module !== module && o.tier >= least && changeTime(o.fab, good) < wait(good));
        return !others || ticks(Math.min(left, ready) * batchSeconds(RECIPES[good], tier)) >= wait(good);
      }).reverse();
      if (!useful.length) continue;
      const [first] = useful;
      const stay = fab.set && useful.includes(fab.set) && wait(first) && (RECIPES[first].tier < tier || RECIPES[fab.set].tier === tier);
      const good = stay ? fab.set! : first;
      pick = { good, batches: batches[good as MadeGood]! };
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
    // A limit that is one batch too low would stop the machine for good, with parts in it that others wait for.
    if (fab.good !== good || fab.limit === null || fab.limit < limit || fab.limit > limit + RECIPES[good].output)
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
      Object.assign(mind, { strength: 0, full: 0 });
      return [{ type: 'refit', ship: id, modules: rest }];
    }
  return null;
}

/** What a ship cannot do without if it is to get about. */
const MOVES: ReadonlySet<ModuleType> = new Set<ModuleType>(['corridor', 'thruster', 'command', 'reactor', 'quarters', 'smallBotBay']);
/** What it takes apart when it cannot get about, least important first. */
const PARTS: readonly ModuleType[] = ['plating', 'wedge', 'radar', 'cannon', 'drill', 'shield'];
/** For this long it waits for its bots to put things right. */
const STUCK = 300;

/**
 * Its ship cannot get about, for that it lacks something that is not aboard, and without flying nothing comes aboard.
 * Then it puts off everything else that is planned, so that nothing goes there, and takes parts off that hold what it
 * lacks, one at a time. Null as long as there is no call for that.
 */
export function strip({ view, mind, ship, id, stock, replay38 }: Survey): Command[] | null {
  const ghosts = Object.values(ship.ghosts);
  const short = (Object.keys(ship.shortfall) as Good[]).filter((g) => ship.shortfall[g] && !stock[g]);
  const stands = ship.still && ship.activity.startsWith('no') && short.length > 0 && ghosts.some((m) => MOVES.has(m.type));
  if (!stands) mind.stuck = 0;
  else mind.stuck ||= view.tick;
  if (!stands || view.tick - mind.stuck! < STUCK) return null;
  const all = designOf(ship);
  // Without an airlock in its plans no other room may be taken apart.
  const needed = all.filter((m) => !ship.ghosts[m.id!] || MOVES.has(m.type) || (!replay38 && m.type === 'airlock'));
  if (needed.length < all.length) return inspect(needed, view.project).buildable ? [{ type: 'refit', ship: id, modules: needed }] : null;
  if (Object.values(ship.modules).some((m) => m.leaving)) return [];
  for (const type of PARTS)
    for (const part of all) {
      if (part.type !== type || ship.ghosts[part.id!] || !short.some((g) => bomOf(type, view.project)[g])) continue;
      const rest = all.filter((m) => m !== part);
      // It did this itself, nobody shot at it.
      if (inspect(rest, view.project).buildable) return (Object.assign(mind, { strength: 0, full: 0 }), [{ type: 'refit', ship: id, modules: rest }]);
    }
  return null;
}

/** Whether goods aboard, which nobody else counts on, pay a bill. */
const affords = (ship: OwnShipView, bill: Stock) =>
  (Object.entries(bill) as [Good, number][]).every(([g, n]) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) >= n);

/** Adds the next steps as soon as everything for them is aboard, and puts whatever stands elsewhere into its place. */
export function build({ view, ship, id, plan, fit, steps, last, mind }: Survey): Command[] {
  if (!ship.still) return [];
  const now = designOf(ship);
  // Whatever can wait and is not built yet, or is lost, leaves the plan, or its bots would bring goods there first.
  const rest = last ? now.filter((m) => !ship.ghosts[m.id!] || !canWait(m, ship)) : now;
  if (rest.length < now.length && inspect(rest, view.project).buildable) return [{ type: 'refit', ship: id, modules: rest }];
  // As many steps as there are materials for.
  const more: Placed[] = [];
  // Travel can issue a claim in this very decision. Once claimed, the foundation heads the list of steps.
  const wreck = mind.errand.kind === 'claim' && view.rocks[mind.errand.target]?.ship;
  const bill: Stock = wreck ? claimCost(wreck, view.project) : {};
  for (const next of steps) {
    if (!next.step.modules.length || !affords(ship, addStock(bill, next.bill))) break;
    more.push(...next.step.modules);
  }
  if (!more.length && !fit.astray) return [];
  const modules = withStep(now, plan, more, mind.scrapped);
  // Not into a place that bots cannot reach yet.
  if (!more.length && !inspect(modules, view.project).operational) return [];
  // A module with damage stays where it is until it is repaired.
  const moves = modules.some((m) => {
    const old = now.find((o) => o.id === m.id);
    return old && (old.x !== m.x || old.y !== m.y || old.rot !== m.rot) && (ship.modules[m.id!]?.health ?? 100) < 100;
  });
  return moves ? [] : [{ type: 'refit', ship: id, modules }];
}
