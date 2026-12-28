import { CELL, GOODS, MODULES, PROJECT, RECIPES, batchSeconds, expand, flightTime, isProtected, perRecipes, units, type Good, type MadeGood, type ModuleDef, type ModuleType, type OwnShipView, type RivalShipView } from '../../shared';
import { oreIn, oreOf } from './design';
import { frontOf } from './goals';
import { FEUD, firepower, inFeud, progress, type Outlook } from './war';
import { far, type Survey } from './survey';
import { bestRock } from './travel';
import { bestStation } from './trade';

/**
 * What it is worth to rob somebody, against what the ship would do otherwise. Everything is counted in ore that this
 * company has a use for: ore for the next steps counts four times, like everywhere else when it chooses where to go.
 * The same sum for every company and every target. Nobody is out of bounds, and nobody is worth it for ever.
 */
export interface Worth {
  /** Goods it expects to bring home, what it gains when they are thrown back, what the fight will cost, and what it would have earned meanwhile. */
  loot: number;
  gain: number;
  loss: number;
  time: number;
  /** All of it together. Below nothing it has something better to do. */
  net: number;
}

/** A raid is for this many storage rooms and what falls out of them, not for finishing somebody off. */
export const LOOT = 2;
/** Share of its ship it risks before it breaks off. */
export const RISKS = 0.4;
/** Share of a ship, in ore, that is gone after a lost fight. Most of the damage can be mended. Counted over 117 fights. */
const LOSES = 0.12;
/** What counts for ore of the next steps, and for ore of no use that it can still sell. */
const URGENT = 4;
const SPARE = 0.25;
/** Units its bots fetch from outside in a second, and the share of what floats about that they get in the end. */
const FETCH = 2.5;
const GETS = 0.6;
/** Units in a stack, and the stacks of an ordinary storage room. */
const { slots: STACKS, size: STACK } = (MODULES.storage as ModuleDef).storage!;
/** Stacks that go into a room. None into most of them. */
export const holds = ({ type }: { type: ModuleType }) => (MODULES[type] as ModuleDef).storage?.slots ?? 0;
const stacksOf = (modules: readonly { type: ModuleType }[]) => modules.reduce((n, m) => n + holds(m), 0);
/** Units a drill brings in a second, over all the time that a ship flies, digs and builds. */
const DIGS = 0.4;

/** What is left of a company's goods as far as somebody knows who robbed it: ore in its rooms, and when that was. */
export interface Haul {
  tick: number;
  left: number;
}

const ores = perRecipes(() => new Map<Good, number>());
/** Ore it takes to make one unit. */
export function oreOfGood(good: Good): number {
  const ore = ores();
  if (!ore.has(good)) ore.set(good, units(expand({ [good]: 12 }).raw) / 12);
  return ore.get(good)!;
}
/** Ore in one stack of its own, taken over all of them. Nobody sees into the rooms of others, so it takes theirs to be like its own. */
function usual({ ship, stock }: Survey): number {
  const all = GOODS.reduce((n, g) => n + stock[g] * oreOfGood(g), 0);
  return Math.max(all / (stacksOf(Object.values(ship.modules)) || STACKS), STACK * 0.25);
}

/**
 * What a company may have aboard now, in ore. Whatever it lost has to be mended first, out of the same goods. After a
 * raid there is only what was left, and its drills bring in the rest little by little.
 */
export function aboard(s: Survey, id: number, them: RivalShipView): number {
  const modules = Object.values(them.modules);
  const missing = Math.max(0, (s.mind.sizes[id] ?? 0) - oreOf(modules));
  const holes = modules.reduce((n, m) => n + (oreIn(m.type) * (100 - m.health)) / 200, 0);
  const full = Math.max(0, stacksOf(modules) * usual(s) - missing - holes);
  const last = s.mind.hauls[them.owner];
  if (!last) return full;
  const drills = modules.filter((m) => (MODULES[m.type] as ModuleDef).drill).length;
  return Math.min(full, last.left + ((s.view.tick - last.tick) / 10) * drills * DIGS);
}

/** What a unit of ore in unknown goods is worth to it: some of that it needs, and some it can only sell. */
function useful({ use, soon, stock }: Survey): number {
  let n = 0,
    sum = 0;
  for (const g of GOODS) {
    if (!use[g] && !stock[g]) continue;
    n++;
    sum += soon[g] ? URGENT : use[g] ? 1 : SPARE;
  }
  return n ? sum / n : SPARE;
}

/** Ore that its own work brings it every second: the best rock, or a trip to a station. */
const earns = (s: Survey) => Math.max(bestRock(s).worth, bestStation(s).worth);
/** Seconds until its machines run again after a fight, for each takes an order and there are only so many a minute. */
const AGAIN = 25;
/** Ore that goes through its machines every second. They stand still from the moment it sets out until the fight is over. */
const makes = ({ ship }: Survey) =>
  Object.values(ship.modules).reduce((n, { fab }) => {
    if (!fab?.batch || !fab.good) return n;
    const recipe = RECIPES[fab.good as MadeGood];
    return n + (recipe.output * oreOfGood(fab.good)) / batchSeconds(recipe, fab.tier);
  }, 0);

