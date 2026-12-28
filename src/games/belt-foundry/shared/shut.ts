import { RECIPES, units, type Good, type MadeGood, type Stock } from './goods';
import { doorsOf, hallwaysOf, inspect, objection } from './layout';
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
export const isShut = ({ modules, activity }: Pick<OwnShipView, 'modules' | 'activity'>) =>
  activity !== 'foundation' && !Object.values(modules).some((m) => m.type === 'airlock' && works(m));

export type WayOut =
  /** Take this room apart. All that is left of its parts goes into the storage rooms. */
  | { kind: 'apart'; module: ModuleId; type: ModuleType; gives: Stock }
  /** A fabricator of its own can make it from what is aboard. */
  | { kind: 'make'; module: ModuleId; good: MadeGood }
  /** Another ship of its owner lies beside it, has an airlock and can hand it over. */
  | { kind: 'transfer'; ship: ShipId; goods: Stock };

export interface ShutIn {
  /** Parts that are not free aboard: for a new airlock, or as many as a broken one takes to work again. With none lacking its bots do the rest. */
  lacks: Stock;
  /** An airlock is planned, or a broken one is still there. */
  planned: boolean;
  /** No slot is free. Parts of a room that find no place float away, and nothing gets them back in. */
  full: boolean;
  /** What helps against the lack, best first: ways that give all of it, then those that give a part. */
  ways: WayOut[];
  /** What all of those together do not give. With any of it the ship cannot free itself, and taking rooms apart is of no use. */
  beyond: Stock;
}

/** What it can do without, least important first. */
const SPARE: readonly ModuleType[] = ['plating', 'wedge', 'bathroom', 'cannon', 'shield', 'cafeteria', 'beam', 'drill', 'recHall', 'greenhouse', 'fab2', 'cabin', 'quarters'];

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

/** What keeps a ship of yours shut in, or null when it is not. */
export function shutIn(view: View, id: ShipId): ShutIn | null {
  const ship = view.ships[id];
  if (!ship?.own || !isShut(ship)) return null;
  const rooms = Object.entries(ship.modules).map(([key, m]) => ({ id: Number(key), m }));
  const plan = Object.values(ship.ghosts).filter((g) => g.type === 'airlock');
  const broken = rooms.filter(({ m }) => m.type === 'airlock' && !m.leaving);
  const bill = bomOf('airlock', view.project);
  const lacks: Stock = {};
  if (plan.length || !broken.length)
    for (const [g, n] of goodsOf(bill)) {
      const need = (plan.length ? Math.min(...plan.map((p) => (p.wanting[g] ?? 0) - (p.incoming[g] ?? 0))) : n) - free(ship, g);
      if (need > 0) lacks[g] = need;
    }
  else {
    // It works again long before it is whole, so a plate or two may do, and often work alone.
    const gone = goneOf(bill, Math.max(...broken.map(({ m }) => m.health)));
    let need = units(gone) - Math.floor((units(bill) * (100 - WORKS)) / 200) - goodsOf(gone).reduce((sum, [g, n]) => sum + Math.min(n, free(ship, g)), 0);
    for (const [g, n] of goodsOf(gone)) {
      const more = Math.min(need, n - free(ship, g), ship.shortfall[g] ?? 0);
      if (more <= 0) continue;
      lacks[g] = more;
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
    const design = [...rooms.filter(({ m }) => !m.leaving).map(({ id, m }) => ({ id, type: m.type, x: m.x, y: m.y, rot: m.rot })), ...plan.map(({ type, x, y, rot }) => ({ id: null, type, x, y, rot }))];
    // It may not have an airlock in its plans at all. That comes with the next plan, and is no fault of this room.
    const fits = (rest: typeof design) => !objection({ issues: inspect(rest, view.project).issues.filter(({ code }) => code !== 'noAirlock') }, rest, design) && walks(rest);
    // And afterwards bots still have to get from where they live to the storage rooms and to the airlock.
    const walks = (rest: typeof design) =>
      hallwaysOf(rest, doorsOf(rest)).some(({ rooms: along }) => {
        const has = (is: (type: ModuleType, id: ModuleId | null) => boolean) => along.some((i) => is(rest[i].type, rest[i].id));
        return (
          has((type, key) => type === 'quarters' && key !== null && works(ship.modules[key])) &&
          has((type, key) => !!(MODULES[type] as ModuleDef).storage && key !== null && works(ship.modules[key])) &&
          (has((type) => type === 'airlock') || !rest.some((d) => d.type === 'airlock'))
        );
      });
    for (const type of SPARE)
      for (const { id, m } of rooms) {
        if (m.type !== type || m.leaving) continue;
        // Nobody loses a bed that they are in.
        if (type === 'cabin' && ship.life?.taken) continue;
        // Damage sheds whole parts, usually steel first. A percentage of each material
        // would disagree with both the editor and the actual salvage.
        const current = (view.project.prices ?? 0) >= SALVAGE_PRICES;
        const gives = Object.fromEntries(goodsOf(bomOf(type, view.project)).map(([g, n]) =>
          [g, current ? n - (m.lacks?.[g] ?? 0) : Math.floor((n * m.health) / 100)])) as Stock;
        if (!short.some(([g]) => gives[g])) continue;
        if (fits(design.filter((d) => d.id !== id))) ways.push({ kind: 'apart', module: id, type, gives });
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
  return { lacks, planned: plan.length + broken.length > 0, full: ship.cargo.used >= ship.cargo.slots, ways: [...ways.filter(all), ...ways.filter((way) => !all(way))], beyond };
}
