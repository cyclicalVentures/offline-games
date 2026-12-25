import {
  GOODS,
  MADE,
  MODULES,
  RAW,
  RECIPES,
  addStock,
  expand,
  type Command,
  type DesignPart,
  type Good,
  type MadeGood,
  type ModuleDef,
} from '../../shared';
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
function turnedAway({ mind, stock, soon, wants, whole, slots }: Survey, good: Good): boolean {
  const already = mind.refuse.includes(good);
  if (!whole[good]) return stock[good] > (already ? 5 : 20);
  if (soon[good]) return false;
  if (already) return slots < 9;
  return stock[good] >= 20 && slots < (wants[good] ? 4 : 6);
}

/** Gives every fabricator the most useful thing it has the ingredients for. */
export function recipes(s: Survey): Command[] {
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

/** Adds the next step as soon as everything for it is aboard. */
export function build({ view, ship, id, steps, mind }: Survey): Command[] {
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
