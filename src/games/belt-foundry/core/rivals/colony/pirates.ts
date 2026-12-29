import {
  CELL,
  MODULES,
  PIRATE_SCHEDULE,
  replayingFlight39,
  TURN,
  aimProblem,
  cosine,
  distance,
  headingTo,
  isProtected,
  sine,
  ticks,
  wrapHeading,
  type Blueprint,
  type Cell,
  type Command,
  type ModuleDef,
  type ModuleType,
  type OwnShipView,
  type PirateDifficulty,
  type RivalShipView,
  type View,
} from '../../../shared';
import { streamSeed } from '../../random';
import { down, put } from '../growth';
import { armed, healthOf } from '../war';

/**
 * Pirates belong to nobody and play for nobody. They enter as a wave from the outer belt, look for a
 * ship with goods out in the open, shoot at its storage rooms, pick up what falls out, and are gone again. Everybody can
 * keep clear of them: they are slower than the ship that everybody starts with, they stay out of every safe zone, and they
 * soon give up. Whoever shoots one down gets its wreck, like any other. They see and do what a player could, no more.
 */

/** The first ones, how often more come, how long before the end the last ones do, and how many there are at most. */
export const RAIDS = { first: ticks(360), every: ticks(480), last: ticks(240), most: 4 };
/** Finite expeditions, including in untimed Warp and after a Colony extension.
 * The original unbounded Colony schedule is only used for pre-27 saves. */
export function waveAt(tick: number, ends: number, level?: PirateDifficulty): number | null {
  const schedule = level && PIRATE_SCHEDULE[level];
  const since = tick - (schedule ? ticks(60 * schedule.first) : RAIDS.first);
  const every = schedule ? ticks(60 * schedule.every) : RAIDS.every;
  if (since < 0 || since % every || ends - tick < RAIDS.last) return null;
  const wave = since / every;
  return schedule && wave >= schedule.waves ? null : wave;
}

/** Difficulty changes equipment, timing and decisions. All crews use the same physics and weapons. */
export function raidTier(wave: number, level: PirateDifficulty): 0 | 1 | 2 {
  if (level === 'easy') return wave < 2 ? 0 : 1;
  if (level === 'hard') return wave === 0 ? 1 : 2;
  return wave === 0 ? 0 : wave === 1 ? 1 : 2;
}

const across = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));
const wall = (x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => put('plating', x, from + i));
/** A hull with a hold for what they take, and one engine. Armor makes up for how slow they are. Each of them also has a thruster that brakes. */
const HULL = [
  ...across(0, -4, 1),
  put('thruster', -6, 0, 2),
  put('quarters', -3, -2),
  put('command', 0, -2),
  ...down(-4, -3, -1), put('reactionWheel', -3, -4),
  put('reactor', -4, 1),
  put('smallStorage', -2, 1),
  put('airlock', 0, 1, 1),
  put('beam', 2, 0),
];
/** With a second corridor along the bow, for more than one gun. */
const BOW = [...HULL.filter((m) => m.type !== 'beam'), ...across(0, 2, 2), ...down(2, -2, -1), put('corridor', 2, 1), put('beam', 3, 0), put('cannon', 3, -2), put('wedge', -5, -1, 2)];
/** The first ones only teach. Each kind after that is a little stronger, and none gets faster. */
export const PIRATES: readonly Blueprint[] = [
  // A full plate in the aft corner keeps even the empty Skiff slow enough
  // for a loaded starter to pull away. The later waves already weigh more.
  { name: 'Skiff', modules: [...HULL, ...wall(2, -2, -1), put('thruster', 1, 1), put('plating', -5, -1)] },
  { name: 'Cutter', modules: [...BOW, put('plating', 3, -1), put('thruster', 3, 1)] },
  { name: 'Marauder', modules: [...BOW, put('shield', 3, -1), put('cannon', 3, 1), put('corridor', 2, 2), put('thruster', 3, 2)] },
];
export function shipOfWave(wave: number) {
  const ship = PIRATES[Math.min(wave, PIRATES.length - 1)];
  if (!replayingFlight39()) return ship;
  const modules = ship.modules.filter(m => m.type !== 'reactionWheel' && !(m.type === 'corridor' && m.x === -4 && m.y < 0));
  if (!wave) modules[modules.length - 1] = put('wedge', -5, -1, 2);
  return { name: ship.name, modules };
}

/**
 * Where a wave comes in: on the edge of the belt, one ship for each company, all of them equally far round from its home.
 * `side` turns them the other way. Null when that would be inside a safe zone, then the other side is tried.
 */
