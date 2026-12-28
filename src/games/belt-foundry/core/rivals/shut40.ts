import { MODULES, PRICES, RAW, RECIPES, bomOf, doorsOf, hallwaysOf, inspect, isShut, objection, units, type Command, type DesignPart, type Good, type MadeGood, type ModuleDef, type ModuleId, type ModuleType, type OwnModuleView, type OwnShipView, type ShipId, type ShutIn, type Stock, type View, type WayOut } from '../../shared';
import { designOf } from './growth';
import { isSafe, type Survey } from './survey';
import { dangers } from './war';

/**
 * How rivals of 0.22.14 and 0.22.15 got out of a ship without an airlock. Only for finishing orders that were saved under those rules, so nothing in
 * here changes any more. They did not know that the corridor to the airlock can be gone as well, and that the game takes no design with plans that
 * hang on nothing. `shut.ts` does.
 */

/** Without these it cannot get about, so plans for them stay next to the one for an airlock. */
const MOVES: ReadonlySet<ModuleType> = new Set<ModuleType>(['airlock', 'corridor', 'thruster', 'mediumThruster', 'command', 'reactor', 'quarters']);
const SHOT = 150;
const CARRIED = 300;
/** Below this health in percent a room does not work. */
const WORKS = 30;
const works = (m: OwnModuleView) => m.health >= WORKS && !m.leaving;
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

/** Somebody shoots at it, or is near who did and is too strong. */
const pressed = (s: Survey) => !isSafe(s, s.ship) && (s.view.tick - Math.max(-1e9, ...Object.values(s.mind.feuds)) <= SHOT || dangers(s).length > 0);

/** What kept a ship shut in, as far as they knew. */
export function shutIn40(view: View, id: ShipId): Omit<ShutIn, 'plan'> | null {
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
        const current = (view.project.prices ?? 0) >= PRICES;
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

export function unlock40(s: Survey): Command[] | null {
  const { mind, view, ship, id, slots, fit } = s;
  const shut = shutIn40(view, id);
  // Half of an airlock is no reason to take anything apart, and under fire it gets away first.
  if (!shut || !ship.still || units(shut.beyond) || pressed(s)) return null;
  const refit = (modules: DesignPart[]): Command[] | null => (inspect(modules, view.project).buildable ? [{ type: 'refit', ship: id, modules }] : null);
  const all = designOf(ship);
  const needed = all.filter((m) => !ship.ghosts[m.id!] || MOVES.has(m.type));
  if (!shut.planned) {
    // The plan for it is gone as well, and without one no other room may be taken apart.
    const place = fit.missing.flatMap(({ modules }) => modules).find((m) => m.type === 'airlock');
    return place ? refit([...needed, { ...place, id: null }]) : null;
  }
  // Other damaged rooms want the same parts, and this one comes first.
  const first = Object.entries(ship.modules).find(([, m]) => m.type === 'airlock' && !m.leaving && m.priority !== 'high');
  if (first) return [{ type: 'setPriority', ship: id, module: Number(first[0]), priority: 'high' }];
  // Its bots have all that they need.
  if (!units(shut.lacks)) return null;
  if (Object.values(ship.modules).some((m) => m.leaving)) {
    mind.apart = view.tick;
    return [];
  }
  // What the last room gave is on its way. For a new airlock its view says so itself.
  const isNew = Object.values(ship.ghosts).some((g) => g.type === 'airlock');
  if (!isNew && view.tick - (mind.apart ?? -1e9) < CARRIED) return [];
  if (needed.length < all.length) return refit(needed);
  for (const way of shut.ways) {
    // Its machines go by what its next room lacks, and that is the airlock.
    if (way.kind === 'make') return null;
    if (way.kind === 'transfer') {
      const under = Object.values(view.me.transfers).some((t) => t.from === way.ship && t.to === id);
      return under ? [] : [{ type: 'transfer', from: way.ship, to: id, goods: way.goods }];
    }
    const { size, stock, held } = ship.cargo;
    // What was in a room needs a place to lie, or it is lost. There is more ore out there.
    const more = Math.min(ship.cargo.slots, Object.values(way.gives).reduce((n, k) => n + Math.ceil(k / size), 0)) - slots;
    const drop = more > 0 ? toDrop(stock, held, bomOf('airlock', view.project)) : null;
    if (drop) return [{ type: 'jettison', ship: id, goods: { [drop.good]: Math.min(drop.n, more * size) } }];
    const apart = refit(all.filter((m) => m.id !== way.module));
    if (!apart) continue;
    mind.apart = view.tick;
    return apart;
  }
  return null;
}
/** What it throws out for that: ore if it has any, of which it has the most, and nothing that an airlock takes. */
function toDrop(stock: Stock, held: Stock, keep: Stock): { good: Good; n: number } | null {
  const free = (Object.keys(stock) as Good[]).flatMap((good) => {
    const n = (stock[good] ?? 0) - (held[good] ?? 0);
    return n > 0 && !keep[good] ? [{ good, n, ore: Number((RAW as readonly Good[]).includes(good)) }] : [];
  });
  return free.sort((a, b) => b.ore - a.ore || b.n - a.n)[0] ?? null;
}
