import { GOODS, RAW, RECIPES, addStock, bomOf, expand, units, type Good, type MadeGood, type OwnShipView, type Stock, type View } from '../../../shared';
import { designOf, fit } from '../growth';
import { look } from '../sights';
import type { Survey } from '../survey';
import { armed, inTheOpen } from '../war';
import { FIRST, OPTIONS, PLAN } from './design';
import { newColonyMind, type ColonyMind } from './mind';

/** Steel that stays aboard for the guns, once there are any. */
const AMMO = 40;

/** What a colony rival knows when it decides. It has everything that fighting, mending and building of every rival ask for. */
export interface ColonySurvey extends Survey {
  mind: ColonyMind;
  /** Steps that stand, by name. */
  done: Set<string>;
  /** What is not for sale. */
  keeps: Stock;
}

export function colonySurvey(view: View, mind: ColonyMind): ColonySurvey | null {
  const mine = Object.entries(view.ships).filter((e): e is [string, OwnShipView] => e[1].own && !e[1].derelict && e[1].activity !== 'foundation');
  const manned = mine.filter(([, ship]) => ship.crew.bots);
  const own = manned.length ? manned : mine;
  if (!own.length) return null;
  const size = (ship: OwnShipView) => Object.keys(ship.modules).length;
  const [key, ship] = own.reduce((a, b) => (Number(b[0]) === mind.ship || size(b[1]) > size(a[1]) + 6 ? b : a));
  const id = Number(key);
  if (id !== mind.ship) {
    const { skip, left, feuds, hauls, sizes, met, heard, peace, sights, purse, colony } = mind;
    const fresh = newColonyMind(colony.brain);
    Object.assign(mind, fresh, { ship: id, skip, left, feuds, hauls, sizes, met, heard, peace, sights, purse });
    mind.colony.pace = colony.pace;
  }
  const stock = Object.fromEntries(GOODS.map((g) => [g, ship.cargo.stock[g] ?? 0])) as Record<Good, number>;
  for (const m of Object.values(ship.modules)) {
    if (m.output) addStock(stock, m.output);
    if (!m.fab) continue;
    if (m.input) addStock(stock, m.input.stock);
    if (m.fab.batch && m.fab.good) stock[m.fab.good] += RECIPES[m.fab.good].output;
  }
  for (const bot of Object.values(view.bots)) if (bot.home.ship === id && bot.carrying && bot.carrying !== 'energy' && bot.task !== 'build') stock[bot.carrying.good] += bot.carrying.n;
  if (Object.entries(view.ships).some(([k, o]) => !o.own && !o.derelict && armed(o) && inTheOpen(view, Number(k)))) mind.met = view.tick;
  look(view, mind);
  for (const [rock, r] of Object.entries(view.rocks)) if (r.stock) mind.left[Number(rock)] = r.stock;

  const fitted = fit(designOf(ship), PLAN, mind.scrapped);
  const lacking = new Map(fitted.missing.map(({ step, modules }) => [step.name, modules]));
  const done = new Set([FIRST.name, ...OPTIONS.map((o) => o.name)].filter((name) => !lacking.get(name)?.some((m) => m.type !== 'corridor')));
  // It builds what it has decided on. What a finished step has lost its bots mend by themselves.
  const wanted = fitted.missing.filter(({ step }) => step.name === FIRST.name || done.has(step.name) || mind.colony.chosen.includes(step.name));
  const steps = wanted.map(({ step, modules }) => ({ step: { ...step, modules }, bill: modules.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), {} as Stock) }));
  if (units(ship.shortfall)) steps.unshift({ step: { name: 'repairs', modules: [] }, bill: ship.shortfall });
  const now = steps.reduce((sum, { bill }) => addStock(sum, bill), {} as Stock);
  const { raw, batches } = expand(now, stock);
  const keeps = addStock({}, now);
  for (const [good, n] of Object.entries(batches) as [MadeGood, number][]) addStock(keeps, RECIPES[good].inputs, n);
  if (armed(ship)) addStock(keeps, { steel: AMMO });
  return {
    view,
    mind,
    id,
    ship,
    guard: null,
    site: null,
    stock,
    slots: ship.cargo.slots - ship.cargo.used,
    plan: PLAN,
    fit: { ...fitted, missing: wanted },
    steps,
    last: false,
    wants: raw,
    soon: raw,
    now,
    first: now,
    whole: raw,
    spare: {},
    // Anything that floats about is worth something here.
    use: Object.fromEntries(GOODS.map((g) => [g, 60])),
    scarce: RAW.filter((g) => raw[g] && !Object.values(view.rocks).some((r) => r.ores.includes(g))),
    done,
    keeps,
  };
}
