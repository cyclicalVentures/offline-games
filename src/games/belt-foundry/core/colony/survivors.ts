import { CELL, LIFE, PACE, POINT, boxOf, cellNumber, toWorld, type Cell } from '../../shared';
import { FAR, stepsBetween, walkTo } from '../floor';
import { cellNumbers, defOf } from '../hull';
import { adrift, cellUnder, stand } from '../moves';
import { locksOf } from '../relics';
import type { Hull, Part, Relic, Rock, State } from '../state';
import { now, peopleIn, peopleOn, type Walker } from './folk';
import { TANK } from './living';
import type { Person } from './state';

/** What becomes of people when a ship breaks, turns into a wreck or is taken over. Nobody is ever lost, and nobody is in two places. */

type InWreck = Person & { at: Extract<Person['at'], { on: 'wreck' }> };
const cellsOf = (parts: readonly Part[]) => parts.reduce((n, p) => n + boxOf(p).w * boxOf(p).h, 0);
/** The share of a ship's air that goes with some of its rooms. All shares together are what there was. */
export function takeAir(hull: Hull, parts: readonly Part[]): number {
  if (!hull.air) return 0;
  const all = cellsOf(hull.parts);
  const n = parts.length === hull.parts.length ? hull.air : Math.floor((hull.air * cellsOf(parts)) / Math.max(1, all));
  hull.air -= n;
  if (!hull.air) delete hull.air;
  return n;
}

/** Whoever was in a room that is shot away gets hurt. */
export function blast(state: State, hull: Hull, part: Part) {
  if (!state.colony) return;
  const cells = new Set(cellNumbers(part));
  for (const p of peopleOn(state, hull)) if (cells.has(cellUnder(p.at as never))) p.health = Math.max(0, p.health - LIFE.blast * POINT);
}
/** Some rooms of a hull are a ship of their own now. People go with the room that they are in, and beds with the cabin. */
export function goAlong(state: State, hull: Hull, piece: Hull, parts: readonly Part[]) {
  if (!state.colony) return;
  const cells = new Set(parts.flatMap(cellNumbers));
  const ids = new Set(parts.map((p) => p.id));
  for (const p of state.colony.people.list) {
    if (p.at.on === 'hull' && p.at.hull === hull.id && cells.has(cellUnder(p.at))) p.at.hull = piece.id;
    if (p.berth?.hull === hull.id && ids.has(p.berth.part)) p.berth.hull = piece.id;
  }
}
/** Rooms of a hull came off as a wreck, or as nothing that anybody could stand in. */
export function strand(state: State, hull: Hull, parts: readonly Part[], wreck: Rock | null) {
  if (!state.colony) return;
  const cells = new Set(parts.flatMap(cellNumbers));
  const relic = wreck?.ship;
  const rooms = relic?.parts.filter((p) => defOf(p).floor) ?? [];
  for (const p of peopleOn(state, hull)) {
    const cell = cellUnder(p.at as never);
    if (!cells.has(cell)) continue;
    const [x, y] = (p.at as Extract<Walker['at'], { on: 'hull' }>).path.at(-1)!;
    p.errand = null;
    if (!wreck || !relic || !rooms.length) {
      adrift(state, p, toWorld(hull, hull.pivot, { x: x * CELL, y: y * CELL }));
      now(state, p, 'cross');
      continue;
    }
    const kept = rooms.some((r) => cellNumbers(r).includes(cell));
    const at = kept ? { x: Math.floor(x), y: Math.floor(y) } : { x: rooms[0].x, y: rooms[0].y };
    (p as Person).at = { on: 'wreck', rock: wreck.id, ...at };
    p.due = state.tick;
    now(state, p, 'idle');
    // The own locker may still be there, with a way to it.
    const cabin = relic.parts.find((r) => r.id === p.berth?.part);
    const steps = cabin ? walkTo(shell(relic), cabin)[cellNumber(at.x, at.y)] : FAR;
    if (p.suit === null && p.tank > 0 && steps < FAR) {
      p.errand = { do: 'suit' };
      p.due = state.tick + steps * PACE + 15;
    }
    if (!cabin) p.berth = null;
  }
}
/** The rooms of a wreck in the form that ways are looked for in. */
const shells = new WeakMap<Relic, { parts: Part[]; hull: Hull }>();
function shell(relic: Relic): Hull {
  const known = shells.get(relic);
  if (known?.parts === relic.parts) return known.hull;
  const hull = { id: -1, parts: relic.parts, ghosts: [], pivot: { x: 0, y: 0 }, revision: 0 } as unknown as Hull;
  shells.set(relic, { parts: relic.parts, hull });
  return hull;
}
/** Ticks for somebody in a wreck to get to an airlock that works. Null without a way. */
export function stepsIn(rock: Rock, p: Person): number | null {
  const relic = rock.ship;
  if (!relic || p.at.on !== 'wreck') return null;
  const cell = cellNumber(p.at.x, p.at.y);
  const least = Math.min(FAR, ...locksOf(rock).map(({ part }) => walkTo(shell(relic), part)[cell]));
  return least < FAR ? least * PACE : null;
}
/** Somebody in a wreck has the suit from the own locker on. */
export function suitUpThere(rock: Rock, p: Person) {
  const cabin = rock.ship?.parts.find((r) => r.id === p.berth?.part);
  if (!cabin || p.at.on !== 'wreck' || p.suit !== null) return;
  p.suit = p.tank;
  p.tank = 0;
  Object.assign(p.at, { x: cabin.x, y: cabin.y });
}

