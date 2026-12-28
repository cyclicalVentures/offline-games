import { calm } from './worksite';
import { BOT_RANGE, CELL, COMMAND_CYCLE, PACE, cellOf, centreOf, distance, toWorld, type Cell } from '../shared';
import { FAR, bunkSpot, cellAt, floorNear, floorsNear, footOf, inPieces, isFloor, stepsBetween, trail, walkTo, wayTo } from './floor';
import { cellNumbers, defOf, hullOf, partOf, planOf } from './hull';
import { portsOf, replaying44, replaying45, type Port, type Traveller } from './ports';
import { FLIGHT, LEG } from './rules';
import { locksOf } from './relics';
import { rockOf } from './rocks';
import { peopleOn } from './colony/folk';
import type { Bot, Ghost, Hull, Part, Pile, Position, Rock, Spot, State } from './state';

/** Whoever gets about: a bot, or a person in a colony match. */
export type Mover = Pick<Bot, 'at' | 'due'>;

/** A spot looked up. Null when it no longer exists. */
export type Found =
  | { hull: Hull; part: Part; ghost?: undefined }
  | { hull: Hull; ghost: Ghost; part?: undefined }
  | { pile: Pile }
  | { rock: Rock }
  /** A station, by its place in the list. */
  | { station: number };
export function find(state: State, spot: Spot): Found | null {
  if ('station' in spot) return state.world.stations[spot.station] ? spot : null;
  if ('pile' in spot) {
    const pile = state.piles.find((p) => p.id === spot.pile);
    return pile ? { pile } : null;
  }
  if ('rock' in spot) {
    // Only a wreck that somebody can get into is a place to go to.
    const rock = rockOf(state, spot.rock);
    return rock && locksOf(rock).length ? { rock } : null;
  }
  const hull = hullOf(state, spot.hull);
  if (!hull) return null;
  if ('part' in spot) {
    const part = partOf(hull, spot.part);
    return part ? { hull, part } : null;
  }
  const ghost = hull.ghosts.find((g) => g.id === spot.ghost);
  return ghost ? { hull, ghost } : null;
}

/** The point a bot is at or heads for right now, in cells aboard and world units outside. */
export function footing(bot: Mover): Cell | null {
  const { at } = bot;
  if (at.on === 'depot') return null;
  if (at.on === 'space') return { x: at.x, y: at.y };
  const [x, y] = at.path[at.path.length - 1];
  return { x, y };
}
/** The hull cell a bot stands on or walks to. */
export const cellUnder = (at: Extract<Position, { on: 'hull' }>) => {
  const [x, y] = at.path[at.path.length - 1];
  return cellAt({ x, y });
};
/** Roughly where a bot is in the world. */
export function worldOf(state: State, bot: Mover): Cell {
  const { at } = bot;
  if (at.on === 'depot') return state.world.stations[at.station];
  if (at.on === 'space') {
    const share = at.end > at.start ? Math.min(1, (state.tick - at.start) / (at.end - at.start)) : 1;
    return { x: at.from.x + (at.to.x - at.from.x) * share, y: at.from.y + (at.to.y - at.from.y) * share };
  }
  const hull = hullOf(state, at.hull);
  const { x, y } = footing(bot)!;
  return hull ? toWorld(hull, hull.pivot, { x: x * CELL, y: y * CELL }) : { x: 0, y: 0 };
}

/** Lets a walking bot stop at its next step, so that something else can begin there. */
export function halt(state: State, bot: Mover) {
  if (bot.at.on !== 'hull') return;
  const { path, start } = bot.at;
  const next = Math.max(0, Math.min(path.length - 1, Math.ceil((state.tick - start) / PACE)));
  if (next < path.length - 1) bot.at.path = path.slice(0, next + 1);
  bot.due = Math.max(state.tick, start + next * PACE);
}
/** Puts a bot on a floor cell of a hull at once. */
export function stand(state: State, bot: Mover, hull: Hull, cell: number, spot?: Cell) {
  const { x, y } = cellOf(cell);
  bot.at = { on: 'hull', hull: hull.id, path: [spot ? [spot.x, spot.y] : [x + 0.5, y + 0.5]], start: state.tick };
  bot.due = state.tick;
}