export function entries({ map }: { map: Parameters<typeof isProtected>[0] & { radius: number } }, homes: readonly Cell[], side: 1 | -1): { x: number; y: number; heading: number }[] | null {
  const far = map.radius - EDGE;
  const spots = homes.map(({ x, y }) => {
    const angle = wrapHeading(headingTo(x, y) + side * ROUND);
    return { x: Math.round(cosine(angle) * far), y: Math.round(sine(angle) * far), heading: wrapHeading(angle + TURN / 2) };
  });
  return spots.some((spot) => isProtected(map, spot)) ? null : spots;
}
/** How far round the belt from a home, and how far inside its edge. */
const ROUND = Math.round(TURN / 14);
const EDGE = 40_000;

/** What a pirate remembers of its raid, by ship. Plain JSON. */
export interface Raid {
  began: number;
  strength: number;
  prey: number | null;
  /** The room it shoots at. */
  aim: number | null;
  /** Since when it has been after that one. */
  since: number;
  /** Units it had in its hold when it came. */
  had: number;
  leaves: boolean;
}
export interface PirateMind {
  raids: Record<number, Raid>;
}
export const newPirateMind = (): PirateMind => ({ raids: {} });

/** Ticks after which it goes home, however it went, and the longest it is after one ship. */
const STAYS = ticks(240);
const CHASE = ticks(90);
/** A ship that is still there so long after it came cannot get away any more. */
export const GIVES_UP = STAYS + ticks(180);
/** It leaves with less than this share of its strength, or with so many units in its hold. */
const HURT = 0.6;
const ENOUGH = 60;
/** It goes for ships so near, and for nobody who could do so much more harm than it can. */
const NEAR = 320_000;
const HOLDS: ReadonlySet<ModuleType> = new Set<ModuleType>(['smallStorage', 'largeStorage', 'denseStorage']);

const isGun = (type: ModuleType) => !!(MODULES[type] as ModuleDef).weapon?.damage;
const guns = (ship: { modules: Record<number, { type: ModuleType; health: number }> }) => Object.values(ship.modules).filter((m) => m.health >= 30 && isGun(m.type)).length;
/** A storage room of it that can be hit, the one that is worst off first. If there is none, nothing is to be had there. */
function aimAt(view: View, id: number, ship: RivalShipView): number | null {
  const holds = Object.entries(ship.modules)
    .filter(([key, m]) => HOLDS.has(m.type) && aimProblem(view, id, Number(key)) === null)
    .sort(([a, x], [b, y]) => x.health - y.health || Number(a) - Number(b));
  return holds.length ? Number(holds[0][0]) : null;
}

/** Look for damage, full holds and retreat every two seconds. Less experienced
 * crews take longer to pick a target or correct a bad approach. */
export const PIRATE_LOOK = ticks(2);
// One wide pass every 24 s on Easy or 32 s on Standard during a sustained
// chase. Different crews start at different points in that cycle.
const PURSUIT = {
  easy: { looks: 3, every: 4, wide: 20 * CELL },
  standard: { looks: 2, every: 8, wide: 14 * CELL },
};

/** Occasionally commit to the wrong side of the last sighting instead of
 * tracking a moving hold. A normal Move replaces Attack for one decision.
 * Seed the phase per hull without drawing from any saved random stream. */
function widePass(view: View, ship: OwnShipView, id: number, target: number, seed: number, turn: number,
  style: (typeof PURSUIT)[keyof typeof PURSUIT]): Command | undefined {
  const phase = streamSeed(seed, 'pirateApproach' + id);
  if ((turn + phase) % style.every) return;
  const prey = view.ships[target];
  const direction = headingTo(prey.x - ship.x, prey.y - ship.y);
  const side = (Math.floor((turn + phase) / style.every) % 2 ? -1 : 1) * style.wide;
  // Aim for a flanking position inside a light beam's range, using only
  // the visible position at the time the captain ordered the turn.
  const back = 32 * CELL;
  const x = Math.round(prey.x - back * cosine(direction) - side * sine(direction));
  const y = Math.round(prey.y - back * sine(direction) + side * cosine(direction));
  if (distance(x, y, 0, 0) > view.map.radius || isProtected(view.map, { x, y })) return;
  return { type: 'move', ship: id, x, y, heading: headingTo(prey.x - x, prey.y - y), queue: false };
}

