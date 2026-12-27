import { GOODS, type Good, type Stock } from '../../../shared';
import { designOf } from '../growth';
import { OPTIONS, billOf, optionBy, type Option } from './design';
import type { Facts } from './facts';
import type { ColonyMind } from './mind';
import { model, plan } from './plan';
import type { Program } from './program';
import { craftOf } from './read';
import type { ColonySurvey } from './survey';

/**
 * Which room it builds next. It plans the next minutes with the ship it has and with the ship it would have, and takes the
 * room only if what that earns more until the end pays for the goods in it. Near the end nothing does, and it stops building.
 */

/** Share of the difference that it reckons with. A market takes less and less of the same. */
const SURE = 0.45;
/** Seconds until a room stands and is of use. */
const BUILDS = 60;
/** Ticks between two looks at a room. */
export const AGAIN = 60;
/** What it has to be worth at least, in cents. */
const LEAST = 3000;

const has = (chosen: readonly string[], done: ReadonlySet<string>, name: string) => done.has(name) || chosen.includes(name);
/** What a list of parts would bring if it were sold instead. */
export const priceOf = (bill: Stock, worth: Record<Good, number>) => GOODS.reduce((n, g) => n + (bill[g] ?? 0) * Math.max(worth[g], 0), 0);

/** Looks at one more room, and may decide on one. `done` names the steps that stand. */
export function invest(s: ColonySurvey, facts: Facts, program: Program, done: ReadonlySet<string>) {
  const { mind, ship } = s;
  const { colony } = mind;
  const open = OPTIONS.filter((o) => !done.has(o.name) && !colony.chosen.includes(o.name) && o.needs.every((n) => has(colony.chosen, done, n)));
  if (!open.length || colony.chosen.some((n) => !done.has(n))) return;
  const next = open[colony.look++ % open.length];
  colony.yard[next.name] = worthOf(s, facts, program, next);
  // Only once it has looked at all of them. The best one, or none.
  if (open.some((o) => colony.yard[o.name] === undefined) || colony.look < open.length) return;
  const best = open.reduce((a, b) => (colony.yard[b.name] > colony.yard[a.name] ? b : a));
  if (colony.yard[best.name] < LEAST) return;
  colony.chosen.push(best.name);
  colony.yard = {};
  colony.look = 0;
  void ship;
}
function worthOf({ ship }: ColonySurvey, facts: Facts, program: Program, option: Option): number {
  const bill = billOf(option);
  const price = priceOf(bill, program.worth);
  const modules = [...designOf(ship).filter((m) => !(option.instead ?? []).some((o) => o.type === m.type && o.x === m.x && o.y === m.y)), ...option.modules.map((m) => ({ ...m, id: null }))];
  const grown = craftOf(modules, facts.ship.load, facts.ship.slots, facts.ship);
  const now = plan(model({ ...facts, ship: craftOf(designOf(ship), facts.ship.load, facts.ship.slots, facts.ship) }, program), 0);
  const then = plan(model({ ...facts, ship: { ...grown, slots: facts.ship.slots + grown.size - facts.ship.size } }), 0);
  if (!now || !then) return 0;
  const more = then.gain / Math.max(60, then.seconds) - now.gain / Math.max(60, now.seconds);
  return more * SURE * Math.max(0, facts.left - BUILDS) - price;
}
export const chosenSteps = (mind: ColonyMind) => mind.colony.chosen.map((name) => optionBy(name)!).filter(Boolean);