// Through .19 a hull with no working airlock let walkers in through any room.
// Only old journals may take that shortcut.
export function waysIn(hull: Hull, state?: State, who: Traveller = 'bot'): Port[] {
  const locks = portsOf(hull, state, who);
  if (locks.length || !replaying44()) return locks;
  return hull.parts
    .filter((p) => defOf(p).floor === 'room')
    .map((part) => ({ part, cell: cellNumbers(part)[0], at: toWorld(hull, hull.pivot, centreOf(part)) }));
}
const emergency = (part: Part) => part.type === 'command' && !replaying44();
const usable = (part: Part) => !part.leaving && (part.type === 'airlock' || emergency(part));
export const ghostAt = (hull: Hull, ghost: Ghost) => toWorld(hull, hull.pivot, centreOf(ghost));
/** The corridors from which bots reach a place no door leads to, one on each side of a gap. */
export const besideGhost = (hull: Hull, ghost: Ghost): Part[] => (hull.parts.length ? floorsNear(hull, cellNumbers(ghost)) : []);
/**
 * Where a bot walks to for a job at a part. Armor has no floor in front of it, so the nearest
 * corridor does. Nobody gets at a solid module that needs energy without a hatch.
 */
export function serviceOf(hull: Hull, part: Part): Part[] {
  if (defOf(part).floor || defOf(part).energy) return [part];
  return floorsNear(hull, cellNumbers(part));
}
const goalsOf = (to: { hull: Hull; part: Part; ghost?: undefined } | { hull: Hull; ghost: Ghost; part?: undefined }): Part[] =>
  to.part ? serviceOf(to.hull, to.part) : besideGhost(to.hull, to.ghost);
/** The one of them with the shortest walk from a cell. The first if there is no way to any. */
const closest = (hull: Hull, goals: readonly Part[], here: number): Part | undefined =>
  goals.reduce<Part | undefined>((best, goal) => (best && walkTo(hull, best)[here] <= walkTo(hull, goal)[here] ? best : goal), undefined);

/** Slower than this, bots may leave the ship. */
export { calm };
/**
 * Added to the time of a way outside between two parts of one ship. However long the way along the corridors is, it
 * takes less than this, so a bot, a source or a room that corridors lead to always comes before one across a gap.
 */
export const ACROSS = 4000;
/**
 * The way outside to a part of the same ship that no corridor leads to: out of one airlock and in at another, both
 * whole, both reached along corridors on their own side, and within range of each other. Only from a ship that is slow.
 * The caller makes sure that there is no way inside. Null when there is none outside either.
 */
function across(hull: Hull, here: number, goals: readonly Part[], state?: State, who: Traveller = 'bot') {
  let best: { out: Port; into: Port; time: number } | null = null;
  if (!inPieces(planOf(hull)) || !calm(hull)) return best;
  const locks = portsOf(hull, state, who);
  for (const out of locks) {
    const steps = walkTo(hull, out.part)[here];
    if (steps >= FAR) continue;
    for (const into of locks) {
      const rest = goals.reduce((least, goal) => Math.min(least, walkTo(hull, goal)[into.cell]), FAR);
      if (into === out || rest >= FAR) continue;
      const far = distance(out.at.x, out.at.y, into.at.x, into.at.y);
      if (far > BOT_RANGE) continue;
      const time = (steps + rest) * PACE + far / (FLIGHT / 10);
      if (!best || time < best.time) best = { out, into, time };
    }
  }
  return best;
}
/** Whether bots get from one part to one of several others along corridors, and if not, across the gap outside. */
export const walks = (hull: Hull, from: Part, goals: readonly Part[]) => goals.some((goal) => stepsBetween(hull, from, goal) < FAR);
export function gets(hull: Hull, from: Part, goals: readonly Part[]): boolean {
  if (walks(hull, from, goals)) return true;
  const here = footOf(hull, from);
  return here !== null && !!across(hull, here, goals);
}
/** Whether bots can carry something to a part from outside. */
export const carriedIn = (hull: Hull, depot?: Cell & { radius: number }, who: Traveller = 'bot', state?: State) => (to: Part) =>
  waysIn(hull, state, who).some(({ part, cell, at }) => (!depot || (usable(part) &&
    distance(at.x, at.y, depot.x, depot.y) - depot.radius <= BOT_RANGE)) && walkTo(hull, to)[cell] < FAR);

