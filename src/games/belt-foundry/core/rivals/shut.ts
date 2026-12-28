import { BOT_RANGE, RAW, bomOf, inspect, isShut, shutIn, units, type Command, type DesignPart, type Good, type ModuleType, type Stock } from '../../shared';
import { designOf } from './growth';
import { far, homeward, isSafe, station, type Survey } from './survey';
import { dangers } from './war';

/** Without these it cannot get about, so plans for them stay next to the one for an airlock. */
const MOVES: ReadonlySet<ModuleType> = new Set<ModuleType>(['airlock', 'corridor', 'thruster', 'mediumThruster', 'command', 'reactor', 'quarters']);
/** Ticks since somebody last shot at it, out in the open, until it feels safe to stop. */
const SHOT = 150;
/** It does not set off for home again sooner than this, whatever keeps it from getting there. */
const AGAIN = 600;

/** By then its bots have brought the parts of a room to a broken airlock and worked them in. */
const CARRIED = 300;

/** Somebody shoots at it, or is near who did and is too strong. */
const pressed = (s: Survey) => !isSafe(s, s.ship) && (s.view.tick - Math.max(-1e9, ...Object.values(s.mind.feuds)) <= SHOT || dangers(s).length > 0);

/**
 * Where a ship without an airlock goes. No trip is of any use to it, so it keeps still, for only then can its bots take a room apart. But first it
 * gets away from whoever shoots at it: on the way that it is on, or else home. If nothing can free it, it waits at home as well, or beside an
 * exchange when it is at one. Null with an airlock.
 */
export function shelter(s: Survey): Command[] | null {
  const { mind, view, ship, id } = s;
  if (s.replay38 || !isShut(ship)) return null;
  const hunted = pressed(s);
  const moves = ship.route.length > 0;
  if (hunted && moves) return [];
  // Its view names no exchange beside it, for that takes an airlock.
  const stop = station(view, ship);
  const calm = far(ship, stop) <= stop.radius + ship.radius + BOT_RANGE || isSafe(s, ship);
  if (hunted || (!calm && units(shutIn(view, id)!.beyond))) {
    const { kind, since } = mind.errand;
    if (kind === 'home' && (moves || view.tick - since < AGAIN)) return [];
    mind.errand = { kind: 'home', target: 0, since: view.tick };
    return [homeward(s, id)];
  }
  mind.errand = { kind: 'idle', target: 0, since: view.tick };
  return moves ? [{ type: 'stop', ship: id }] : [];
}

/**
 * Its last airlock is gone or in pieces, so nothing comes aboard and nothing leaves, wherever it lies. It uses what it has: goods of another ship
 * of its own beside it, a room that it can do without, or a machine that makes the part. What else is planned waits. Null as long as there is no
 * call for that, or nothing that it could do, and then it keeps still. It gets nothing that a player would not get.
 */
export function unlock(s: Survey): Command[] | null {
  const { mind, view, ship, id, slots, fit } = s;
  const shut = shutIn(view, id);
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