const placeIn = (rock: Rock, relic: Relic, { x, y }: Cell) =>
  toWorld(rock, rock.pivot, { x: (x - relic.dx + 0.5) * CELL, y: (y - relic.dy + 0.5) * CELL });
/** Out of a wreck, into the open. */
export function getOut(state: State, rock: Rock, relic: Relic, p: Person, at?: Cell) {
  if (p.at.on !== 'wreck') return;
  adrift(state, p as unknown as Walker, at ?? placeIn(rock, relic, p.at));
  now(state, p, 'cross');
}
/** The room somebody was in is gone, or the whole wreck is only scrap now. */
export function turnOut(state: State, rock: Rock, relic: Relic, parts: readonly Part[]) {
  if (!state.colony) return;
  const cells = new Set(parts.flatMap(cellNumbers));
  for (const p of peopleIn(state, rock.id) as InWreck[])
    if (cells.has(cellNumber(p.at.x, p.at.y))) {
      p.errand = null;
      getOut(state, rock, relic, p);
    }
}
/** A wreck fell to pieces. People go with the piece that their room is in. */
export function carryOver(state: State, old: Rock, piece: Rock, parts: readonly Part[]) {
  if (!state.colony || old === piece) return;
  const cells = new Set(parts.flatMap(cellNumbers));
  for (const p of peopleIn(state, old.id) as InWreck[]) if (cells.has(cellNumber(p.at.x, p.at.y))) p.at.rock = piece.id;
}
/** The wreck is a ship again, and whoever is in it a passenger of its new owner. */
export function comeBack(state: State, rock: Rock, relic: Relic, hull: Hull) {
  if (!state.colony) return;
  for (const p of peopleIn(state, rock.id) as InWreck[]) {
    const cell = cellNumber(p.at.x, p.at.y);
    p.errand = null;
    if (!hull.parts.some((part) => cellNumbers(part).includes(cell))) {
      getOut(state, rock, relic, p);
      continue;
    }
    if (p.owner !== hull.owner) state.colony.people.tallies[hull.owner].rescued++;
    p.owner = hull.owner;
    p.berth = p.berth && hull.parts.some((part) => part.id === p.berth!.part) ? { ...p.berth, hull: hull.id } : null;
    if (p.suit === null) p.tank = p.berth ? Math.min(p.tank, TANK) : 0;
    stand(state, p as unknown as Walker, hull, cell);
  }
  if (relic.air) hull.air = relic.air;
}
/** A hull is taken off the map. Whoever was still on it is outside now, and whoever lived there has no bed any more. */
export function putOut(state: State, hull: Hull) {
  if (!state.colony) return;
  for (const p of peopleOn(state, hull)) {
    p.errand = null;
    adrift(state, p, hull);
    now(state, p, 'cross');
  }
  for (const p of state.colony.people.list) if (p.berth?.hull === hull.id && p.at.on !== 'wreck') p.berth = null;
}
export { stepsBetween };