/** World distance from the nearest usable entrance to a point. */
export function lockGap(hull: Hull, to: Cell, state?: State, who: Traveller = 'bot'): number {
  let least = Infinity;
  for (const { at } of portsOf(hull, state, who)) {
    least = Math.min(least, distance(at.x, at.y, to.x, to.y));
  }
  return least;
}
/** A local pickup must be able to come back through a working door
 * and reach the construction face along the floor. */
export function salvageRoute(hull: Hull, ghost: Ghost, pile: Cell, state?: State): boolean {
  if (!calm(hull)) return false;
  const goals = besideGhost(hull, ghost);
  return portsOf(hull, state).some(({ part, at }) =>
    !part.leaving && distance(at.x, at.y, pile.x, pile.y) <= BOT_RANGE && walks(hull, part, goals));
}

/** The station closest to a hull's airlocks, and how far bots would fly to its edge. */
export function depotGap(state: State, hull: Hull, who: Traveller = 'bot'): { station: number; gap: number } {
  let best = { station: 0, gap: Infinity };
  state.world.stations.forEach((s, station) => {
    const gap = lockGap(hull, s, state, who) - s.radius;
    if (gap < best.gap) best = { station, gap };
  });
  return best;
}
/**
 * Whether bots cross between two hulls. One without an airlock, or with something still to be built, is reached at its middle
 * as well. That is where a new one was laid out within reach, and its airlock may end up on the far side.
 */
export function hullsReach(a: Hull, b: Hull, state?: State): boolean {
  if (distance(a.x, a.y, b.x, b.y) > BOT_RANGE + 60 * CELL) return false;
  const ends = portsOf(b, state).map(p => p.at);
  if (!ends.length || b.ghosts.length) ends.push({ x: b.x, y: b.y });
  return ends.some((at) => lockGap(a, at, state) <= BOT_RANGE);
}

interface Aim {
  at: Cell;
  vx: number;
  vy: number;
  /** The room a bot steps into there. */
  into?: { hull: Hull; port: Port };
}
/** Where outside a bot has to fly to get at a spot. */
function aimFor(state: State, from: Cell, to: Found, range = Infinity, who: Traveller = 'bot'): Aim | null {
  if ('station' in to) {
    const depot = state.world.stations[to.station];
    const far = Math.max(1, distance(from.x, from.y, depot.x, depot.y));
    if (far - depot.radius > range) return null;
    const r = depot.radius + CELL / 2;
    return {
      at: { x: depot.x + ((from.x - depot.x) * r) / far, y: depot.y + ((from.y - depot.y) * r) / far },
      vx: 0,
      vy: 0,
    };
  }
  if ('pile' in to) {
    if (range !== Infinity && distance(from.x, from.y, to.pile.x, to.pile.y) > range) return null;
    return { at: { x: to.pile.x, y: to.pile.y }, vx: 0, vy: 0 };
  }
  if ('rock' in to) {
    const far = ({ at }: { at: Cell }) => distance(from.x, from.y, at.x, at.y);
    const [door] = locksOf(to.rock).sort((a, b) => far(a) - far(b));
    return door ? { at: door.at, vx: to.rock.vx, vy: to.rock.vy } : null;
  }
  const { hull } = to;
  let best: Aim | null = null,
    least = Infinity;
  const ports = waysIn(hull, state, who);
  // A visiting builder can work on the outside of an unlaunched hull.
  // Until the first ordinary airlock opens, deliver at the planned room
  // without walking inside. Salvage runs still require their bounded route.
  if (hull.foundation && hull.claimed === undefined && to.ghost && !to.ghost.lost && who === 'bot' && range === Infinity &&
      !replaying44() && !replaying45() && !ports.some(p => p.part.type === 'airlock')) {
    return { at: ghostAt(hull, to.ghost), vx: hull.vx, vy: hull.vy };
  }
  for (const goal of goalsOf(to)) {
    const steps = walkTo(hull, goal);
    for (const port of ports) {
      const { at, part } = port;
      const walk = steps[port.cell];
      if (walk >= FAR) continue;
      const far = distance(from.x, from.y, at.x, at.y);
      if (far > range || (range !== Infinity && !usable(part))) continue;
      const cost = far / (FLIGHT / 10) + walk * PACE;
      if (cost < least) {
        least = cost;
        best = { at, vx: hull.vx, vy: hull.vy, into: { hull, port } };
      }
    }
  }
  if (!best && to.ghost && range === Infinity) best = { at: ghostAt(hull, to.ghost), vx: hull.vx, vy: hull.vy };
  return best;
}

