import { GOODS, PROJECT, RAW, RECIPES, addStock, bomOf, expand, units, type CorpView, type Good, type OwnShipView, type Stock, type View } from '../../../shared';
import { designOf, fit } from '../growth';
import { look } from '../sights';
import type { Survey } from '../survey';
import { armed, inTheOpen } from '../war';
import { FIRST, planOf } from './design';
import { newColonyMind, type ColonyMind } from './mind';

/** Steel that stays aboard for the guns, once there are any. */
const AMMO = 40;

/** Food and water that it never sells, once it has beds. */
const RESERVE: Stock = { food: 5, water: 10 };

/** What a colony rival knows when it decides. It has everything that fighting, mending and building of every rival ask for. */
export interface ColonySurvey extends Survey {
  mind: ColonyMind;
  /** Steps that stand, by name. */
  done: Set<string>;
  /** What is not for sale. */
  keeps: Stock;
}

const NOTHING = Object.fromEntries(PROJECT.map((type) => [type, { installed: 0, needed: 1, built: false, running: false }])) as CorpView['project'];
const PIRATES: CorpView = { name: 'Pirates', human: false, project: NOTHING, conceded: true, offersDraw: false, truce: null };
/** Pirates are in no list of companies, but everything about fights looks up whose ship it has to do with. */
function withPirates(view: View, { sights }: ColonyMind): View {
  const owners = [...Object.values(view.ships), ...Object.values(view.contacts), ...Object.values(sights)].map(({ owner }) => owner).filter((seat) => !view.corps[seat]);
  return owners.length ? { ...view, corps: { ...view.corps, ...Object.fromEntries(owners.map((seat) => [seat, PIRATES])) } } : view;
}

export function colonySurvey(seen: View, mind: ColonyMind): ColonySurvey | null {
  const view = withPirates(seen, mind);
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

  const plan = planOf(mind.colony.chosen);
  const fitted = fit(designOf(ship), plan, mind.scrapped);
  const lacking = new Map(fitted.missing.map(({ step, modules }) => [step.name, modules]));
  const done = new Set(plan.map((step) => step.name).filter((name) => !lacking.get(name)?.some((m) => m.type !== 'corridor')));
  done.add(FIRST.name);
  const wanted = fitted.missing;
  const steps = wanted.map(({ step, modules }) => ({ step: { ...step, modules }, bill: modules.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), {} as Stock) }));
  if (units(ship.shortfall)) steps.unshift({ step: { name: 'repairs', modules: [] }, bill: ship.shortfall });
  const now = steps.reduce((sum, { bill }) => addStock(sum, bill), {} as Stock);
  const { raw } = expand(now, stock);
  const keeps = addStock({}, now);
  if (armed(ship)) addStock(keeps, { steel: AMMO });
  // What was left of the last trip is there for whoever has to be fetched out of a wreck.
  if (Object.values(ship.modules).some((m) => m.type === 'cabin')) addStock(keeps, RESERVE);
  return {
    view,
    mind,
    id,
    ship,
    guard: null,
    site: null,
    stock,
    slots: ship.cargo.slots - ship.cargo.used,
    plan,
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