/** Armed ships of a third company this close to the target may join in, as long as it saw them not longer ago than this. */
const CLOSE = 110 * CELL;
const LATELY = 1200;
/** Lost fights it reckons with for each of those, and how many answers for a fight it does not win for sure. */
const THIRD = 0.2;
const ANSWER = 1;
/** Whether they can shoot and did so not long ago. They will come again, whatever it does now. */
const hunts = (s: Survey, them: RivalShipView) => firepower(them) > 0 && inFeud(s, them.owner, 3 * FEUD);
/** How many lost fights it reckons with on top of this one: whoever is robbed remembers it, and others come to see. */
function risks(s: Survey, them: RivalShipView, wins: number): number {
  const { view, mind, ship } = s;
  const front = frontOf(ship);
  const third = Object.entries(mind.sights).reduce((n, [key, sight]) => {
    const at = view.ships[Number(key)] ?? view.contacts[Number(key)];
    if (!at || sight.owner === them.owner || view.tick - sight.tick > LATELY || far(at, them) > CLOSE || isProtected(view.map, at)) return n;
    return n + (sight.need === null || sight.need > front ? THIRD : THIRD / 2);
  }, 0);
  return third + (firepower(them) > 0 && !hunts(s, them) ? ANSWER * (1 - wins) : 0);
}

/** How near the end a company counts as good as done, in modules of the project. */
const DONE = 0.05;
/** Ore in the whole project, which is another one in every match. */
const worksOf = ({ view: { project } }: Survey) =>
  PROJECT.reduce((n, type) => n + (Object.entries(project.bom[type]) as [Good, number][]).reduce((k, [g, m]) => k + m * oreOfGood(g), 0), 0);
/**
 * What it is worth when somebody loses this much ore, as ore of its own. Whoever has less left to do is more likely to
 * win, and more so the nearer they are. What one company loses of its chance goes to all the others by their own, so it
 * is worth little to rob somebody who is far behind, a third of the ore between four equal ones, all of it between two,
 * and a lot when somebody is nearly done.
 */
export function threat(s: Survey, owner: number, ore: number): number {
  const { corps, seat } = s.view;
  const part = worksOf(s) / PROJECT.length;
  const left = (key: number) => PROJECT.length - progress(corps[key]) + DONE;
  const chance = (back: number) => {
    let mine = 0,
      all = 0;
    for (const [key, corp] of Object.entries(corps)) {
      if (corp.conceded) continue;
      const share = 1 / (left(Number(key)) + (Number(key) === owner ? back : 0)) ** 2;
      all += share;
      if (Number(key) === seat) mine = share;
    }
    return mine / all;
  };
  const now = chance(0);
  // The same step from ore of its own.
  const own = (2 * now * (1 - now)) / left(seat);
  return own > 1e-9 ? ((chance(ore / part) - now) / own) * part : 0;
}

/** What a raid on a ship is worth. `guess` says how a fight with it would go, and `main` whether the ship that works has to do it. */
export function raid(s: Survey, id: number, them: RivalShipView, fighter: OwnShipView, guess: Outlook, main: boolean): Worth {
  // The largest rooms first.
  const rooms = Object.values(them.modules).filter(holds).sort((a, b) => holds(b) - holds(a));
  const take = rooms.slice(0, LOOT);
  if (!take.length) return { loot: 0, gain: 0, loss: 0, time: 0, net: 0 };
  const guns = Object.values(fighter.modules).flatMap((m) => {
    const { weapon } = MODULES[m.type] as ModuleDef;
    return weapon?.damage && m.health >= 30 ? [weapon] : [];
  });
  const force = guns.reduce((n, w) => n + w.damage / w.reload, 0);
  // With the odds even it brings home every second raid.
  const wins = Math.max(0, Math.min(1, (1 + guess.score) / 2));
  const goods = (aboard(s, id, them) * stacksOf(take)) / stacksOf(rooms);
  // Half of what the rooms are made of floats away as well.
  const made = take.reduce((n, m) => n + oreIn(m.type), 0);
  const each = Math.max(1, usual(s) / STACK);
  const gets = Math.min((goods + made / 2) * GETS, s.slots * STACK * each);
  const loot = wins * gets * useful(s);

  const trip = flightTime(fighter.handling, far(fighter, them)) ?? 1e4;
  const fight = guess.seconds + (2 * take.reduce((n, m) => n + MODULES[m.type].integrity, 0)) / Math.max(1, force);
  const steel = fight * guns.reduce((n, w) => n + w.steel / w.reload, 0) * oreOfGood('steel');
  const mine = oreOf(Object.values(fighter.modules));
  const loss = steel * (s.soon.steel ? URGENT : 1) + (1 - wins + risks(s, them, wins)) * LOSES * mine * URGENT;
  // There, the fight, picking up, and back to where it was. The second ship has nothing else to do.
  const seconds = 2 * trip + fight + gets / each / FETCH;
  const time = main ? seconds * earns(s) + (trip + fight + AGAIN) * makes(s) : 0;
  // Whoever loses a fight does not come back for a while to shoot at its own work.
  const spares = hunts(s, them) ? ANSWER * (1 - wins) * LOSES * mine * URGENT : 0;
  // What they lose is counted like its own losses. Goods they can do without throw them back less.
  const gain = wins * (spares + threat(s, them.owner, made + (goods * useful(s)) / URGENT) * URGENT);
  return { loot, gain, loss, time, net: loot + gain - loss - time };
}