/** Close enough to step in, take or hand over. */
export const TOUCH = 1.6 * CELL;

// Spend the cycle only at the instant of crossing. An approaching or
// reassigned bot never owns it. Waiters keep their jobs and loads, and
// recheck the door (including a newly repaired normal airlock) on waking.
function pass(state: State, bot: Mover, hull: Hull, port: Port): boolean {
  if (!emergency(port.part)) return true;
  const ready = hull.commandReady ?? 0;
  if (ready > state.tick) {
    bot.due = Math.min(ready, state.tick + 5);
    return false;
  }
  hull.commandReady = state.tick + COMMAND_CYCLE;
  return true;
}
function leave(state: State, bot: Mover, hull: Hull, here: number, port: Port, goal: Aim) {
  const inside = cellOf(port.cell);
  const end = emergency(port.part) ? { x: inside.x + 0.5, y: inside.y + 0.5 } : null;
  const went = walk(state, bot, hull, here, port.part, end);
  if (went !== 'there') return went;
  if (pass(state, bot, hull, port)) fly(state, bot, port.at, goal);
  return 'going' as const;
}

/**
 * Sends a bot on its next leg to a spot, or says that it is there. `end` is the
 * exact point it should stand on aboard. Legs are planned one at a time from
 * where the bot is, so nothing goes stale when ships move or change shape.
 */
