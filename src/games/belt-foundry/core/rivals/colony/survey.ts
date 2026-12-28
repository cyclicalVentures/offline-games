import { GOODS, MODULES, PROJECT, RAW, RECIPES, addStock, bomOf, comingTo, expand, freeAt, isShut, stackSize, units, type CorpView, STACK, type Good, type ModuleDef, type OwnShipView, type Stock, type View } from '../../../shared';
import { designOf, fit } from '../growth';
import { look } from '../sights';
import type { Survey } from '../survey';
import { armed, inTheOpen } from '../war';
import { FIRST, planOf, shipOf } from './design';
import { WIND_DOWN } from './facts';
import { newColonyMind, type ColonyMind } from './mind';

/** Steel that stays aboard for the guns, once there are any. */
const AMMO = 40;

/** It keeps ore for parts in no more than this share of its holds. */
const ORE = 0.4;

/** Food and water for each bed. A trip takes about that much. It has them ready before it needs them, in no more than this share of its holds. */
export const PANTRY = { food: 3.5, water: 4 } as const;
export const OLD_PANTRY = { food: 2.5, water: 7 } as const;
const LARDER = 0.5;

/** What a colony rival knows when it decides. It has everything that fighting, mending and building of every rival ask for. */
export interface ColonySurvey extends Survey {
  /** Only while replaying saved orders. Never part of a view or a saved mind. */
  replay35?: boolean;
  mind: ColonyMind;
  /** Steps that stand, by name. */
  done: Set<string>;
  /** What is not for sale. */
  keeps: Stock;
  /** Parts for its rooms that are neither aboard nor where it has them built, nor on their way there. */
  lacks: Stock;
}

const NOTHING = Object.fromEntries(PROJECT.map((type) => [type, { installed: 0, needed: 1, built: false, running: false }])) as CorpView['project'];
const PIRATES: CorpView = { name: 'Pirates', human: false, project: NOTHING, conceded: true, offersDraw: false, truce: null };
/** Pirates are in no list of companies, but everything about fights looks up whose ship it has to do with. */
function withPirates(view: View, { sights }: ColonyMind): View {
  const owners = [...Object.values(view.ships), ...Object.values(view.contacts), ...Object.values(sights)].map(({ owner }) => owner).filter((seat) => !view.corps[seat]);
  return owners.length ? { ...view, corps: { ...view.corps, ...Object.fromEntries(owners.map((seat) => [seat, PIRATES])) } } : view;
}

export function colonySurvey(seen: View, mind: ColonyMind, replay35 = false, replay38 = replay35): ColonySurvey | null {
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
    const fresh = newColonyMind(colony.brain, colony.rests, colony.depth);
    Object.assign(mind, fresh, { ship: id, skip, left, feuds, hauls, sizes, met, heard, peace, sights, purse });
    mind.colony.pace = colony.pace;
    if (colony.tape) mind.colony.tape = colony.tape;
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
  // No terminal value for unbuilt rooms. The details stay in memory in case the host
  // extends the game, but their materials can be sold on this last trip.
  const windingDown = (view.colony?.clock.ends ?? Infinity) - view.tick <= WIND_DOWN * 10;
  const wanted = windingDown ? [] : fitted.missing;
  const steps = wanted.map(({ step, modules }) => ({ step: { ...step, modules }, bill: modules.reduce((sum, m) => addStock(sum, bomOf(m.type, view.project)), {} as Stock) }));
  // What rooms under way and broken ones still take comes first. That is spoken for, also as far as it is aboard.
  const owed: Stock = {};
  for (const ghost of Object.values(ship.ghosts)) addStock(addStock(owed, ghost.wanting), ghost.incoming, -1);
  for (const [g, n] of Object.entries(ship.shortfall) as [Good, number][]) owed[g] = Math.max(owed[g] ?? 0, (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) + n);
  if (units(owed)) steps.unshift({ step: { name: 'repairs', modules: [] }, bill: owed });
  // And with beds, or as soon as it has decided on some, food and water for the next people.
  const rooms = [Object.values(ship.modules), shipOf(mind.colony.chosen)];
  const beds = 2 * Math.max(...rooms.map((all) => all.filter((m) => m.type === 'cabin').length));
  const pantry = replay35 ? OLD_PANTRY : PANTRY;
  const fed = Math.min(beds, (ship.cargo.slots * LARDER) / (pantry.food / stackSize('food') + pantry.water / stackSize('water')));
  if (fed >= 1 && (!windingDown || ship.life?.taken)) steps.push({ step: { name: 'supplies', modules: [] }, bill: { food: Math.ceil(fed * pantry.food), water: Math.ceil(fed * pantry.water) } });
  const now = steps.reduce((sum, { bill }) => addStock(sum, bill), {} as Stock);
  const { raw } = expand(now, stock);
  const keeps = addStock({}, now);
  // What lies at an exchange is no help to a ship that nothing gets into.
  const at = !replay38 && isShut(ship) ? [stock] : [stock, freeAt(view, mind.colony.site), comingTo(view, mind.colony.site)];
  const lacks: Stock = {};
  for (const [g, n] of Object.entries(now) as [Good, number][]) {
    const lack = n - at.reduce((sum, s) => sum + (s[g] ?? 0), 0);
    if (lack > 0) lacks[g] = lack;
  }
  // Its machines make some of them, so the ore for those stays aboard as well.
  const top = Math.max(0, ...Object.values(ship.modules).map((m) => m.fab?.tier ?? 0));
  const makes = Object.fromEntries((Object.entries(lacks) as [Good, number][]).filter(([g]) => (RECIPES[g as keyof typeof RECIPES]?.tier ?? 9) <= top)) as Stock;
  const ore = expand(makes).raw;
  const share = Math.min(1, (ship.cargo.slots * STACK * ORE) / Math.max(1, units(ore)));
  for (const [g, n] of Object.entries(ore) as [Good, number][]) keeps[g] = (keeps[g] ?? 0) + Math.ceil(n * share);
  if ((!windingDown || mind.war) && Object.values(ship.modules).some((m) => (MODULES[m.type] as ModuleDef).weapon?.steel)) addStock(keeps, { steel: AMMO });
  return {
    ...(replay35 && { replay35 }),
    ...(replay38 && { replay38 }),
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
    lacks,
  };
}