/** Orders for the ships of the pirates, and which of them are out at the edge and can be taken off the map. */
export function decidePirates(view: View, mind: PirateMind, level?: PirateDifficulty, seed = 0): { orders: Command[]; gone: number[] } {
  const style = level && level !== 'hard' ? PURSUIT[level] : undefined;
  const orders: Command[] = [];
  const gone: number[] = [];
  // A disabled helm can recover. Keep the original retreat deadline even
  // when a patrol was disabled before its first look. Legacy AI forgot it.
  const mine = Object.entries(view.ships).filter((e): e is [string, OwnShipView] =>
    e[1].own && (!e[1].derelict || view.pirateSeat !== undefined));
  for (const key of Object.keys(mind.raids)) if (!mine.some(([id]) => id === key)) delete mind.raids[+key];
  for (const [key, ship] of mine) {
    const id = Number(key);
    const hold = Object.values(ship.cargo.stock).reduce((n, k) => n + k, 0);
    const raid = (mind.raids[id] ??= { began: view.tick, strength: healthOf(ship), prey: null, aim: null, since: view.tick, had: hold, leaves: false });
    if (ship.derelict) continue;
    if (ship.stance !== 'defend') orders.push({ type: 'setStance', ship: id, stance: 'defend' });
    if (!ship.collect) orders.push({ type: 'setCollect', ship: id, on: true });
    const alreadyLeaving = raid.leaves;
    if (!raid.leaves && (view.tick - raid.began > STAYS || healthOf(ship) < raid.strength * HURT || hold - raid.had >= ENOUGH || !guns(ship))) {
      raid.leaves = true;
      raid.prey = null;
    }
    if (raid.leaves) {
      const out = headingTo(ship.x, ship.y);
      const away = distance(ship.x, ship.y, 0, 0);
      if (away > view.map.radius - EDGE) gone.push(id);
      // A retreat immediately supersedes any flanking Move.
      else if ((style && !alreadyLeaving) || ship.route[0]?.kind !== 'move') {
        const rim = view.map.radius - EDGE / 2;
        orders.push({ type: 'move', ship: id, x: Math.round(cosine(out) * rim), y: Math.round(sine(out) * rim), heading: out, queue: false });
      }
      continue;
    }
    const look = 1 + Math.floor((view.tick - raid.began) / PIRATE_LOOK);
    if (style && look % style.looks) continue;
    const engage = (target: number, aim: number, changed: boolean) => {
      const pass = style && widePass(view, ship, id, target, seed, look / style.looks, style);
      if (pass) orders.push(pass);
      else if (changed || ship.target !== target || (style && ship.route[0]?.kind !== 'attack'))
        orders.push({ type: 'attack', ship: id, target, module: aim });
    };
    const prey = raid.prey === null ? undefined : view.ships[raid.prey];
    const after = prey && !prey.own && !prey.derelict && view.tick - raid.since < CHASE ? aimAt(view, raid.prey!, prey) : null;
    if (after !== null) {
      engage(raid.prey!, after, raid.aim !== after);
      raid.aim = after;
      continue;
    }
    // Lost it, or it got into a safe zone. That one is left alone from now on, for as long as there is somebody else.
    const last = raid.prey;
    raid.prey = null;
    const strong = guns(ship);
    const found = Object.entries(view.ships)
      .flatMap(([k, other]) => (other.own || other.derelict || Number(k) === last || distance(other.x, other.y, ship.x, ship.y) > NEAR || guns(other) > strong + 1 ? [] : [{ k: Number(k), other }]))
      .map(({ k, other }) => ({ k, aim: aimAt(view, k, other), far: distance(other.x, other.y, ship.x, ship.y) * (armed(other) ? 1.5 : 1) }))
      .filter(({ aim }) => aim !== null)
      .sort((a, b) => a.far - b.far || a.k - b.k)[0];
    if (found) {
      raid.prey = found.k;
      raid.aim = found.aim;
      raid.since = view.tick;
      engage(found.k, found.aim!, true);
      continue;
    }
    // Drop the old intercept when the ship escapes or enters protection.
    if (ship.route.length && !(style && last !== null)) continue;
    // Nobody in sight: along the outer rocks, always round the same way, and never through a safe zone.
    const round = headingTo(ship.x, ship.y);
    for (const step of [1, 2, 3]) {
      const angle = wrapHeading(round + (step * TURN) / 16);
      const spot = { x: Math.round(cosine(angle) * view.map.radius * 0.7), y: Math.round(sine(angle) * view.map.radius * 0.7) };
      if (isProtected(view.map, spot)) continue;
      orders.push({ type: 'move', ship: id, ...spot, heading: headingTo(spot.x - ship.x, spot.y - ship.y), queue: false });
      break;
    }
  }
  return { orders, gone };
}