export function goTo(state: State, bot: Mover, spot: Spot, end: Cell | null = null, bounded = false): 'there' | 'going' | 'stuck' {
  // Only bots belong to a home crew. Never grant a passenger the hatch,
  // even while stranded without a berth.
  const who: Traveller = 'home' in bot ? 'bot' : 'passenger';
  const to = find(state, spot);
  if (!to) return 'stuck';
  const { at } = bot;
  if (at.on === 'depot') {
    if ('station' in to && to.station === at.station) return 'there';
    const depot = state.world.stations[at.station];
    const goal = aimFor(state, depot, to, bounded ? depot.radius + BOT_RANGE : Infinity, who);
    if (!goal) return 'stuck';
    const far = Math.max(1, distance(depot.x, depot.y, goal.at.x, goal.at.y));
    const from = {
      x: depot.x + ((goal.at.x - depot.x) * depot.radius) / far,
      y: depot.y + ((goal.at.y - depot.y) * depot.radius) / far,
    };
    fly(state, bot, from, goal);
    return 'going';
  }
  if (at.on === 'space') {
    const from = { x: at.x, y: at.y };
    // Local salvage must return through a real door, even if a refit
    // or a hit removed the original entrance while the bot was outside.
    const goal = aimFor(state, from, to, bounded && 'ghost' in to ? BOT_RANGE : Infinity, who);
    if (!goal) return 'stuck';
    const touch = goal.into && emergency(goal.into.port.part) ? CELL / 2 : TOUCH;
    if (distance(from.x, from.y, goal.at.x, goal.at.y) > touch) {
      fly(state, bot, from, goal);
      return 'going';
    }
    if (!goal.into) {
      if ('station' in to) bot.at = { on: 'depot', station: to.station };
      return 'there';
    }
    const { hull, port } = goal.into;
    if (!pass(state, bot, hull, port)) return 'going';
    stand(state, bot, hull, port.cell);
    bot.due = state.tick + 2;
    return 'going';
  }
  const hull = hullOf(state, at.hull);
  if (!hull) return 'stuck';
  const here = cellUnder(at);
  if ('hull' in to && to.hull === hull) {
    const goals = goalsOf(to);
    const goal = closest(hull, goals, here);
    if (!goal) return 'stuck';
    if (walkTo(hull, goal)[here] < FAR) return walk(state, bot, hull, here, goal, end);
    const way = across(hull, here, goals, state, who);
    if (!way) return 'stuck';
    return leave(state, bot, hull, here, way.out, { at: way.into.at, vx: hull.vx, vy: hull.vy });
  }
  // Out through the airlock that makes the whole trip shortest.
  // An automatic crossing must use the actual pair in range. A longer
  // flight from a door with a shorter walk may otherwise score better.
  const range = bounded ? BOT_RANGE : Infinity;
  let best: { port: Port; goal: Aim } | null = null,
    least = Infinity;
  for (const port of waysIn(hull, state, who)) {
    if (bounded && !usable(port.part)) continue;
    const steps = walkTo(hull, port.part)[here];
    if (steps >= FAR) continue;
    const goal = aimFor(state, port.at, to, range, who);
    if (!goal) continue;
    const cost = steps * PACE + distance(port.at.x, port.at.y, goal.at.x, goal.at.y) / (FLIGHT / 10);
    if (cost < least) {
      least = cost;
      best = { port, goal };
    }
  }
  return best ? leave(state, bot, hull, here, best.port, best.goal) : 'stuck';
}
function walk(
  state: State,
  bot: Mover,
  hull: Hull,
  here: number,
  goal: Part,
  end: Cell | null,
): 'there' | 'going' | 'stuck' {
  const way = wayTo(hull, here, goal);
  if (!way) return 'stuck';
  const now = footing(bot)!;
  if (way.length === 1 && (!end || (Math.abs(end.x - now.x) < 0.05 && Math.abs(end.y - now.y) < 0.05)))
    return 'there';
  const path = trail(way, end);
  // It starts from where it stands, which need not be the middle of a cell.
  if (path.length > 1) path[0] = [now.x, now.y];
  else path.unshift([now.x, now.y]);
  bot.at = { on: 'hull', hull: hull.id, path, start: state.tick };
  bot.due = state.tick + (path.length - 1) * PACE;
  return 'going';
}
function fly(state: State, bot: Mover, from: Cell, { at, vx, vy }: Aim) {
  // It keeps up with a moving ship and gains on it.
  const speed = FLIGHT + Math.sqrt(vx * vx + vy * vy);
  const far = distance(from.x, from.y, at.x, at.y);
  const time = Math.min(LEG, Math.max(1, Math.ceil((far / speed) * 10)));
  const ahead = { x: at.x + (vx * time) / 10, y: at.y + (vy * time) / 10 };
  const all = Math.max(1, distance(from.x, from.y, ahead.x, ahead.y));
  const go = Math.min(1, (speed * time) / 10 / all);
  const to = {
    x: Math.round(from.x + (ahead.x - from.x) * go),
    y: Math.round(from.y + (ahead.y - from.y) * go),
  };
  bot.at = {
    on: 'space',
    x: to.x,
    y: to.y,
    from: { x: Math.round(from.x), y: Math.round(from.y) },
    to,
    start: state.tick,
    end: state.tick + time,
  };
  bot.due = state.tick + time;
}

/** Rough travel time from a place to a spot, in ticks. `FAR` or more when there is no way. */
export function timeTo(state: State, at: Position, spot: Spot, who: Traveller = 'bot'): number {
  const to = find(state, spot);
  if (!to) return FAR;
  if (at.on === 'hull') {
    const hull = hullOf(state, at.hull);
    if (!hull) return FAR;
    const here = cellUnder(at);
    if ('hull' in to && to.hull === hull) {
      const goals = goalsOf(to);
      const goal = closest(hull, goals, here);
      if (!goal) return FAR;
      const steps = walkTo(hull, goal)[here];
      if (steps < FAR) return steps * PACE;
      const way = across(hull, here, goals, state, who);
      return way ? ACROSS + way.time : FAR;
    }
    let least = FAR;
    for (const { part, at: door } of waysIn(hull, state, who)) {
      const steps = walkTo(hull, part)[here];
      if (steps < FAR) least = Math.min(least, steps * PACE + flightTo(state, door, to, who));
    }
    return least;
  }
  return flightTo(state, at.on === 'depot' ? state.world.stations[at.station] : { x: at.x, y: at.y }, to, who);
}
function flightTo(state: State, from: Cell, to: Found, who: Traveller): number {
  const goal = aimFor(state, from, to, Infinity, who);
  return goal ? distance(from.x, from.y, goal.at.x, goal.at.y) / (FLIGHT / 10) : FAR;
}

/**
 * Finds every bot and everybody else aboard a footing after its hull changed. `was` tells which
 * part each cell belonged to before, so bots move along with a room that moved.
 */
export function regroup(state: State, hull: Hull, was: Map<number, { part: Part; x: number; y: number }>) {
  const all: Mover[] = state.colony ? [...state.corps[hull.owner].bots, ...peopleOn(state, hull)] : state.corps[hull.owner].bots;
  for (const bot of all) {
    if (bot.at.on !== 'hull' || bot.at.hull !== hull.id) continue;
    halt(state, bot);
    const cell = cellUnder(bot.at);
    const old = was.get(cell);
    const kept = old && partOf(hull, old.part.id);
    if (old && kept && (kept.x !== old.x || kept.y !== old.y || !cellNumbers(kept).includes(cell))) {
      // Its room moved, and it moves along to some floor there.
      if (defOf(kept).floor) {
        stand(state, bot, hull, cellNumbers(kept)[0]);
        continue;
      }
    }
    if (isFloor(hull, cell)) continue;
    const near = floorNear(hull, [cell]);
    if (near) stand(state, bot, hull, cellNumbers(near)[0]);
    else {
      const { x, y } = cellOf(cell);
      const at = toWorld(hull, hull.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
      adrift(state, bot, at);
    }
  }
}
export function adrift(state: State, bot: Mover, at: Cell) {
  const spot = { x: Math.round(at.x), y: Math.round(at.y) };
  bot.at = { on: 'space', ...spot, from: spot, to: spot, start: state.tick, end: state.tick };
  bot.due = state.tick;
}
/** A lookup for `regroup`, to be made before the change. */
export function groundOf(hull: Hull) {
  const ground = new Map<number, { part: Part; x: number; y: number }>();
  for (const [cell, part] of planOf(hull).at) ground.set(cell, { part, x: part.x, y: part.y });
  return ground;
}
export const restSpot = (part: Part, bot: Bot) => bunkSpot(part, bot.bunk);

/** Rough time to carry something from one spot to another. */
export function between(state: State, from: Spot, to: Spot): number {
  const at = find(state, from);
  if (!at) return FAR;
  if ('station' in at) return timeTo(state, { on: 'depot', station: at.station }, to);
  if (!('hull' in at) || !at.part) return 0;
  // Goods and energy only ever come from rooms and machines, which all have floor.
  return timeTo(
    state,
    { on: 'hull', hull: at.hull.id, path: [[at.part.x + 0.5, at.part.y + 0.5]], start: state.tick },
    to,
  );
}
